import { parse } from 'shell-quote';

export type CommandParseResult = { ok: true; argv: string[] } | { ok: false; reason: string };

const SHELLS = new Set(['sh', 'bash', 'dash', 'zsh', 'cmd', 'cmd.exe', 'powershell', 'pwsh']);
// Every flag that makes a shell run a caller-supplied string. The comparison is
// case-insensitive, so `-Command` and `-COMMAND` are both covered.
const SHELL_COMMAND_FLAGS = new Set([
  '-c',
  '-e',
  '-ec',
  '-enc',
  '-encodedcommand',
  '-command',
  '-f',
  '-file',
  '-s',
  '/c',
  '/k',
  '/r',
  '//c',
  '--command',
  '-encoded',
]);

const INTERPRETERS = new Set(['python', 'python3', 'node', 'deno', 'bun', 'perl', 'ruby', 'php']);

function isShellCommandFlag(arg: string): boolean {
  const lower = arg.toLowerCase();
  if (SHELL_COMMAND_FLAGS.has(lower)) return true;
  // Bundled POSIX short flags: -lc, -xc, -ec, -cl, …
  if (/^-[a-z]{2,3}$/i.test(arg) && /[cesf]/i.test(arg)) return true;
  // PowerShell parameter prefixes are accepted by the host itself (-enc, -comm, …).
  if (/^-(enc|encodedcommand|command|file)/i.test(arg)) return true;
  return false;
}

function isInterpreterCodeFlag(arg: string): boolean {
  const lower = arg.toLowerCase();
  if (lower === '-c' || lower === '-e' || lower === '-r' || lower === '--eval') return true;
  // Bundled forms such as perl -pe / ruby -e variants.
  return /^-[cp]*e$/i.test(arg);
}

function basename(value: string): string {
  const parts = value.split(/[\\/]/);
  return parts[parts.length - 1].toLowerCase();
}

/**
 * Normalize an executable name for allowlist comparison: basename, lowercase,
 * and no Windows launcher extension. `C:\tools\Git.EXE` and `git` both become
 * `git`; the actual spawn still uses the original argv.
 */
export function normalizeCommandName(value: string): string {
  return basename(value).replace(/\.(exe|cmd|bat)$/i, '');
}

/**
 * Parse a command into an argv array without interpreting shell syntax.
 *
 * Why: regexes matched against a mutated command string are fail-open — stripping
 * `$()` makes `$(rm -rf /)` look harmless while the shell still runs it. Parsing
 * first lets us reject operators entirely and execute the remaining words as argv,
 * so what is authorized is exactly what runs.
 */
export function parseCommand(command: string): CommandParseResult {
  if (typeof command !== 'string' || command.trim() === '') {
    return { ok: false, reason: 'empty command' };
  }
  // shell-quote expands unknown $VAR to an empty token; reject substitution
  // syntax in the raw string instead of silently changing the command.
  if (command.includes('$') || command.includes('`')) {
    return { ok: false, reason: 'shell substitution is not allowed' };
  }
  // shell-quote parses newlines as plain whitespace, flattening a multi-line
  // command into one argv. Hook hosts execute the ORIGINAL string in a real
  // shell, where newline separates commands the policy never saw (#336).
  if (/[\n\r\0\u2028\u2029]/.test(command)) {
    return { ok: false, reason: 'multi-line commands are not allowed' };
  }

  let tokens: unknown[];
  try {
    tokens = parse(command);
  } catch {
    return { ok: false, reason: 'malformed command' };
  }

  const argv: string[] = [];
  for (const token of tokens) {
    if (typeof token !== 'string') {
      return { ok: false, reason: 'shell operators and comments are not allowed' };
    }
    if (token.includes('`') || token.includes('$')) {
      return { ok: false, reason: 'shell substitution is not allowed' };
    }
    argv.push(token);
  }

  if (argv.length === 0) {
    return { ok: false, reason: 'empty command' };
  }

  const executable = normalizeCommandName(argv[0]);
  if (SHELLS.has(executable) && argv.slice(1).some((arg) => isShellCommandFlag(arg))) {
    return { ok: false, reason: 'nested shells are not allowed' };
  }
  if (INTERPRETERS.has(executable) && argv.slice(1).some((arg) => isInterpreterCodeFlag(arg))) {
    return { ok: false, reason: 'interpreter code execution is not allowed' };
  }

  return { ok: true, argv };
}
