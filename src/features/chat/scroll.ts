const NEAR_BOTTOM_PX = 48;

/** True when the view shows the newest text (or is close enough that new text should keep it pinned). */
export function isNearBottom(offset: number, viewportSize: number, contentSize: number): boolean {
  return contentSize - (offset + viewportSize) <= NEAR_BOTTOM_PX;
}
