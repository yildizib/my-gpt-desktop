import type { TransformHook } from "./hook-pipeline";
import type { MaskVault } from "./mask-vault";
import { applyRules, DEFAULT_RULES, type MaskingRule } from "./masking-rules";

/**
 * The masker that ships with the app: it swaps the values its rules find for the vault's
 * placeholders. The rules default to emails, IPv4 addresses and internal host names and can be
 * changed in Settings.
 */
export function createBasicMasker(
  vault: Pick<MaskVault, "mask">,
  stage = "input:transform",
  rules: readonly MaskingRule[] = DEFAULT_RULES,
): TransformHook<string> {
  return {
    kind: "transform",
    id: "basic-masker",
    stage,
    priority: 1,
    critical: true,
    run: (text) => applyRules(text, rules, vault),
  };
}
