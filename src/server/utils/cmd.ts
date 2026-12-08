import { spawn } from 'node:child_process';
import type { Readable } from 'node:stream';
import { createLogger } from './logger';

const CMD_DEBUG = createLogger('CMD');
const DEFAULT_TIMEOUT_MS = 30_000;
const MAX_OUTPUT_BYTES = 1024 * 1024;

type CommandOptions = {
  input?: string;
  timeoutMs?: number;
};

function collectOutput(stream: Readable, onOverflow: () => void) {
  const chunks: Buffer[] = [];
  let size = 0;
  stream.on('data', (chunk: Buffer) => {
    size += chunk.length;
    if (size > MAX_OUTPUT_BYTES) {
      onOverflow();
      return;
    }
    chunks.push(chunk);
  });
  return () => Buffer.concat(chunks).toString().trim();
}

function killProcessGroup(pid: number) {
  try {
    process.kill(-pid, 'SIGKILL');
  } catch (error) {
    CMD_DEBUG(`process group ${pid} is gone: ${(error as Error).message}`);
  }
}

function runCommand(
  file: string,
  args: readonly string[],
  description: string,
  { input, timeoutMs = DEFAULT_TIMEOUT_MS }: CommandOptions
): Promise<string> {
  if (process.platform !== 'linux') {
    return Promise.resolve('');
  }

  return new Promise((resolve, reject) => {
    const child = spawn(file, args, { detached: true });
    let failure: string | undefined;

    const stop = (reason: string) => {
      if (failure !== undefined) return;
      failure = reason;
      if (child.pid !== undefined) killProcessGroup(child.pid);
    };

    const timer = setTimeout(
      () => stop(`timed out after ${timeoutMs} ms`),
      timeoutMs
    );
    const stdout = collectOutput(child.stdout, () =>
      stop('output limit exceeded')
    );
    const stderr = collectOutput(child.stderr, () =>
      stop('output limit exceeded')
    );

    child.on('error', (error) => {
      failure ??= error.message;
    });

    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (failure === undefined && code === 0) {
        resolve(stdout());
        return;
      }
      const message = `Command failed (${failure ?? signal ?? `exit code ${code}`}): ${description}`;
      const details = stderr();
      reject(new Error(details ? `${message}\n${details}` : message));
    });

    child.stdin.on('error', (error) => {
      CMD_DEBUG(`stdin closed early: ${description}: ${error.message}`);
    });
    child.stdin.end(input);
  });
}

export function exec(
  cmd: string,
  { log = true, timeoutMs }: { log?: boolean | string; timeoutMs?: number } = {}
) {
  const description = typeof log === 'string' ? log : cmd;
  if (log !== false) {
    CMD_DEBUG(`$ ${description}`);
  }
  return runCommand('bash', ['-c', cmd], description, { timeoutMs });
}

export function execFile(
  file: string,
  args: readonly string[],
  { input, log = true, timeoutMs }: CommandOptions & { log?: boolean } = {}
) {
  const description = [file, ...args].join(' ');
  if (log) {
    CMD_DEBUG(`$ ${description}`);
  }
  return runCommand(file, args, description, { input, timeoutMs });
}
