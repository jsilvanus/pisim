/**
 * pivoice telemetry simulation.
 *
 * Sends simulated pivoice VAD (Voice Activity Detection) telemetry packets
 * to pigateway's UDP ingest port at realistic timing.
 *
 * Packet format matches what the real pivoice service sends.
 * Can replay from a fixture JSONL file or generate synthetic packets.
 */
import dgram from 'node:dgram';
import fs from 'node:fs/promises';

/** Synthetic activity sequences for testing. */
export const SYNTHETIC_SEQUENCES = {
  speech_music: [
    { ts: 0, activity: 'silence', confidence: 0.98 },
    { ts: 2000, activity: 'speech', confidence: 0.91, speaker: 'speaker1' },
    { ts: 4000, activity: 'speech', confidence: 0.95, speaker: 'speaker1' },
    { ts: 6000, activity: 'music', confidence: 0.88 },
    { ts: 8000, activity: 'music', confidence: 0.92 },
    { ts: 10000, activity: 'silence', confidence: 0.97 },
  ],
  silence: [
    { ts: 0, activity: 'silence', confidence: 0.99 },
    { ts: 2000, activity: 'silence', confidence: 0.99 },
    { ts: 4000, activity: 'silence', confidence: 0.99 },
  ],
  speech_only: [
    { ts: 0, activity: 'speech', confidence: 0.90, speaker: 'speaker1' },
    { ts: 2000, activity: 'speech', confidence: 0.93, speaker: 'speaker1' },
    { ts: 4000, activity: 'speech', confidence: 0.88, speaker: 'speaker2' },
    { ts: 6000, activity: 'silence', confidence: 0.95 },
  ],
};

/**
 * Load telemetry packets from a JSONL fixture file.
 * Each line: { ts, activity, confidence, speaker? }
 */
export async function loadTelemetryFixture(filePath) {
  const raw = await fs.readFile(filePath, 'utf8');
  return raw.trim().split('\n').filter(Boolean).map((line) => JSON.parse(line));
}

/**
 * Send a single pivoice telemetry packet via UDP.
 *
 * @param {object} packet   { activity, confidence, speaker? }
 * @param {object} target   { host, port }
 * @returns {Promise<void>}
 */
export function sendTelemetry(packet, { host = '127.0.0.1', port = 3101 } = {}) {
  return new Promise((resolve, reject) => {
    const sock = dgram.createSocket('udp4');
    const buf = Buffer.from(JSON.stringify(packet));
    sock.send(buf, 0, buf.length, port, host, (err) => {
      sock.close();
      if (err) reject(err); else resolve();
    });
  });
}

/**
 * Replay a sequence of telemetry packets at their original timing.
 *
 * @param {object[]} packets    Array of { ts, activity, confidence, speaker? }
 * @param {object}   opts
 * @param {string}   opts.host
 * @param {number}   opts.port
 * @param {number}   [opts.speed=1]   Playback speed multiplier
 * @param {boolean}  [opts.loop=false]
 * @param {Function} [opts.log]
 */
export async function replayTelemetry(packets, { host = '127.0.0.1', port = 3101, speed = 1, loop = false, log = () => {} } = {}) {
  const run = async () => {
    const start = Date.now();
    for (const pkt of packets) {
      const targetTime = pkt.ts / speed;
      const elapsed = Date.now() - start;
      const wait = targetTime - elapsed;
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));

      const { ts, ...payload } = pkt;
      await sendTelemetry({ ...payload, simulated: true }, { host, port });
      log(`[telemetry] t=${pkt.ts}ms ${pkt.activity} (confidence=${pkt.confidence})`);
    }
  };

  do { await run(); } while (loop);
}

/**
 * Run a synthetic telemetry sequence by name.
 */
export async function runSyntheticTelemetry(sequence = 'speech_music', opts = {}) {
  const packets = SYNTHETIC_SEQUENCES[sequence];
  if (!packets) throw new Error(`Unknown sequence "${sequence}". Known: ${Object.keys(SYNTHETIC_SEQUENCES).join(', ')}`);
  return replayTelemetry(packets, opts);
}
