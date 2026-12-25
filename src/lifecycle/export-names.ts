/** Characters that no file system accepts in a name, and the names Windows reserves. */
const FORBIDDEN = /[\\/:*?"<>|]/g;
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const MAX_LENGTH = 80;

/** A name that is valid on macOS, Linux and Windows; never empty. */
export function safeFileName(name: string): string {
  const printable = [...name].filter((char) => char.charCodeAt(0) >= 32).join("");
  let clean = printable.replace(FORBIDDEN, "_").replace(/\s+/g, " ").trim();
  clean = clean.replace(/^\.+/, "").replace(/[. ]+$/, "");
  if (clean.length > MAX_LENGTH) clean = clean.slice(0, MAX_LENGTH).trimEnd();
  if (clean === "") clean = "untitled";
  if (RESERVED.test(clean.split(".")[0] ?? "")) clean = `_${clean}`;
  return clean;
}

/**
 * Gives each requested name a valid and unique file name inside one folder: a second `a.md` becomes
 * `a (2).md`. Uniqueness ignores case, because macOS and Windows file systems do.
 */
export class UniqueNames {
  private readonly used = new Set<string>();

  take(name: string, extension = ""): string {
    const base = safeFileName(name);
    const full = (suffix: string) => `${base}${suffix}${extension}`;
    let candidate = full("");
    for (let number = 2; this.used.has(candidate.toLowerCase()); number += 1) {
      candidate = full(` (${number})`);
    }
    this.used.add(candidate.toLowerCase());
    return candidate;
  }
}
