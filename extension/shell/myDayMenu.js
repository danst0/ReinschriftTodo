import GLib from 'gi://GLib';
import Shell from 'gi://Shell';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import {ensureActorVisibleInScrollView} from 'resource:///org/gnome/shell/misc/animationUtils.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';

import * as Format from '../lib/format.js';
import {displayPath, isCancelled} from '../lib/paths.js';
import {TodoFile} from '../lib/todoFile.js';
import {AddItem, ButtonItem, CompletedToggle, HeaderItem, StateItem} from './menuItems.js';
import {ScrollSection} from './scrollSection.js';
import {DetailItem, TodoRow} from './todoRow.js';

const APP_ID = 'me.dumke.Reinschrift.desktop';

/** How long a freshly ticked row stays in place before the list re-sorts. */
const SETTLE_MS = 450;

/** Rows added at a time to the list of all tasks; hundreds at once stall the shell. */
const BATCH_SIZE = 40;

/** Sorts after any project, place or date. */
const SORT_LAST = '\uffff';

function isMyDay(item) {
    return item.myday !== null && Format.dateString(item.myday) === Format.todayString();
}

/** Identifies a task across reloads. */
function rowId(item) {
    return item.key.marker ?? `line:${item.key.lineIndex}`;
}

function sortKey(item, mode) {
    if (mode === 'topic')
        return (item.projects[0] ?? SORT_LAST).toLowerCase();
    if (mode === 'location')
        return (item.contexts[0] ?? SORT_LAST).toLowerCase();
    return item.due ? Format.formatDue(item.due) : SORT_LAST;
}

/** Fills the panel menu with today's or all open tasks and carries out its actions. */
export class MyDayMenu {
    constructor(menu, extension, onCountChanged) {
        this._menu = menu;
        this._extension = extension;
        this._onCountChanged = onCountChanged;

        this._rebuildId = 0;
        this._settleId = 0;
        this._appendId = 0;
        this._loading = false;
        this._reloadQueued = false;

        this._allTasks = false;
        this._rowLimit = BATCH_SIZE;
        this._scroll = null;
        this._header = null;
        this._addItem = null;
        this._draft = '';
        this._adding = false;
        this._showCompleted = false;
        this._expanded = null;
        this._focusExpanded = false;

        this._file = new TodoFile(extension.getSettings(), () => this._scheduleRebuild());

        // The buttons that open the app depend on whether it is installed.
        this._appSystem = Shell.AppSystem.get_default();
        this._installedChangedId = this._appSystem.connect(
            'installed-changed', () => this._scheduleRebuild());
        this._openStateChangedId = this._menu.connect(
            'open-state-changed', (_menu, open) => this._onOpenStateChanged(open));
        this._activeChangedId = this._menu.connect(
            'active-changed', (_menu, item) => this._onActiveChanged(item));

        // The shell refuses to open an empty menu, so fill it before loading.
        this._render();
        this._scheduleRebuild();
    }

    destroy() {
        if (this._rebuildId) {
            GLib.Source.remove(this._rebuildId);
            this._rebuildId = 0;
        }
        if (this._settleId) {
            GLib.Source.remove(this._settleId);
            this._settleId = 0;
        }
        if (this._appendId) {
            GLib.Source.remove(this._appendId);
            this._appendId = 0;
        }
        this._appSystem.disconnect(this._installedChangedId);
        this._menu.disconnect(this._openStateChangedId);
        this._menu.disconnect(this._activeChangedId);
        this._file.destroy();
        this._file = null;
        this._appSystem = null;
        this._scroll = null;
        this._header = null;
        this._addItem = null;
        this._menu = null;
        this._extension = null;
    }

    _onOpenStateChanged(open) {
        // Start with My Day, collapsed, again next time.
        const collapse = !open &&
            (this._allTasks || this._showCompleted || this._expanded !== null);
        if (collapse) {
            this._allTasks = false;
            this._rowLimit = BATCH_SIZE;
            this._showCompleted = false;
            this._expanded = null;
        }
        if (open || collapse)
            this._scheduleRebuild();
    }

    /** Keeps the keyboard focus visible; items also turn active on hover. */
    _onActiveChanged(item) {
        if (item && item.has_key_focus() && this._scroll && this._scroll.contains(item))
            ensureActorVisibleInScrollView(this._scroll, item);
    }

