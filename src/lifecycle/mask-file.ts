import type { MaskVault } from "./mask-vault";
import { applyRules, type MaskingRule } from "./masking-rules";
import type { ScanFinding } from "./sensitive-scan";

/**
 * The text of a file with every private value replaced by a placeholder of the chat's vault: what
 * the scan found, then what the rules find, then every value the vault already knows. The same
 * value gets the same placeholder here as in the message.
 */
export function maskFileText(
  text: string,
  findings: readonly ScanFinding[],
  rules: readonly MaskingRule[],
  vault: Pick<MaskVault, "mask" | "maskAll">,
): string {
  for (const finding of findings) vault.mask(finding.kind, finding.text);
  return vault.maskAll(applyRules(text, rules, vault));
}
