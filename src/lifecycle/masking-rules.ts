import { DEFAULT_RULES } from "./default-rules";
import type { MaskVault } from "./mask-vault";

export { DEFAULT_RULES };

/** One rule of the built-in masker: what to look for and the placeholder kind it becomes. */
export interface MaskingRule {
  id: string;
  name: string;
  /** Capital letters and digits; the placeholder is `<KIND_1>`. */
  kind: string;
  /**
   * A regular expression, matched without regard to case. When it has a group named "value", only
   * that part is masked.
   */
  pattern: string;
  enabled: boolean;
}

export const MAX_PATTERN_LENGTH = 500;
const KIND = /^[A-Z][A-Z0-9]{0,19}$/;
const PLACEHOLDER_SPLIT = /(<[A-Z][A-Z0-9]*_\d+>)/;
const EMPTY_MATCH_PROBES = ["", "a b 1 - _ . @ x1"];

/** "d" tells where a group starts. A web view that does not know it must still mask. */
const FLAGS = (() => {
  try {
    return new RegExp("", "gid").flags;
  } catch {
    return "gi";
  }
})();

function compile(pattern: string): RegExp {
  return new RegExp(pattern, FLAGS);
}

type RuleText = Pick<MaskingRule, "name" | "kind" | "pattern">;

function patternProblem(pattern: string): string | undefined {
  if (pattern === "") return "Enter a pattern.";
  if (pattern.length > MAX_PATTERN_LENGTH) {
    return `The pattern is longer than ${MAX_PATTERN_LENGTH} characters.`;
  }
  let expression: RegExp;
  try {
    expression = compile(pattern);
  } catch (error) {
    return `The pattern is not a valid expression: ${error instanceof Error ? error.message : String(error)}`;
  }
  const matchesNothingUseful = EMPTY_MATCH_PROBES.some((probe) =>
    [...probe.matchAll(expression)].some((match) => match[0] === ""),
  );
  return matchesNothingUseful
    ? "The pattern matches empty text, so it would match everywhere."
    : undefined;
}

/** The reason for each part of a rule that is not valid; empty when the rule can be used. */
export function ruleProblems(rule: RuleText): Partial<Record<keyof RuleText, string>> {
  const problems: Partial<Record<keyof RuleText, string>> = {};
  if (rule.name.trim() === "") problems.name = "Give the rule a name.";
  if (!KIND.test(rule.kind)) {
    problems.kind =
      "The kind must be capital letters and digits and start with a letter, such as PROJECT.";
  }
  const pattern = patternProblem(rule.pattern);
  if (pattern) problems.pattern = pattern;
  return problems;
}

/** Why a rule cannot be used, or `null` when it can. */
export function validateRule(rule: RuleText): string | null {
  const problems = ruleProblems(rule);
  return problems.name ?? problems.kind ?? problems.pattern ?? null;
}

/** The values a rule finds in a text without placeholders, and where each one starts. */
function* hits(text: string, expression: RegExp): Generator<{ value: string; start: number }> {
  for (const match of text.matchAll(expression)) {
    const value = match.groups?.value ?? match[0];
    const start = match.indices?.groups?.value?.[0] ?? match.index + match[0].lastIndexOf(value);
    if (value !== "") yield { value, start };
  }
}

function replaceHits(text: string, expression: RegExp, replace: (value: string) => string) {
  let result = "";
  let end = 0;
  for (const { value, start } of hits(text, expression)) {
    result += text.slice(end, start) + replace(value);
    end = start + value.length;
  }
  return result + text.slice(end);
}

/**
 * Masks every enabled rule's matches with the vault's placeholders. A rule that cannot be used is
 * skipped, so a bad rule never stops a message. Placeholders already in the text are left alone.
 */
export function applyRules(
  text: string,
  rules: readonly MaskingRule[],
  vault: Pick<MaskVault, "mask">,
): string {
  let result = text;
  for (const rule of rules) {
    if (!rule.enabled || validateRule(rule) !== null) continue;
    const expression = compile(rule.pattern);
    result = result
      .split(PLACEHOLDER_SPLIT)
      .map((part, index) =>
        index % 2 === 1
          ? part
          : replaceHits(part, expression, (value) => vault.mask(rule.kind, value)),
      )
      .join("");
  }
  return result;
}

