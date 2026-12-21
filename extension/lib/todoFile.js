import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

import * as Format from './format.js';
import {isCancelled, readAppPrefs, readText, resolveDbPath} from './paths.js';

Gio._promisify(Gio.File.prototype, 'replace_contents_bytes_async', 'replace_contents_finish');

/**
 * The to-do file in use. Calls `onChanged` when it, or the choice of file,
 * changes. After destroy(), pending operations fail with a cancelled error.
 */
export class TodoFile {
    constructor(settings, onChanged) {
        this._settings = settings;
        this._onChanged = onChanged;
        this._cancellable = new Gio.Cancellable();
        this._monitor = null;
        this._settingsChangedId = this._settings.connect('changed::todo-file', onChanged);

        this.path = null;
        this.sortMode = 'topic';
        /** Parsed tasks; undefined before the first load, null when unreadable. */
        this.items = undefined;
    }

    destroy() {
        this._cancellable.cancel();
        this._settings.disconnect(this._settingsChangedId);
        this._settings = null;
        this._unwatch();
    }

    /** Find the file again and parse it. */
    async load() {
        const [prefs, candidates] = await readAppPrefs(this._cancellable);
        const path = await resolveDbPath(
            this._settings.get_string('todo-file'), candidates, this._cancellable);

        let items = null;
        try {
            items = Format.splitLines(await readText(path, this._cancellable))
                .map((line, index) => Format.parseLine(line, index))
                .filter(item => item !== null);
        } catch (e) {
            if (isCancelled(e))
                throw e;
        }
        this._cancellable.set_error_if_cancelled();

        this.sortMode = prefs.sort_mode ?? 'topic';
        this.items = items;
        if (path !== this.path) {
            this.path = path;
            this._watch();
        }
    }

    async read() {
        const content = await readText(this.path, this._cancellable);
        this._cancellable.set_error_if_cancelled();
        return content;
    }

    async write(content) {
        await Gio.File.new_for_path(this.path).replace_contents_bytes_async(
            new GLib.Bytes(new TextEncoder().encode(content)),
            null,
            false,
            Gio.FileCreateFlags.REPLACE_DESTINATION,
            this._cancellable);
        this._cancellable.set_error_if_cancelled();
    }

    _watch() {
        this._unwatch();
        this._monitor = Gio.File.new_for_path(this.path)
            .monitor_file(Gio.FileMonitorFlags.NONE, null);
        this._monitorChangedId = this._monitor.connect('changed', () => this._onChanged());
    }

    _unwatch() {
        if (this._monitor) {
            this._monitor.disconnect(this._monitorChangedId);
            this._monitor.cancel();
            this._monitor = null;
        }
    }
}
