import type { GateDecision, GateHook } from "./hook-pipeline";

export interface Attachment {
  name: string;
  mimeType: string;
}

/** What to do with an image while masking is on: warn and let it through, or refuse the message. */
export type ImagePolicy = "warn" | "block";

export interface AttachmentCheck {
  attachments: Attachment[];
  maskingEnabled: boolean;
}

export type AttachmentVerdict =
  { kind: "ok" } | { kind: "warn"; message: string } | { kind: "block"; message: string };

const IMAGE_NOTE =
  "Text inside an image cannot be masked, so sensitive values in it would reach the model.";

const isImage = (attachment: Attachment) => attachment.mimeType.startsWith("image/");

/** The verdict for a message with attachments: only images matter, and only while masking is on. */
export function checkAttachments(check: AttachmentCheck, policy: ImagePolicy): AttachmentVerdict {
  if (!check.maskingEnabled) return { kind: "ok" };
  const images = check.attachments.filter(isImage);
  if (images.length === 0) return { kind: "ok" };
  const names = images.map((image) => image.name).join(", ");
  const message = `${images.length === 1 ? "An image is" : "Images are"} attached (${names}). ${IMAGE_NOTE}`;
  return policy === "block" ? { kind: "block", message } : { kind: "warn", message };
}

/** The gate for the `attachment:transform` stage: it denies only under the `block` policy. */
export function createAttachmentGate(policy: ImagePolicy): GateHook<AttachmentCheck> {
  return {
    kind: "gate",
    id: "attachment-gate",
    stage: "attachment:transform",
    check: (check): GateDecision => {
      const verdict = checkAttachments(check, policy);
      return verdict.kind === "block" ? { allow: false, reason: verdict.message } : { allow: true };
    },
  };
}
