/**
 * pisim up — start real services locally from their repos in simulation mode.
 *
 * Reads the manifest's services[] section and starts each service with:
 *   - PIGATEWAY_MODE=simulation
 *   - Ports taken from manifest (so services don’t know they’re in a sim)
 *
 * Per the plan: services receive plain config and do not know it is a sim.
 * pisim enforces the localhost guard — never targets real venue IPs.
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs/promises';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * Load the venue manifest from a YAML file.
 * Returns the parsed manifest, or throws.
 */
async function loadManifest(profilePath) {
  let _yaml;
  try {
    _yaml = (await import('yaml')).default;
  } catch {
    throw new Error('yaml package is required: npm install yaml');
  }
  const raw = await fs.readFile(profilePath, 'utf8');
  return _yaml.parse(raw);
}

/**
 * Resolve the base directory for a service.
 * Looks for the service repo as a sibling of the cwd (monorepo convention).
 */
function resolveServiceDir(serviceId, baseDir = process.cwd()) {
  return path.join(baseDir, '..', serviceId);
}

/**
 * Start a service process in simulation mode.
 * Returns the child process.
 */
function startService(svc, { baseDir, env, log }) {
  const serviceDir = resolveServiceDir(svc.id, baseDir);
  const startCmd = svc.start_cmd ?? 'node';
  const startArgs = svc.start_args ?? [svc.entrypoint ?? 'bin/server.mjs'];

  const child = spawn(startCmd, startArgs, {
    cwd: serviceDir,
    env: {
      ...process.env,
      PIGATEWAY_MODE: 'simulation',
      PORT: String(svc.port),
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  child.stdout.on('data', (d) => log(`[${svc.id}] ${d.toString().trim()}`));
  child.stderr.on('data', (d) => log(`[${svc.id}!] ${d.toString().trim()}`));
  child.on('error', (e) => log(`[${svc.id}] spawn error: ${e.message}`));
  child.on('exit', (code) => log(`[${svc.id}] exited with code ${code}`));

  return child;
}

/**
 * Wait for a service's health endpoint to respond OK.
 */
async function waitHealthy(svc, { timeoutMs = 30000, log }) {
  const start = Date.now();
  const url = `http://127.0.0.1:${svc.port}${svc.health_path ?? '/health'}`;
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(2000) });
      if (res.ok) { log(`[${svc.id}] ✓ healthy at ${url}`); return; }
    } catch {}
    await new Promise((r) => setTimeout(r, 1000));
  }
  log(`[${svc.id}] ⚠ did not become healthy within ${timeoutMs}ms at ${url}`);
}

/**
 * Main entry point for `pisim up`.
 *
 * @param {object} opts
 * @param {string} opts.profile   Path to venue-profile.yaml
 * @param {string[]} [opts.only]  Service ids to start (default: all simulatable)
 * @param {function} [opts.log]   Log function
 */
export async function pisimUp({ profile, only, log = console.log }) {
  const manifest = await loadManifest(profile);

  const simulatable = new Set(
    (manifest.simulation?.simulatable ?? []).map((s) => s.device),
  );
  const deviceIds = new Set((manifest.devices ?? []).map((d) => d.id));

  // Filter services to those on simulatable devices
  let services = (manifest.services ?? []).filter((svc) =>
    simulatable.has(svc.host),
  );

  if (only?.length) {
    services = services.filter((svc) => only.includes(svc.id));
  }

  if (services.length === 0) {
    log('No simulatable services found. Check simulation.simulatable in your manifest.');
    return;
  }

  // Safety: refuse to start if any service has a non-local IP in the manifest
  for (const svc of services) {
    const device = (manifest.devices ?? []).find((d) => d.id === svc.host);
    if (device?.ip && !LOCAL_HOSTS.has(device.ip) && !device.ip.startsWith('127.') && !device.ip.startsWith('192.0.2.')) {
      throw new Error(
        `pisim up refuses to target non-local device "${device.id}" at ${device.ip}. ` +
        'Override with PISIM_TARGET_<SERVICE>=http://127.0.0.1:<port>',
      );
    }
  }

  log(`Starting ${services.length} service(s) in simulation mode:`);
  for (const svc of services) log(`  - ${svc.id} on port ${svc.port}`);

  const baseDir = process.cwd();
  const children = services.map((svc) => startService(svc, { baseDir, env: {}, log }));

  // Wait for all to become healthy
  await Promise.all(services.map((svc) => waitHealthy(svc, { log })));

  log('\nAll services started. Press Ctrl-C to stop.');

  const cleanup = () => {
    log('\n[pisim up] shutting down…');
    for (const child of children) {
      try { child.kill('SIGTERM'); } catch {}
    }
    process.exit(0);
  };
  process.once('SIGINT', cleanup);
  process.once('SIGTERM', cleanup);

  // Keep process alive
  await new Promise(() => {});
}
