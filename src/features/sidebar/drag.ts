import { type DragEvent, useState } from "react";
import type { Destination, Dragged } from "./moves";

const ITEM_TYPE = "application/x-my-gpt-item";

/** Makes a row the source of a drag. */
export function dragSource(item: Dragged) {
  return {
    draggable: true,
    onDragStart(event: DragEvent) {
      event.stopPropagation();
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(ITEM_TYPE, JSON.stringify(item));
    },
  };
}

function readItem(event: DragEvent): Dragged | null {
  try {
    const value = JSON.parse(event.dataTransfer.getData(ITEM_TYPE));
    const kind = value?.kind;
    return (kind === "chat" || kind === "folder") && typeof value.id === "string"
      ? { kind, id: value.id }
      : null;
  } catch {
    return null;
  }
}

/** Makes a row a place where a dragged chat or folder can be dropped. */
export function useDropTarget(
  destination: Destination,
  onMove: (item: Dragged, destination: Destination) => void,
) {
  const [over, setOver] = useState(false);
  return {
    over,
    handlers: {
      onDragOver(event: DragEvent) {
        if (!event.dataTransfer.types.includes(ITEM_TYPE)) return;
        event.preventDefault();
        event.stopPropagation();
        event.dataTransfer.dropEffect = "move";
        setOver(true);
      },
      onDragLeave() {
        setOver(false);
      },
      onDrop(event: DragEvent) {
        setOver(false);
        const item = readItem(event);
        if (!item) return;
        event.preventDefault();
        event.stopPropagation();
        onMove(item, destination);
      },
    },
  };
}
