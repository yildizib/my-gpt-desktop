import { type LocalModelMasking, withTimeout } from "./local-masker";

/** How many images one send checks; the others are reported as not checked. */
export const MAX_IMAGES_CHECKED = 5;

const DEFAULT_IMAGE_TIMEOUT_MS = 60_000;

const READ_TEXT_PROMPT =
  "Transcribe all the text you can see in this image. Reply with the text only, no comments. " +
  "If there is no text, reply with nothing.";

/**
 * The text in an image, read by the local vision model; `null` when there is no model, it cannot
 * see images, it fails, or it is too slow. Nothing leaves this computer.
 */
export async function readImageText(
  imageData: string,
  local: LocalModelMasking | null | undefined,
): Promise<string | null> {
  if (!local?.askAboutImage) return null;
  try {
    return await withTimeout(
      local.askAboutImage(READ_TEXT_PROMPT, imageData),
      local.timeoutMs ?? DEFAULT_IMAGE_TIMEOUT_MS,
      null,
    );
  } catch {
    return null;
  }
}
