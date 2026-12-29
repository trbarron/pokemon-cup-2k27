// Starts a bot's worker inside a locked-down container. Submitted bots are untrusted, so a cup always uses this.
import { execFile, execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Everything in this folder is pinned, so every cup runs the same Python and numpy. A change to it gives a new name.
const RECIPE = fileURLToPath(new URL('../docker', import.meta.url));
export const IMAGE = `pokemon-cup:${['Dockerfile', 'requirements.txt'].reduce((h, f) => h.update(readFileSync(`${RECIPE}/${f}`)), createHash('sha256')).digest('hex').slice(0, 16)}`;
const LIBRARY = fileURLToPath(new URL('../python', import.meta.url));

/** Throws a readable error unless Docker works. Builds the image the first time. */
export function prepareContainers() {
  try { execFileSync('docker', ['version'], { stdio: 'ignore', timeout: 20_000 }); } catch { throw new Error('Submitted bots run in containers, and Docker is not available. Start Docker, or add --trusted if you have read every bot.'); }
  try { execFileSync('docker', ['image', 'inspect', IMAGE], { stdio: 'ignore' }); } catch { execFileSync('docker', ['build', '--tag', IMAGE, RECIPE], { stdio: 'inherit' }); }
}

/** The command that runs `worker.py <bot> <option>` in a container, and a way to force it to stop. */
export function containerCommand(path, option, { runId = null } = {}) {
  const file = resolve(path), inside = `/bot/${basename(file)}`, name = `pokemon-cup-${randomUUID()}`;
  if (/[,"\n]/.test(file + LIBRARY)) throw new Error('Docker cannot mount a path that has a comma, a quote or a line break');
  const args = ['run', '--rm', '--interactive', '--name', name, '--pull', 'never', '--label', 'pokemon-cup',
    ...(runId ? ['--label', `pokemon-cup-run=${runId}`] : []),
    '--network', 'none', '--read-only', '--ipc', 'none', '--log-driver', 'none',
    '--user', '65534:65534', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges',
    '--memory', '512m', '--memory-swap', '512m', '--cpus', '1', '--pids-limit', '32',
    '--ulimit', 'cpu=1200', '--ulimit', 'nofile=64', '--ulimit', 'core=0', // the CPU limit ends a stuck bot even if the organizer has died
    '--mount', `type=bind,src=${LIBRARY},dst=/cup,readonly`, '--mount', `type=bind,src=${file},dst=${inside},readonly`,
    '--env', 'PYTHONHASHSEED=0', '--env', 'OPENBLAS_NUM_THREADS=1', '--workdir', '/', IMAGE, 'python', '-s', '-P', '-B', '/cup/worker.py', inside, option];
  return { command: 'docker', args, stop: () => { execFile('docker', ['kill', name], () => {}); } }; // killing the docker client alone leaves the container running
}

/** Kills every running container tagged with a pool's runId. Safe if none exist. */
export function killRunContainers(runId) {
  if (!runId) return;
  try {
    const ids = execFileSync('docker', ['ps', '-q', '--filter', `label=pokemon-cup-run=${runId}`], { encoding: 'utf8', timeout: 10_000 }).trim().split('\n').filter(Boolean);
    if (ids.length) execFileSync('docker', ['kill', ...ids], { stdio: 'ignore', timeout: 10_000 });
  } catch {}
}
