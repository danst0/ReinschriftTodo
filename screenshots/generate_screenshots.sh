#!/bin/bash
# Renders screenshots/main_app_<lang>.png for the store page and the READMEs.
#
# The app runs in a headless GNOME Shell with its own D-Bus session, runtime
# directory and settings, so neither the desktop nor a running Reinschrift is
# touched (the system bus is replaced too: the shell would otherwise attach to
# the real login session). The shell's own window screenshot includes shadow and corners.
#
# Usage: screenshots/generate_screenshots.sh [lang …]      (default: all)
#        OUT_DIR=/tmp/shots screenshots/generate_screenshots.sh en
set -euo pipefail

cd "$(dirname "$0")/.."
LANGS=("$@")
[ ${#LANGS[@]} -gt 0 ] || LANGS=(de en es fr sv ja)
OUT_DIR="$(realpath "${OUT_DIR:-screenshots}")"

cargo build --locked -p reinschrift-gui

# Short path: Wayland socket paths are limited to 108 bytes
WORK="$(mktemp -d /tmp/rs-XXXXXX)"
trap 'rm -rf "$WORK"' EXIT
mkdir -p "$WORK"/{config,data,cache}
mkdir -m 700 "$WORK/run"
# The welcome dialog of a fresh GNOME Shell would keep the focus
mkdir -p "$WORK/config/glib-2.0/settings"
cat > "$WORK/config/glib-2.0/settings/keyfile" <<'KEYFILE'
[org/gnome/shell]
welcome-dialog-last-shown-version='999'
KEYFILE

env -u DISPLAY -u WAYLAND_DISPLAY \
    XDG_RUNTIME_DIR="$WORK/run" XDG_CONFIG_HOME="$WORK/config" \
    XDG_DATA_HOME="$WORK/data" XDG_CACHE_HOME="$WORK/cache" \
    GSETTINGS_BACKEND=keyfile \
    timeout 120 dbus-run-session -- \
    bash -c 'DBUS_SYSTEM_BUS_ADDRESS="$DBUS_SESSION_BUS_ADDRESS" exec "$@"' _ \
    python3 screenshots/capture.py "$WORK" "$OUT_DIR" "${LANGS[@]}"
