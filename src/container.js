// Starts a bot's worker inside a locked-down container. Submitted bots are untrusted, so a cup always uses this.
import { execFile, execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { basename, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Pinned, so every cup runs the same Python.
export const IMAGE = 'python:3.12.16-slim@sha256:d348349087e79cfc52b4a3eda389c62ff9cee8f71f01cafb9e0f4e3e7eb70c14';
const LIBRARY = fileURLToPath(new URL('../python', import.meta.url));

/** Throws a readable error unless Docker works. Downloads the image the first time. */
export function prepareContainers() {
  try { execFileSync('docker', ['version'], { stdio: 'ignore', timeout: 20_000 }); } catch { throw new Error('Submitted bots run in containers, and Docker is not available. Start Docker, or add --trusted if you have read every bot.'); }
  try { execFileSync('docker', ['image', 'inspect', IMAGE], { stdio: 'ignore' }); } catch { execFileSync('docker', ['pull', IMAGE], { stdio: 'inherit' }); }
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
    '--env', 'PYTHONHASHSEED=0', '--workdir', '/', IMAGE, 'python', '-s', '-P', '-B', '/cup/worker.py', inside, option];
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
