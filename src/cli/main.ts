#!/usr/bin/env node
import { describeThrown } from '../thrown.ts';
import { runCommand } from './command.ts';

// Exit code 1 means that a law failed (ADR 0004). ADR 0007 allows these handlers here. A stray exit, such as Vitest's own signal handler, gives 2.
process.exitCode = 2;
// Node.js and Vitest's handler end the process with 1 on an uncaught error. The command exits with 2.
for (const event of ['uncaughtException', 'unhandledRejection'] as const) {
  process.on(event, (e: unknown) => {
    process.stderr.write(`lexlegis: the command failed\n${e instanceof Error && e.stack ? e.stack : describeThrown(e)}\n`);
    process.exit(2);
  });
}

const code = await runCommand(process.argv.slice(2), process.stdout, process.stderr, process.env, process, process.cwd());
// A pipe is asynchronous on macOS, so exit only after both streams flush, or the end of the report is lost.
process.stdout.write('', () => process.stderr.write('', () => process.exit(code)));
