#!/bin/sh
# Installs (or updates) the standalone ABAP ADT MCP executable on macOS:
# download from the latest release, verify SHA256SUMS, create the shortcuts, open the console.
# ABAP_ADT_MCP_BASE_URL replaces the release address (tests, mirrors).
set -eu

# Everything is inside main so that a truncated download runs nothing.
main() {
  base="${ABAP_ADT_MCP_BASE_URL:-https://github.com/williansaez/abap-adt-mcp/releases/latest/download}"

  [ "$(uname -s)" = Darwin ] || fail "this script is for macOS; on Windows use install.ps1"
  # uname reports x86_64 under Rosetta, so ask the hardware.
  if [ "$(sysctl -n hw.optional.arm64 2>/dev/null || true)" = 1 ]; then arch=arm64; else arch=x64; fi
  asset="abap-adt-mcp-mac-$arch.zip"

  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT

  echo "Downloading $asset"
  curl -fsSL -o "$tmp/$asset" "$base/$asset" || fail "download failed: $base/$asset"
  curl -fsSL -o "$tmp/SHA256SUMS" "$base/SHA256SUMS" || fail "download failed: $base/SHA256SUMS"

  want="$(awk -v f="$asset" '{ n = $2; sub(/^\*/, "", n); if (n == f) print $1 }' "$tmp/SHA256SUMS")"
  [ -n "$want" ] || fail "SHA256SUMS has no entry for $asset"
  got="$(shasum -a 256 "$tmp/$asset" | awk '{ print $1 }')"
  [ "$got" = "$want" ] || fail "checksum mismatch for $asset; nothing was installed"

  ditto -x -k "$tmp/$asset" "$tmp/out"
  # The zip holds the application; the server inside it sets up this user's copy and the shortcuts.
  server="$tmp/out/ABAP ADT MCP.app/Contents/Resources/abap-adt-mcp"
  [ -x "$server" ] || fail "the download does not contain the application"
  "$server" install

  exe="$HOME/.abap-adt-mcp/bin/abap-adt-mcp"
  echo "Installed $exe"
  # The application has its own window and a menu bar item. If it cannot be opened, the plain console
  # runs detached, so closing the terminal leaves it running.
  open "$HOME/Applications/ABAP ADT MCP.app" 2>/dev/null || nohup "$exe" ui --exit-when-closed >/dev/null 2>&1 &
  echo 'Opening the console. Next time, open "ABAP ADT MCP" from Spotlight or the Desktop.'
}

fail() {
  echo "install.sh: $1" >&2
  exit 1
}

main "$@"
