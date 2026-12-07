import { spawn } from 'node:child_process';
import type { Readable } from 'node:stream';
import { createLogger } from './logger';

const CMD_DEBUG = createLogger('CMD');
const DEFAULT_TIMEOUT_MS = 30_000;
const OUTPUT_DRAIN_MS = 100;
const MAX_OUTPUT_BYTES = 1024 * 1024;

type CommandOptions = {
  input?: string;
  timeoutMs?: number;
};

function runCommand(
  file: string,
  args: readonly string[],
  { input, timeoutMs = DEFAULT_TIMEOUT_MS }: CommandOptions
): Promise<string> {
  if (process.platform !== 'linux') return Promise.resolve('');

  return new Promise((resolve, reject) => {
    // Give shell helpers and their children a group that can be stopped together.
    const child = spawn(file, args, { detached: true });
    let exited = false;
    let stopped = false;
    let drainTimer: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => {
      stop(new Error(`Command timed out after ${timeoutMs} ms: ${file}`));
    }, timeoutMs);

    function closeOutput() {
      child.stdout.destroy();
      child.stderr.destroy();
    }

    function stop(error: Error) {
      if (stopped) return;
      stopped = true;
      clearTimeout(timer);
      clearTimeout(drainTimer);
      closeOutput();
      if (!exited && child.pid !== undefined) {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch (killError) {
          if ((killError as NodeJS.ErrnoException).code !== 'ESRCH') {
            reject(new AggregateError([error, killError], error.message));
            return;
          }
        }
      }
      reject(error);
    }

    function collect(stream: Readable, name: string) {
      let size = 0;
      const chunks: Buffer[] = [];
      stream.on('data', (chunk: Buffer) => {
        size += chunk.length;
        if (size > MAX_OUTPUT_BYTES) {
          stop(new Error(`${name} exceeded the output limit: ${file}`));
          return;
        }
        chunks.push(chunk);
      });
      return () => Buffer.concat(chunks).toString().trim();
    }

    const stdout = collect(child.stdout, 'stdout');
    const stderr = collect(child.stderr, 'stderr');
    child.once('error', (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once('exit', () => {
      exited = true;
      clearTimeout(timer);
      // Background jobs can inherit stdout and stderr after the command exits.
      if (!stopped) drainTimer = setTimeout(closeOutput, OUTPUT_DRAIN_MS);
    });
    child.once('close', (code, signal) => {
      clearTimeout(timer);
      clearTimeout(drainTimer);
      if (code === 0) {
        resolve(stdout());
      } else {
        const details = stderr();
        const message = `Command failed (${signal ?? code}): ${file}`;
        reject(new Error(details ? `${message}\n${details}` : message));
      }
    });
    child.stdin.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EPIPE') stop(error);
    });
    child.stdin.end(input);
  });
}

export function exec(
  cmd: string,
  { log = true, timeoutMs }: { log?: boolean | string; timeoutMs?: number } = {}
) {
  if (typeof log === 'string') {
    CMD_DEBUG(`$ ${log}`);
  } else if (log) {
    CMD_DEBUG(`$ ${cmd}`);
  }
  return runCommand('bash', ['-c', cmd], { timeoutMs });
}

export function execFile(
  file: string,
  args: readonly string[],
  { input, log = true, timeoutMs }: CommandOptions & { log?: boolean } = {}
) {
  if (log) {
    CMD_DEBUG(`$ ${file} ${args.join(' ')}`);
  }
  return runCommand(file, args, { input, timeoutMs });
}
