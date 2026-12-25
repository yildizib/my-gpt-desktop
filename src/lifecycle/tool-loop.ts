import { createBasicMasker } from "./basic-masker";
import { HookPipeline } from "./hook-pipeline";
import type { MaskVault } from "./mask-vault";
import type { MaskingRule } from "./masking-rules";

export interface ToolCall {
  id: string;
  name: string;
  /** As the model wrote them: masked. */
  arguments: unknown;
}

export interface LoopMessage {
  role: "user" | "assistant" | "tool";
  content: string;
  toolCallId?: string;
  toolCalls?: ToolCall[];
}

export interface ModelTurn {
  text: string;
  toolCalls: ToolCall[];
}

export interface ToolLoopOptions {
  /** Sends the (masked) conversation to the model. */
  callModel(messages: LoopMessage[]): Promise<ModelTurn>;
  /** Runs a tool with the real arguments. Only called after approval. */
  runTool(name: string, args: unknown): Promise<unknown>;
  /** Asks the user. The call is shown with its masked arguments. */
  approve(call: ToolCall): Promise<boolean>;
  vault: MaskVault;
  maxIterations: number;
  /** Masks tool results again; defaults to the basic masker. */
  pipeline?: HookPipeline;
  /** The rules of the built-in masker; the defaults when not given. */
  rules?: readonly MaskingRule[];
}

/** The loop did not end within the allowed number of model calls. */
export class ToolLoopLimitError extends Error {
  constructor(readonly maxIterations: number) {
    super(`The model kept calling tools; stopped after ${maxIterations} rounds.`);
    this.name = "ToolLoopLimitError";
  }
}

const DENIED = "The user denied this tool call. It was not run.";

/**
 * Tools whose arguments leave this computer for a third party (a web site, a search engine). They get
 * the arguments as the model wrote them: placeholders are never replaced by real values.
 */
export const MASKED_ARGUMENT_TOOLS: ReadonlySet<string> = new Set(["web_fetch", "web_search"]);

/** The arguments a tool runs with: real values, except for tools that send them outside. */
export function argumentsToRun(call: ToolCall, vault: Pick<MaskVault, "unmaskDeep">): unknown {
  return MASKED_ARGUMENT_TOOLS.has(call.name) ? call.arguments : vault.unmaskDeep(call.arguments);
}

/**
 * Runs the conversation until the model answers without a tool call. Arguments are unmasked only
 * after the user approved and only to run the tool; the result is masked again before the model
 * sees it (chat lifecycle, stages 8 and 9). Returns the final answer and the whole conversation.
 */
export async function runToolLoop(
  messages: LoopMessage[],
  options: ToolLoopOptions,
): Promise<{ text: string; messages: LoopMessage[] }> {
  const pipeline = options.pipeline ?? new HookPipeline();
  pipeline.register(createBasicMasker(options.vault, "tool:after", options.rules));
  const conversation = [...messages];

  for (let round = 1; round <= options.maxIterations; round++) {
    const turn = await options.callModel(conversation);
    if (turn.toolCalls.length === 0) return { text: turn.text, messages: conversation };

    conversation.push({ role: "assistant", content: turn.text, toolCalls: turn.toolCalls });
    for (const call of turn.toolCalls) {
      const content = (await options.approve(call))
        ? await runApproved(call, options, pipeline)
        : DENIED;
      conversation.push({ role: "tool", content, toolCallId: call.id });
    }
  }
  throw new ToolLoopLimitError(options.maxIterations);
}

async function runApproved(
  call: ToolCall,
  options: ToolLoopOptions,
  pipeline: HookPipeline,
): Promise<string> {
  let output: string;
  try {
    const result = await options.runTool(call.name, argumentsToRun(call, options.vault));
    output = typeof result === "string" ? result : JSON.stringify(result);
  } catch (error) {
    output = `The tool failed: ${error instanceof Error ? error.message : String(error)}`;
  }
  return pipeline.runTransform("tool:after", output);
}
