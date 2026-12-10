/**
 * Event JSONL replay — feeds recorded or synthetic SSE events back into
 * the pigateway ingestion points.
 *
 * Replay is open-loop: commands sent by services do not change the recorded
 * world (by design).
 */
import fs from 'node:fs/promises';

/**
 * Load events from a JSONL file.
 * Each line: { ts, type, data }
 */
export async function loadEvents(filePath) {
  const raw = await fs.readFile(filePath, 'utf8');
  return raw.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

/**
 * Replay events against pigateway's ingest endpoint.
 *
 * @param {object[]} events     Array of { ts, type, data }
 * @param {object}   opts
 * @param {string}   opts.gatewayUrl   e.g. 'http://127.0.0.1:3100'
 * @param {number}   [opts.speed=1]    Playback speed multiplier
 * @param {boolean}  [opts.loop=false]
 * @param {Function} [opts.log]
 * @param {Function} [opts.fetchFn]    Custom fetch (default: globalThis.fetch)
 */
export async function replayEvents(events, {
  gatewayUrl = 'http://127.0.0.1:3100',
  speed = 1,
  loop = false,
  log = () => {},
  fetchFn = fetch,
} = {}) {
  const ingestUrl = `${gatewayUrl}/api/v1/sim/ingest`;

  const run = async () => {
    const start = Date.now();
    for (const ev of events) {
      const targetTime = ev.ts / speed;
      const elapsed = Date.now() - start;
      const wait = targetTime - elapsed;
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));

      try {
        await fetchFn(ingestUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ type: ev.type, data: ev.data }),
          signal: AbortSignal.timeout(3000),
        });
        log(`[replay] t=${ev.ts}ms ${ev.type}`);
      } catch (e) {
        log(`[replay] t=${ev.ts}ms ${ev.type} — ERROR: ${e.message}`);
      }
    }
  };

  do { await run(); } while (loop);
}
