/** Where a chat's vault is kept. The real one is the SQLite table; tests use memory. */
export interface VaultStorage {
  entries(chatId: string): Promise<[token: string, value: string][]>;
  save(chatId: string, token: string, value: string): Promise<void>;
}

import { isCensorToken, outgoingFor } from "./masked-text";

const TOKEN_PATTERN = /<([A-Z][A-Z0-9]*)_(\d+)>/g;

/**
 * The per-chat mapping between real values and placeholders such as `<EMAIL_1>`.
 * Within a chat the same value always gets the same placeholder (ADR 0002).
 */
export class MaskVault {
  private readonly tokenByValue = new Map<string, string>();
  private readonly valueByToken = new Map<string, string>();
  private readonly counters = new Map<string, number>();
  private pending: Promise<void> = Promise.resolve();

  private constructor(
    readonly chatId: string,
    private readonly storage: VaultStorage,
  ) {}

  static async open(chatId: string, storage: VaultStorage): Promise<MaskVault> {
    const vault = new MaskVault(chatId, storage);
    for (const [token, value] of await storage.entries(chatId)) vault.remember(token, value);
    return vault;
  }

  /**
   * The text that replaces a value of the given kind (for example "EMAIL" gives `<EMAIL_1>`); a
   * new one if unseen. A censored value (`CENSOR`) is replaced by `***` and is never restored.
   */
  mask(kind: string, value: string): string {
    const known = this.tokenByValue.get(value);
    if (known) return outgoingFor(known);
    const number = (this.counters.get(kind) ?? 0) + 1;
    const token = `<${kind}_${number}>`;
    this.remember(token, value);
    this.pending = this.pending.then(() => this.storage.save(this.chatId, token, value));
    return outgoingFor(token);
  }

  /** Replaces every value the vault knows in a text with its placeholder, longest value first. */
  maskAll(text: string): string {
    const values = [...this.tokenByValue.keys()].sort((a, b) => b.length - a.length);
    return values.reduce(
      (current, value) =>
        current.split(value).join(outgoingFor(this.tokenByValue.get(value) ?? value)),
      text,
    );
  }

  /** Restores the original text. A placeholder the vault does not know stays as it is. */
  unmask(text: string): string {
    return text.replace(TOKEN_PATTERN, (token) =>
      isCensorToken(token) ? token : (this.valueByToken.get(token) ?? token),
    );
  }

  /** Unmasks every string inside nested objects and arrays, for tool arguments. */
  unmaskDeep<T>(value: T): T {
    if (typeof value === "string") return this.unmask(value) as T;
    if (Array.isArray(value)) return value.map((item) => this.unmaskDeep(item)) as T;
    if (value !== null && typeof value === "object") {
      return Object.fromEntries(
        Object.entries(value).map(([key, inner]) => [key, this.unmaskDeep(inner)]),
      ) as T;
    }
    return value;
  }

  /** Every placeholder with its real value, in the order they were created. */
  entries(): [token: string, value: string][] {
    return [...this.valueByToken.entries()];
  }

  /** Resolves once every new placeholder has been saved. */
  flush(): Promise<void> {
    return this.pending;
  }

  private remember(token: string, value: string): void {
    this.tokenByValue.set(value, token);
    this.valueByToken.set(token, value);
    const parts = /^<([A-Z][A-Z0-9]*)_(\d+)>$/.exec(token);
    if (parts?.[1] && parts[2]) {
      this.counters.set(parts[1], Math.max(this.counters.get(parts[1]) ?? 0, Number(parts[2])));
    }
  }
}

/** One vault per chat; a chat never sees another chat's values. */
export class VaultRegistry {
  private readonly vaults = new Map<string, Promise<MaskVault>>();

  constructor(private readonly storage: VaultStorage) {}

  vaultFor(chatId: string): Promise<MaskVault> {
    let vault = this.vaults.get(chatId);
    if (!vault) {
      vault = MaskVault.open(chatId, this.storage);
      this.vaults.set(chatId, vault);
    }
    return vault;
  }

  /** Called when a chat is deleted; its stored entries go with the chat in the database. */
  forget(chatId: string): void {
    this.vaults.delete(chatId);
  }
}
