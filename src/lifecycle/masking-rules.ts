import type { MaskVault } from "./mask-vault";

/** One rule of the built-in masker: what to look for and the placeholder kind it becomes. */
export interface MaskingRule {
  id: string;
  name: string;
  /** Capital letters and digits; the placeholder is `<KIND_1>`. */
  kind: string;
  /** A regular expression, matched without regard to case. */
  pattern: string;
  enabled: boolean;
}

export const DEFAULT_RULES: readonly MaskingRule[] = [
  {
    id: "email",
    name: "Email address",
    kind: "EMAIL",
    pattern: String.raw`[\w.+-]+@[\w-]+(?:\.[\w-]+)+`,
    enabled: true,
  },
  {
    id: "ip",
    name: "IPv4 address",
    kind: "IP",
    pattern: String.raw`\b\d{1,3}(?:\.\d{1,3}){3}\b`,
    enabled: true,
  },
  {
    id: "host",
    name: "Internal host name",
    kind: "HOST",
    pattern: String.raw`\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:internal|corp|local|example\.com)\b`,
    enabled: true,
  },
];

export const MAX_PATTERN_LENGTH = 500;
const KIND = /^[A-Z][A-Z0-9]{0,19}$/;
const PLACEHOLDER_SPLIT = /(<[A-Z][A-Z0-9]*_\d+>)/;
const EMPTY_MATCH_PROBES = ["", "a b 1 - _ . @ x1"];

function compile(pattern: string): RegExp {
  return new RegExp(pattern, "gi");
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
        index % 2 === 1 ? part : part.replace(expression, (value) => vault.mask(rule.kind, value)),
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
        for (const found of part.matchAll(expression)) {
          const start = offset + (found.index ?? 0);
          matches.push({ kind: rule.kind, text: found[0], start, end: start + found[0].length });
        }
      }
      offset += part.length;
    });
  }
  return matches.sort((a, b) => a.start - b.start);
}

const STORAGE_KEY = "maskingRules";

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

/** The saved rules; the defaults when nothing usable was saved. An empty saved list stays empty. */
export function loadRules(storage: RuleStorage | null = defaultStorage()): MaskingRule[] {
  try {
    const saved: unknown = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "null");
    if (!Array.isArray(saved)) return DEFAULT_RULES.map((rule) => ({ ...rule }));
    return saved.filter(isRuleShape);
  } catch {
    return DEFAULT_RULES.map((rule) => ({ ...rule }));
  }
}

export function saveRules(
  rules: readonly MaskingRule[],
  storage: RuleStorage | null = defaultStorage(),
) {
  storage?.setItem(STORAGE_KEY, JSON.stringify(rules));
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
