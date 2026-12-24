import type { TransformHook } from "./hook-pipeline";
import type { MaskVault } from "./mask-vault";

/** Emails, IPv4 addresses and internal-looking host names, as in the agreed prototype. */
const SENSITIVE =
  /([\w.+-]+@[\w-]+(?:\.[\w-]+)+)|(\b\d{1,3}(?:\.\d{1,3}){3}\b)|(\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:internal|corp|local|example\.com)\b)/gi;

/**
 * The masker that ships with the app until the `pii-masker` plugin (E05) takes over: it swaps
 * sensitive values for the vault's placeholders on `input:transform`.
 */
export function createBasicMasker(
  vault: Pick<MaskVault, "mask">,
  stage = "input:transform",
): TransformHook<string> {
  return {
    kind: "transform",
    id: "basic-masker",
    stage,
    priority: 1,
    critical: true,
    run: (text) =>
      text.replace(SENSITIVE, (value, email?: string, ip?: string) =>
        vault.mask(email ? "EMAIL" : ip ? "IP" : "HOST", value),
      ),
  };
}