    /** Rebuilds from an idle handler, because rows ask for it while being activated. */
    _scheduleRebuild() {
        if (this._settleId)
            return;
        if (this._rebuildId)
            GLib.Source.remove(this._rebuildId);
        this._rebuildId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._rebuildId = 0;
            this._reload();
            return GLib.SOURCE_REMOVE;
        });
    }

    /** Lets a tick register visually before the row moves to "Completed". */
    _scheduleSettledRebuild() {
        if (this._settleId)
            GLib.Source.remove(this._settleId);
        this._settleId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, SETTLE_MS, () => {
            this._settleId = 0;
            this._scheduleRebuild();
            return GLib.SOURCE_REMOVE;
        });
    }

    async _reload() {
        if (this._loading) {
            this._reloadQueued = true;
            return;
        }
        this._loading = true;
        try {
            do {
                this._reloadQueued = false;
                await this._file.load();
                this._render();
            } while (this._reloadQueued);
        } catch (e) {
            if (!isCancelled(e))
                console.error('Reinschrift: loading failed', e);
        } finally {
            this._loading = false;
        }
    }

    _render() {
        const scrollPosition = this._scroll ? this._scroll.vadjustment.value : 0;
        const headerFocused = this._header !== null && this._header.hasFocus;
        const entryFocused = this._addItem !== null && this._addItem.hasFocus;
        if (this._appendId) {
            GLib.Source.remove(this._appendId);
            this._appendId = 0;
        }
        this._menu.removeAll();
        this._scroll = null;
        this._addItem = null;

        const {items} = this._file;
        if (items) {
            const planned = items.filter(isMyDay);
            this._onCountChanged(planned.filter(item => !item.done).length);
            this._addHeader(planned);
            this._addEntry(entryFocused);
            if (this._allTasks)
                this._renderAllTasks(items.filter(item => !item.done));
            else
                this._renderMyDay(planned);
            this._focusExpanded = false;
        } else {
            this._onCountChanged(0);
            this._addHeader([]);
            if (items === null)
                this._renderMissingFile();
        }
        if (headerFocused && this._menu.isOpen)
            this._header.focus();

        if (this._app) {
            this._menu.addMenuItem(new ButtonItem(_('Open Reinschrift'), 'rs-btn-primary', () => {
                this._menu.close();
                this._app.activate();
            }));
        }

        if (scrollPosition > 0 && this._scroll && this._menu.isOpen)
            this._restoreScrollPosition(scrollPosition);
    }

    _renderMissingFile() {
        const hint = this._app
            ? _('Create one in the Reinschrift app.')
            // Translators: {path} is where the to-do file was looked for.
            : _('Expected at {path}').replace('{path}', displayPath(this._file.path));
        this._menu.addMenuItem(new StateItem(
            'dialog-warning-symbolic', _('No to-do file found'), hint));
        this._menu.addMenuItem(new ButtonItem(_('Choose To-do File…'), 'rs-btn-secondary', () => {
            this._menu.close();
            this._extension.openPreferences();
        }));
    }

    _addHeader(planned) {
        const done = planned.filter(item => item.done).length;
        this._header = new HeaderItem(done, planned.length, {
            allTasks: this._allTasks,
            onSelect: allTasks => this._selectTab(allTasks),
        });
        this._menu.addMenuItem(this._header);
    }

    _addEntry(focus) {
        this._addItem = new AddItem(this._draft, {
            onSubmit: text => this._add(text),
            onChange: text => {
                this._draft = text;
            },
        });
        this._menu.addMenuItem(this._addItem);
        if (focus && this._menu.isOpen)
            this._addItem.focus();
    }

    _addScrollSection() {
        const section = new ScrollSection();
        this._menu.addMenuItem(section);
        section.mount(this._menu.box);
        this._scroll = section.scroll;
        return section;
    }

    _sort(items) {
        const mode = this._file.sortMode;
        items.sort((a, b) =>
            sortKey(a, mode).localeCompare(sortKey(b, mode)) ||
            a.key.lineIndex - b.key.lineIndex);
    }

    _renderAllTasks(open) {
        if (open.length === 0) {
            this._menu.addMenuItem(new StateItem('object-select-symbolic', _('No open tasks')));
            return;
        }
        this._sort(open);
        const section = this._addScrollSection();
        open.slice(0, this._rowLimit).forEach(item => this._addRow(section, item));

        const adjustment = section.scroll.vadjustment;
        adjustment.connect('notify::value', () => {
            const below = adjustment.upper - adjustment.value - adjustment.page_size;
            if (below < adjustment.page_size && this._rowLimit < open.length)
                this._scheduleAppend(section, open);
        });
    }

    /** Adds the next rows from an idle handler, outside of the scroll view's allocation. */
    _scheduleAppend(section, items) {
        if (this._appendId)
            return;
        this._appendId = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
            this._appendId = 0;
            const start = this._rowLimit;
            this._rowLimit += BATCH_SIZE;
            items.slice(start, this._rowLimit).forEach(item => this._addRow(section, item));
            return GLib.SOURCE_REMOVE;
        });
    }

    _renderMyDay(planned) {
        if (planned.length === 0) {
            this._menu.addMenuItem(new StateItem(
                'weather-clear-symbolic',
                _('Nothing planned for today'),
                _('Add a task above or pick some from all tasks.')));
            return;
        }

        this._sort(planned);
        const open = planned.filter(item => !item.done);
        const completed = planned.filter(item => item.done);
        const section = this._addScrollSection();

        if (open.length === 0)
            section.addMenuItem(new StateItem('object-select-symbolic', _('All done for today')));
        open.forEach(item => this._addRow(section, item));

        if (completed.length > 0) {
            section.addMenuItem(new CompletedToggle(completed.length, this._showCompleted, () => {
                this._showCompleted = !this._showCompleted;
                this._scheduleRebuild();
            }));
            if (this._showCompleted)
                completed.forEach(item => this._addRow(section, item));
        }
    }

    _addRow(section, item) {
        const expanded = rowId(item) === this._expanded;
        const planned = isMyDay(item);
        const onPlan = () => this._editTask(
            item, planned ? Format.removeMyday : Format.rewriteMyday);
        const row = new TodoRow(item, {
            expanded,
            planned,
            onToggle: () => this._toggle(item),
            onExpand: fromKeyboard => this._expand(item, fromKeyboard),
            onPlan: this._allTasks ? onPlan : null,
        });
        section.addMenuItem(row);
        if (!expanded)
            return;

        section.addMenuItem(new DetailItem(item, {
            planned,
            onPostpone: target => this._postpone(item, target),
            onPlan,
        }));
        if (this._focusExpanded && this._menu.isOpen)
            row.grab_key_focus();
    }

    _restoreScrollPosition(position) {
        const adjustment = this._scroll.vadjustment;
        // The range is only known once the new rows have been allocated.
        const id = adjustment.connect('changed', () => {
            adjustment.disconnect(id);
            adjustment.value = Math.min(position, adjustment.upper - adjustment.page_size);
        });
    }

    /** The installed Reinschrift app, or null. */
    get _app() {
        return this._appSystem.lookup_app(APP_ID);
    }

    /** Switches between today's plan and all open tasks. */
    _selectTab(allTasks) {
        if (allTasks === this._allTasks)
            return;
        this._allTasks = allTasks;
        this._rowLimit = BATCH_SIZE;
        this._expanded = null;
        if (this._scroll)
            this._scroll.vadjustment.value = 0;
        this._scheduleRebuild();
    }

    /** Opens or closes the details below a task; one at a time. */
    _expand(item, fromKeyboard) {
        const id = rowId(item);
        this._expanded = this._expanded === id ? null : id;
        this._focusExpanded = fromKeyboard;
        this._scheduleRebuild();
    }

    async _toggle(item) {
        if (await this._modifyFile(lines => Format.toggleInLines(lines, [item.key], !item.done)))
            this._scheduleSettledRebuild();
    }

    /** Moves a task to a later day, which also takes it off today's plan. */
    async _postpone(item, target) {
        const due = Format.dueForTarget(Format.resolveTarget(target, item.due), item.due);
        await this._editTask(item, line => Format.removeMyday(Format.rewriteDue(line, due)));
    }

    async _editTask(item, rewrite) {
        if (await this._modifyFile(lines => Format.updateInLines(lines, item.key, rewrite))) {
            this._expanded = null;
            this._scheduleRebuild();
        }
    }

    async _add(text) {
        const title = text.trim();
        if (title === '' || this._adding)
            return;
        this._adding = true;
        const myday = !this._allTasks;
        const saved = await this._modifyFile(lines => Format.addToLines(lines, title, myday));
        this._adding = false;
        if (!saved)
            return;
        this._draft = '';
        if (this._addItem)
            this._addItem.clear();
        this._scheduleRebuild();
    }

    /**
     * Applies `edit` to the lines currently in the file, which other apps
     * write to as well. `edit` returns false when there is nothing to save.
     * Returns whether the file was written.
     */
    async _modifyFile(edit) {
        let message = _('Could not read the to-do file');
        try {
            const content = await this._file.read();
            const lines = Format.splitLines(content);
            if (edit(lines) === false)
                return false;
            message = _('Could not save');
            await this._file.write(Format.joinLines(lines, content.endsWith('\n')));
            return true;
        } catch (e) {
            if (!isCancelled(e)) {
                Main.notifyError('Reinschrift', `${message}: ${e.message}`);
                this._scheduleRebuild();
            }
            return false;
        }
    }
}
