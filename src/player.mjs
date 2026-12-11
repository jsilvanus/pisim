import fs from 'node:fs/promises';
import path from 'node:path';

const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\])$/;

/**
 * Default service targets for pisim scenarios.
 * Ports match the real service defaults from their .env.example files.
 * Override any entry with PISIM_TARGET_<NAME>=http://host:port.
 */
export const DEFAULT_TARGETS = {
  pigateway:  'http://127.0.0.1:3000',  // PIGATEWAY_PORT
  pimatrix:   'http://127.0.0.1:3101',  // PIGATEWAY_PIMATRIX_API_URL
  picam:      'http://127.0.0.1:3102',  // canonical per plan
  pivoice:    'http://127.0.0.1:3106',  // PIGATEWAY_PIVOICE_API_URL
  pisound:    'http://127.0.0.1:3105',  // PIGATEWAY_PISOUND_API_URL
  pitube:     'http://127.0.0.1:3500',  // PIGATEWAY_PITUBE_API_URL
  pitally:    'http://127.0.0.1:3107',  // PIGATEWAY_PITALLY_API_URL
  piprogram:  'http://127.0.0.1:3104',  // PIGATEWAY_PIPROGRAM_API_URL
  picanva:    'http://127.0.0.1:3103',  // PIGATEWAY_PICANVA_API_URL
  picomposer: 'http://127.0.0.1:3460',
  pirundown:  'http://127.0.0.1:3400',
  pidirector: 'http://127.0.0.1:3450',
};

export function resolveTargets(env = process.env, overrides = {}) {
  const t = { ...DEFAULT_TARGETS };
  for (const [k, v] of Object.entries(env)) {
    const m = /^PISIM_TARGET_(.+)$/.exec(k);
    if (m && v) t[m[1].toLowerCase()] = v;
  }
  return { ...t, ...overrides };
}

/** A simulation must never act on real equipment: only local targets unless explicitly allowed. */
export function assertTargetsAllowed(targets, used, allowRemote = false) {
  for (const name of used) {
    const url = targets[name];
    if (!url) throw new Error(`unknown target "${name}" (set PISIM_TARGET_${name.toUpperCase()})`);
    if (!allowRemote && !LOCAL.test(new URL(url).hostname)) {
      throw new Error(`target "${name}" is ${url}, not local; pass --allow-remote to override`);
    }
  }
}

export async function runScenario(steps, { targets, outDir = 'pisim-out', timing = true, fetchFn = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), log = console.log } = {}) {
  const start = Date.now();
  const results = [];
  for (const [i, step] of steps.entries()) {
    if (timing) {
      const wait = step.at - (Date.now() - start);
      if (wait > 0) await sleep(wait);
    }
    const base = targets[step.target].replace(/\/+$/, '');
    const hasBody = step.body !== undefined;
    const init = {
      method: step.method ?? (hasBody ? 'POST' : 'GET'),
      headers: { ...(hasBody ? { 'Content-Type': 'application/json' } : {}), ...(step.headers ?? {}) },
      ...(hasBody ? { body: JSON.stringify(step.body) } : {}),
    };
    let status = 0, error;
    try {
      const res = await fetchFn(base + step.path, init);
      status = res.status;
      if (step.save) {
        await fs.mkdir(outDir, { recursive: true });
        await fs.writeFile(path.join(outDir, step.save), Buffer.from(await res.arrayBuffer()));
      } else {
        await res.arrayBuffer().catch(() => {});
      }
    } catch (e) {
      error = e instanceof Error ? e.message : String(e);
    }
    const label = step.label ?? `${init.method} ${step.target}${step.path}`;
    log(`#${i + 1} t=${step.at}ms ${label} -> ${error ? 'ERROR ' + error : status}`);
    results.push({ i: i + 1, label, status, error });
  }
  return results;
}
