"""Takes the store screenshots; started by generate_screenshots.sh."""

import json
import os
import re
import subprocess
import sys
import time
from datetime import date, timedelta
from pathlib import Path

from gi.repository import Gio, GLib

# "Today" in screenshots/db_*.md; all dates are shifted so that it is today
BASE_DATE = date(2026, 9, 29)
# Flathub allows at most 1000x700 logical pixels, shadow included
WINDOW = (900, 600)
SCALE = 2.0
WAYLAND_DISPLAY = "shots-0"
# Day and month names follow the locale, not --language
LOCALES = {"de": "de_DE", "en": "en_US", "es": "es_ES",
           "fr": "fr_FR", "ja": "ja_JP", "sv": "sv_SE"}


def call(bus, name, path, method, args=None):
    interface, member = method.rsplit(".", 1)
    return bus.call_sync(
        name, path, interface, member, args, None, Gio.DBusCallFlags.NONE, 15000, None
    ).unpack()


def shell_eval(bus, code):
    ok, result = call(bus, "org.gnome.Shell", "/org/gnome/Shell",
                      "org.gnome.Shell.Eval", GLib.Variant("(s)", (code,)))
    if not ok:
        raise RuntimeError(f"Shell.Eval failed: {result}")
    return json.loads(result) if result else None


def wait_for(what, check, seconds=10):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        try:
            if check():
                return
        except (GLib.Error, RuntimeError):
            pass
        time.sleep(0.2)
    raise TimeoutError(f"Timed out waiting for {what}")


def set_scale(bus):
    target = ("org.gnome.Mutter.DisplayConfig", "/org/gnome/Mutter/DisplayConfig")
    serial, monitors, _, _ = call(bus, *target, "org.gnome.Mutter.DisplayConfig.GetCurrentState")
    connector, mode = monitors[0][0][0], monitors[0][1][0][0]
    call(bus, *target, "org.gnome.Mutter.DisplayConfig.ApplyMonitorsConfig",
         GLib.Variant("(uua(iiduba(ssa{sv}))a{sv})",
                      (serial, 1, [(0, 0, SCALE, 0, True, [(connector, mode, {})])], {})))


def shift_dates(text):
    offset = date.today() - BASE_DATE
    return re.sub(
        r"\d{4}-\d{2}-\d{2}",
        lambda m: str(date.fromisoformat(m[0]) + timedelta(days=offset.days)),
        text,
    )


def capture(bus, lang, work, out_dir):
    database = work / f"db_{lang}.md"
    database.write_text(shift_dates(Path(f"screenshots/db_{lang}.md").read_text()))
    app = subprocess.Popen(
        ["target/debug/reinschrift_todo", "--database", str(database), "--language", lang],
        env={**os.environ, "WAYLAND_DISPLAY": WAYLAND_DISPLAY, "GDK_BACKEND": "wayland",
             "GTK_A11Y": "none", "LC_ALL": f"{LOCALES[lang]}.UTF-8"},
    )
    try:
        wait_for("the window", lambda: shell_eval(bus, "global.get_window_actors().length"))
        shell_eval(bus, "Main.activateWindow(global.get_window_actors()[0].meta_window)")
        wait_for("the focus", lambda: shell_eval(bus, "global.display.focus_window !== null"))
        time.sleep(2)  # list loaded, opening animation finished
        target = out_dir / f"main_app_{lang}.png"
        ok, _ = call(bus, "org.gnome.Shell.Screenshot", "/org/gnome/Shell/Screenshot",
                     "org.gnome.Shell.Screenshot.ScreenshotWindow",
                     GLib.Variant("(bbbs)", (True, False, False, str(target))))
        if not ok:
            raise RuntimeError(f"No screenshot for {lang}")
        print(target)
    finally:
        app.terminate()
        app.wait(10)
    wait_for("the window to close", lambda: shell_eval(
        bus, "global.get_window_actors().length") == 0)


def main():
    work, out_dir, langs = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3:]
    settings = work / "config/reinschrift_todo/preferences.json"
    settings.parent.mkdir(parents=True)
    with open(work / "shell.log", "w") as log:
        shell = subprocess.Popen(
            ["gnome-shell", "--headless", "--wayland", "--no-x11", "--unsafe-mode",
             "--wayland-display", WAYLAND_DISPLAY, "--virtual-monitor", "2560x1800"],
            stdout=log, stderr=log,
        )
    try:
        bus = Gio.bus_get_sync(Gio.BusType.SESSION)
        wait_for("GNOME Shell", lambda: shell_eval(bus, "!Main.layoutManager._startingUp"))
        set_scale(bus)
        shell_eval(bus, "Main.overview.hide()")
        for lang in langs:
            settings.write_text(json.dumps({
                "sort_mode": "topic", "window_width": WINDOW[0], "window_height": WINDOW[1],
            }))
            capture(bus, lang, work, out_dir)
    except Exception:
        print((work / "shell.log").read_text()[-3000:], file=sys.stderr)
        raise
    finally:
        shell.terminate()
        shell.wait(10)


main()