/** One value a rule found: what it is, what kind of rule found it and where in the text. */
export interface RuleMatch {
  kind: string;
  text: string;
  start: number;
  end: number;
}

/** Where the enabled rules find values in a text (placeholders already in the text are skipped). */
export function findWithRules(text: string, rules: readonly MaskingRule[]): RuleMatch[] {
  const matches: RuleMatch[] = [];
  for (const rule of rules) {
    if (!rule.enabled || validateRule(rule) !== null) continue;
    const expression = compile(rule.pattern);
    let offset = 0;
    text.split(PLACEHOLDER_SPLIT).forEach((part, index) => {
      if (index % 2 === 0) {
        for (const { value, start } of hits(part, expression)) {
          const from = offset + start;
          matches.push({ kind: rule.kind, text: value, start: from, end: from + value.length });
        }
      }
      offset += part.length;
    });
  }
  return matches.sort((a, b) => a.start - b.start);
}

const STORAGE_KEY = "maskingRules";
/** The ids of the default rules that a saved list has already seen. */
const KNOWN_KEY = "maskingRulesKnown";
/** The default rules of the versions that did not save this list yet (up to v0.2.3). */
const FIRST_DEFAULTS = ["email", "ip", "host"];

export interface RuleStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function defaultStorage(): RuleStorage | null {
  return typeof localStorage === "undefined" ? null : localStorage;
}

function isRuleShape(value: unknown): value is MaskingRule {
  const rule = value as Partial<MaskingRule> | null;
  return (
    typeof rule === "object" &&
    rule !== null &&
    typeof rule.id === "string" &&
    typeof rule.name === "string" &&
    typeof rule.kind === "string" &&
    typeof rule.pattern === "string" &&
    typeof rule.enabled === "boolean"
  );
}

function knownDefaults(storage: RuleStorage | null): string[] {
  try {
    const known: unknown = JSON.parse(storage?.getItem(KNOWN_KEY) ?? "null");
    return Array.isArray(known) ? known.map(String) : FIRST_DEFAULTS;
  } catch {
    return FIRST_DEFAULTS;
  }
}

/**
 * Adds the default rules a saved list has not seen yet. The defaults come in their own order,
 * because a rule never sees what an earlier one has masked; the user's rules follow. A default the
 * user deleted stays deleted, and an emptied list stays empty.
 */
function withNewDefaults(saved: MaskingRule[], known: string[]): MaskingRule[] {
  if (saved.length === 0 || DEFAULT_RULES.every((rule) => known.includes(rule.id))) return saved;
  const defaults = DEFAULT_RULES.flatMap((rule) => {
    const own = saved.find((item) => item.id === rule.id);
    if (own) return [own];
    return known.includes(rule.id) ? [] : [{ ...rule }];
  });
  return [...defaults, ...saved.filter((rule) => !DEFAULT_RULES.some((d) => d.id === rule.id))];
}

/** The saved rules; the defaults when nothing usable was saved. An empty saved list stays empty. */
export function loadRules(storage: RuleStorage | null = defaultStorage()): MaskingRule[] {
  try {
    const saved: unknown = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "null");
    if (!Array.isArray(saved)) return DEFAULT_RULES.map((rule) => ({ ...rule }));
    return withNewDefaults(saved.filter(isRuleShape), knownDefaults(storage));
  } catch {
    return DEFAULT_RULES.map((rule) => ({ ...rule }));
  }
}

export function saveRules(
  rules: readonly MaskingRule[],
  storage: RuleStorage | null = defaultStorage(),
) {
  storage?.setItem(STORAGE_KEY, JSON.stringify(rules));
  storage?.setItem(KNOWN_KEY, JSON.stringify(DEFAULT_RULES.map((rule) => rule.id)));
}

/** A throwaway stand-in for the vault, so the rules can be tried on a sample without saving anything. */
export function createPreviewVault(): Pick<MaskVault, "mask"> {
  const tokens = new Map<string, string>();
  const counters = new Map<string, number>();
  return {
    mask(kind, value) {
      const known = tokens.get(value);
      if (known) return known;
      const number = (counters.get(kind) ?? 0) + 1;
      counters.set(kind, number);
      const token = `<${kind}_${number}>`;
      tokens.set(value, token);
      return token;
    },
  };
}
