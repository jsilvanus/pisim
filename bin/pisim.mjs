#!/usr/bin/env node
import fs from 'node:fs/promises';
import { parseScenario } from '../src/scenario.mjs';
import { parseVtt } from '../src/vtt.mjs';
import { createFakeAuditor } from '../src/fake-auditor.mjs';
import { assertTargetsAllowed, resolveTargets, runScenario } from '../src/player.mjs';

const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n, d) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : d; };
const [cmd, file] = args;

if (cmd === 'auditor') {
  const vtt = args.find((a, i) => i > 0 && !a.startsWith('--') && !['--port', '--speed', '--lang', '--api-key'].includes(args[i - 1]));
  if (!vtt) { console.error('Usage: pisim auditor <file.vtt> [--port 8090] [--speed 1] [--loop] [--lang fi] [--api-key k]'); process.exit(1); }
  const cues = parseVtt(await fs.readFile(vtt, 'utf8'));
  if (!cues.length) { console.error('no cues found in ' + vtt); process.exit(1); }
  const fake = createFakeAuditor({ cues, speed: Number(opt('--speed', 1)) || 1, loop: flag('--loop'), language: opt('--lang', 'fi'), apiKey: opt('--api-key'), log: (m) => console.log(m) });
  const addr = await fake.listen(Number(opt('--port', 8090)), opt('--host', '127.0.0.1'));
  console.log(`pisim auditor on http://${addr.address}:${addr.port} replaying ${cues.length} cues from ${vtt}`);
  process.on('SIGINT', async () => { await fake.close(); process.exit(0); });

} else if (cmd === 'up') {
  const profile = opt('--profile', process.env.VENUE_PROFILE_PATH);
  if (!profile) {
    console.error('Usage: pisim up --profile <venue-profile.yaml> [--only svc1,svc2]');
    console.error('       or set VENUE_PROFILE_PATH');
    process.exit(1);
  }
  const only = opt('--only', null)?.split(',').map((s) => s.trim()).filter(Boolean);
  const { pisimUp } = await import('../src/up.mjs');
  await pisimUp({ profile, only, log: console.log });

} else if (cmd === 'telemetry') {
  // pisim telemetry [--sequence speech_music] [--host 127.0.0.1] [--port 3101] [--speed 1] [--loop] [--file fixture.jsonl]
  const { replayTelemetry, runSyntheticTelemetry, loadTelemetryFixture } = await import('../src/telemetry.mjs');
  const host = opt('--host', '127.0.0.1');
  const port = Number(opt('--port', 3101));
  const speed = Number(opt('--speed', 1)) || 1;
  const loop = flag('--loop');
  const fixtureFile = opt('--file', null);
  if (fixtureFile) {
    const packets = await loadTelemetryFixture(fixtureFile);
    console.log(`pisim telemetry: replaying ${packets.length} packets from ${fixtureFile}`);
    await replayTelemetry(packets, { host, port, speed, loop, log: console.log });
  } else {
    const sequence = opt('--sequence', 'speech_music');
    console.log(`pisim telemetry: synthetic sequence "${sequence}" → ${host}:${port}`);
    await runSyntheticTelemetry(sequence, { host, port, speed, loop, log: console.log });
  }

} else if (cmd === 'replay') {
  // pisim replay <events.jsonl> [--gateway http://127.0.0.1:3100] [--speed 1] [--loop]
  const evFile = file;
  if (!evFile) {
    console.error('Usage: pisim replay <events.jsonl> [--gateway http://127.0.0.1:3100] [--speed 1] [--loop]');
    process.exit(1);
  }
  const { loadEvents, replayEvents } = await import('../src/replay.mjs');
  const events = await loadEvents(evFile);
  const gatewayUrl = opt('--gateway', 'http://127.0.0.1:3100');
  const speed = Number(opt('--speed', 1)) || 1;
  const loop = flag('--loop');
  console.log(`pisim replay: ${events.length} events from ${evFile} → ${gatewayUrl} (speed=${speed})`);
  await replayEvents(events, { gatewayUrl, speed, loop, log: console.log });

} else if (cmd !== 'run' || !file) {
  console.log(`pisim - scenario player and simulator for the Pi ecosystem

  pisim run <scenario.jsonl> [--no-timing] [--out <dir>] [--allow-remote]
      Replay a JSONL scenario against local services.

  pisim auditor <file.vtt> [--port 8090] [--speed 1] [--loop] [--lang fi] [--api-key k]
      Fake liturgos-auditor: replays VTT cues as live transcript events.

  pisim up --profile <venue-profile.yaml> [--only svc1,svc2]
      Start services from their repos in simulation mode (PIGATEWAY_MODE=simulation).
      Only targets simulatable devices from manifest.simulation.simulatable.

  pisim telemetry [--sequence speech_music] [--file fixture.jsonl]
                  [--host 127.0.0.1] [--port 3101] [--speed 1] [--loop]
      Send simulated pivoice VAD telemetry via UDP.

  pisim replay <events.jsonl> [--gateway http://127.0.0.1:3100] [--speed 1] [--loop]
      Replay recorded gateway SSE events at original timing.

Env:
  PISIM_TARGET_<NAME>=http://host:port  Override a service target URL
  VENUE_PROFILE_PATH                    Default profile for pisim up
`);
  process.exit(cmd ? 1 : 0);
}

if (cmd === 'run' && file) {
  try {
    const steps = parseScenario(await fs.readFile(file, 'utf8'));
    const targets = resolveTargets();
    assertTargetsAllowed(targets, new Set(steps.map((s) => s.target)), flag('--allow-remote'));
    const results = await runScenario(steps, { targets, outDir: opt('--out', 'pisim-out'), timing: !flag('--no-timing') });
    process.exit(results.some((r) => r.error || r.status >= 400) ? 2 : 0);
  } catch (e) {
    console.error('Error:', e.message);
    process.exit(1);
  }
}
