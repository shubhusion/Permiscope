import { Action, HookEffect, Policy } from '../core/types';
import { createHookPolicy } from '../defaults/hookPolicy';
import {
  createHookDecisionRecorder,
  finalizeHookDecision,
  HookAdapterOptions,
  HookDecision as HookDecisionEvent,
  HookDecisionRecorder,
} from './decisions';
import { evaluateHookAction, HookVerdict, malformedVerdict, unmappedVerdict } from './evaluate';

let sharedRecorder: HookDecisionRecorder | null | undefined;

function recorderFor(options: HookAdapterOptions): HookDecisionRecorder | null {
  if (options.recorder !== undefined) return options.recorder;
  if (sharedRecorder === undefined) sharedRecorder = createHookDecisionRecorder();
  return sharedRecorder;
}

function decisionRecord(
  input: ClaudeHookInput | undefined,
  action: Action | undefined,
  verdict: HookVerdict,
  effect: HookEffect,
): HookDecisionEvent {
  return {
    host: 'claude-code',
    tool: typeof input?.tool_name === 'string' ? input.tool_name : undefined,
    sessionId: typeof input?.session_id === 'string' ? input.session_id : undefined,
    action,
    verdict: verdict.decision,
    effect,
    reason: verdict.reason,
    reasonCode: verdict.reasonCode,
  };
}

export interface ClaudeHookInput {
  hookEventName?: string;
  tool_name?: string;
  tool_input?: Record<string, unknown>;
  session_id?: string;
}

export type HookDecision = 'allow' | 'deny' | 'ask';

export interface ClaudeHookOutput {
  hookSpecificOutput: {
    hookEventName: 'PreToolUse';
    permissionDecision: HookDecision;
    permissionDecisionReason: string;
  };
}

const COMMAND_TOOLS = new Set(['Bash', 'PowerShell']);
const WRITE_TOOLS = new Set(['Write', 'Edit', 'NotebookEdit']);
const READ_TOOLS = new Set(['Read', 'NotebookRead', 'Glob', 'Grep']);

function text(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/** Translate a Claude Code tool call into a governed action. Unknown tools return null. */
export function mapHookAction(input: ClaudeHookInput, now: Date = new Date()): Action | null {
  const tool = typeof input.tool_name === 'string' ? input.tool_name : '';
  const rawInput = input.tool_input;
  const toolInput: Record<string, unknown> =
    rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput) ? rawInput : {};
  const base = {
    agentId: typeof input.session_id === 'string' ? input.session_id : 'claude-code-hook',
    timestamp: now,
  };

  if (COMMAND_TOOLS.has(tool)) {
    const command = text(toolInput.command);
    return command ? { ...base, actionName: 'run_command', parameters: { command } } : null;
  }
  if (WRITE_TOOLS.has(tool)) {
    // NotebookEdit carries notebook_path, not file_path (#343).
    const filePath = text(toolInput.file_path) ?? text(toolInput.notebook_path);
    return filePath
      ? // The governed path is applied LAST: a `path` key inside tool_input must
        // never overwrite the file_path the host will actually write (#337).
        { ...base, actionName: 'write_file', parameters: { ...toolInput, path: filePath } }
      : null;
  }
  if (READ_TOOLS.has(tool)) {
    const filePath =
      text(toolInput.file_path) ?? text(toolInput.path) ?? text(toolInput.notebook_path);
    return filePath ? { ...base, actionName: 'read_file', parameters: { path: filePath } } : null;
  }
  if (tool === 'WebFetch') {
    const url = text(toolInput.url);
    return url ? { ...base, actionName: 'call_api', parameters: { url } } : null;
  }
  return null;
}

function decision(permissionDecision: HookDecision, reason: string): ClaudeHookOutput {
  return {
    hookSpecificOutput: {
      hookEventName: 'PreToolUse',
      permissionDecision,
      permissionDecisionReason: reason,
    },
  };
}

/**
 * Evaluate Claude Code hook input. Returns null when there is no verdict to
 * report (for example PostToolUse, which is observational). Never returns an
 * implicit allow: unmapped tools require confirmation and parse failures deny.
 */
export async function runHook(
  raw: string,
  policy: Policy = createHookPolicy(),
  now: Date = new Date(),
  options: HookAdapterOptions = {},
): Promise<ClaudeHookOutput | null> {
  const recorder = recorderFor(options);
  const finalize = (
    record: HookDecisionEvent,
    output: ClaudeHookOutput,
  ): Promise<ClaudeHookOutput> =>
    finalizeHookDecision({
      decision: record,
      output,
      recorder,
      isDeny: (value) => value.hookSpecificOutput.permissionDecision === 'deny',
      deny: (reason) => decision('deny', reason),
    });

  let input: ClaudeHookInput | undefined;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') throw new Error('non-object payload');
    input = parsed as ClaudeHookInput;
  } catch {
    const verdict = malformedVerdict('Permiscope could not parse hook input; failing closed');
    return finalize(
      decisionRecord(undefined, undefined, verdict, 'deny'),
      decision(verdict.decision, verdict.reason),
    );
  }
  if (input.hookEventName === 'PostToolUse') return null;

  const action = mapHookAction(input, now);
  if (!action) {
    const verdict = unmappedVerdict();
    return finalize(
      decisionRecord(input, undefined, verdict, 'ask'),
      decision(verdict.decision, verdict.reason),
    );
  }

  const verdict = await evaluateHookAction(action, policy);
  return finalize(
    decisionRecord(input, action, verdict, verdict.decision),
    decision(verdict.decision, verdict.reason),
  );
}
