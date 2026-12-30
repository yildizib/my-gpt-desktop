import { COMPACTION_RATIO } from "./context-budget";

export interface CompactionSettings {
  /** Compact by itself when the context passes the threshold. */
  auto: boolean;
  /** The share of the context (0.5 to 0.95) after which the older messages are summarized. */
  ratio: number;
}

export const DEFAULT_COMPACTION: CompactionSettings = { auto: true, ratio: COMPACTION_RATIO };
export const MIN_RATIO = 0.5;
export const MAX_RATIO = 0.95;

const KEY = "compaction";

/** The part of localStorage that is needed, so tests can use a plain object. */
export interface SettingsStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const clamp = (ratio: number) => Math.min(MAX_RATIO, Math.max(MIN_RATIO, ratio));

export function loadCompaction(storage: SettingsStorage): CompactionSettings {
  try {
    const saved = JSON.parse(storage.getItem(KEY) ?? "null") as Partial<CompactionSettings> | null;
    return {
      auto: typeof saved?.auto === "boolean" ? saved.auto : DEFAULT_COMPACTION.auto,
      ratio:
        typeof saved?.ratio === "number" && Number.isFinite(saved.ratio)
          ? clamp(saved.ratio)
          : DEFAULT_COMPACTION.ratio,
    };
  } catch {
    return DEFAULT_COMPACTION;
  }
}

export function saveCompaction(storage: SettingsStorage, settings: CompactionSettings): void {
  storage.setItem(KEY, JSON.stringify({ auto: settings.auto, ratio: clamp(settings.ratio) }));
}
