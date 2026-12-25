#!/bin/sh
# Installs the latest my-gpt-desktop release on macOS or Linux (x86_64).
# Set MYGPT_DRY_RUN=1 to print the download URL and stop.
set -eu

REPO="yildizib/my-gpt-desktop"
API="https://api.github.com/repos/$REPO/releases/latest"

say() { printf '%s\n' "$*"; }
fail() { printf 'error: %s\n' "$*" >&2; exit 1; }

command -v curl >/dev/null 2>&1 || fail "curl is required"

OS=$(uname -s)
ARCH=$(uname -m)

case "$OS-$ARCH" in
  Darwin-arm64) PATTERN='aarch64\.dmg' ;;
  Darwin-x86_64) PATTERN='x64\.dmg' ;;
  Linux-x86_64) PATTERN='amd64\.AppImage' ;;
  *) fail "no build for $OS $ARCH. See https://github.com/$REPO/releases/latest" ;;
esac

URL=$(curl -fsSL "$API" \
  | grep -o '"browser_download_url": *"[^"]*"' \
  | sed 's/.*"\(https[^"]*\)"/\1/' \
  | grep -E "$PATTERN\$" | head -n 1) || true
[ -n "$URL" ] || fail "could not find a matching file in the latest release"

say "Latest build: $URL"
[ "${MYGPT_DRY_RUN:-}" = "1" ] && exit 0

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT
FILE="$TMP/$(basename "$URL")"
say "Downloading..."
curl -fL --progress-bar -o "$FILE" "$URL"

if [ "$OS" = "Darwin" ]; then
  MNT="$TMP/mnt"
  mkdir -p "$MNT"
  hdiutil attach -nobrowse -quiet -mountpoint "$MNT" "$FILE"
  APP=$(find "$MNT" -maxdepth 1 -name '*.app' | head -n 1)
  [ -n "$APP" ] || { hdiutil detach -quiet "$MNT" || true; fail "no app found in the disk image"; }
  NAME=$(basename "$APP")
  rm -rf "/Applications/$NAME"
  cp -R "$APP" /Applications/
  hdiutil detach -quiet "$MNT" || true
  xattr -dr com.apple.quarantine "/Applications/$NAME" 2>/dev/null || true
  say "Installed /Applications/$NAME"
else
  DEST="$HOME/.local/bin"
  mkdir -p "$DEST"
  cp "$FILE" "$DEST/my-gpt-desktop"
  chmod +x "$DEST/my-gpt-desktop"
  say "Installed $DEST/my-gpt-desktop"
  case ":$PATH:" in *":$DEST:"*) ;; *) say "Add $DEST to your PATH to start it with: my-gpt-desktop" ;; esac
fi
