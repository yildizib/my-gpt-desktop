/** Hook kinds of the chat lifecycle (docs/architecture/chat-lifecycle.md). */
export type HookKind = "transform" | "gate" | "observe";

export type GateDecision = { allow: true } | { allow: false; reason: string };

interface HookBase {
  /** Unique name, used in logs and errors. */
  id: string;
  /** Lifecycle stage, e.g. "input:transform". */
  stage: string;
  /** Lower runs first. Maskers use low numbers, loggers high ones. Default 100. */
  priority?: number;
  /** A critical hook that fails or times out blocks the request (fail-closed). */
  critical?: boolean;
  /** Give up on the hook after this long. Default 5000 ms. */
  timeoutMs?: number;
}

export interface TransformHook<T = unknown> extends HookBase {
  kind: "transform";
  run(data: T): T | Promise<T>;
}

export interface GateHook<T = unknown> extends HookBase {
  kind: "gate";
  check(data: Readonly<T>): GateDecision | Promise<GateDecision>;
}

export interface ObserveHook<T = unknown> extends HookBase {
  kind: "observe";
  observe(data: Readonly<T>): void | Promise<void>;
}

// biome-ignore lint/suspicious/noExplicitAny: hooks of different stages carry different data
export type Hook = TransformHook<any> | GateHook<any> | ObserveHook<any>;

export interface HookLogger {
  error(message: string, cause: unknown): void;
}

/** A critical hook failed, so the request must not go out. */
export class HookBlockedError extends Error {
  constructor(
    readonly hookId: string,
    readonly stage: string,
    readonly reason: unknown,
  ) {
    super(`The critical hook "${hookId}" failed at ${stage}, so the request was blocked.`);
    this.name = "HookBlockedError";
  }
}

export type GateOutcome = { allowed: true } | { allowed: false; reason: string; hookId: string };

const DEFAULT_PRIORITY = 100;
const DEFAULT_TIMEOUT_MS = 5000;

/** Runs the hooks registered for a lifecycle stage. */
export class HookPipeline {
  private readonly hooks: Hook[] = [];

  constructor(private readonly logger: HookLogger = console) {}

  register(hook: Hook): void {
    this.hooks.push(hook);
  }

  /** Hooks of one kind at a stage, ordered by priority; equal priorities keep the registration order. */
  private hooksFor<K extends HookKind>(stage: string, kind: K): Extract<Hook, { kind: K }>[] {
    return this.hooks
      .map((hook, index) => ({ hook, index }))
      .filter(({ hook }) => hook.stage === stage && hook.kind === kind)
      .sort(
        (a, b) =>
          (a.hook.priority ?? DEFAULT_PRIORITY) - (b.hook.priority ?? DEFAULT_PRIORITY) ||
          a.index - b.index,
      )
      .map(({ hook }) => hook as Extract<Hook, { kind: K }>);
  }

  /** The output of each transform hook is the input of the next. */
  async runTransform<T>(stage: string, data: T): Promise<T> {
    let current = data;
    for (const hook of this.hooksFor(stage, "transform")) {
      try {
        current = (await withTimeout(hook, () => hook.run(current))) as T;
      } catch (error) {
        this.failed(hook, error);
      }
    }
    return current;
  }

  /** Every gate runs in order; the first denial stops the turn. */
  async runGate<T>(stage: string, data: T): Promise<GateOutcome> {
    for (const hook of this.hooksFor(stage, "gate")) {
      try {
        const decision = await withTimeout(hook, () => hook.check(frozenCopy(data)));
        if (!decision.allow) return { allowed: false, reason: decision.reason, hookId: hook.id };
      } catch (error) {
        this.failed(hook, error);
      }
    }
    return { allowed: true };
  }

  /** Observers run in parallel on a frozen copy, so they cannot change the data. */
  async runObserve<T>(stage: string, data: T): Promise<void> {
    const copy = frozenCopy(data);
    await Promise.all(
      this.hooksFor(stage, "observe").map(async (hook) => {
        try {
          await withTimeout(hook, () => hook.observe(copy));
        } catch (error) {
          // an observer cannot block anything, whatever its `critical` flag says
          this.logger.error(`The observe hook "${hook.id}" failed at ${stage}; skipped.`, error);
        }
      }),
    );
  }

  /** Fail-closed for critical hooks; other hooks are logged and skipped. */
  private failed(hook: Hook, error: unknown): void {
    if (hook.critical) throw new HookBlockedError(hook.id, hook.stage, error);
    this.logger.error(`The hook "${hook.id}" failed at ${hook.stage}; skipped.`, error);
  }
}

/**
 * Sends only when the gates of `request:before` allow it; a denial returns before anything is sent.
 */
export async function sendThroughGate<T, R>(
  pipeline: HookPipeline,
  payload: T,
  send: (payload: T) => Promise<R>,
): Promise<{ sent: true; result: R } | { sent: false; reason: string; hookId: string }> {
  const outcome = await pipeline.runGate("request:before", payload);
  if (!outcome.allowed) return { sent: false, reason: outcome.reason, hookId: outcome.hookId };
  return { sent: true, result: await send(payload) };
}

async function withTimeout<R>(hook: Hook, call: () => R | Promise<R>): Promise<R> {
  const limit = hook.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`the hook "${hook.id}" did not finish within ${limit} ms`)),
      limit,
    );
  });
  try {
    return await Promise.race([Promise.resolve().then(call), timeout]);
  } finally {
    clearTimeout(timer);
  }
}

// biome-ignore lint/suspicious/noExplicitAny: handed to hooks whose data type depends on the stage
function frozenCopy(data: unknown): any {
  return deepFreeze(structuredClone(data));
}

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const inner of Object.values(value)) deepFreeze(inner);
  }
  return value;
}
