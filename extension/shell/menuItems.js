import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

/**
 * Menu item that only holds other widgets. It stays reactive, because the
 * shell dims the text of non-reactive items.
 */
export const InertItem = GObject.registerClass(
class InertItem extends PopupMenu.PopupBaseMenuItem {
    constructor(styleClass) {
        super({
            style_class: styleClass,
            activate: false,
            hover: false,
            can_focus: false,
        });
        this.track_hover = false;
    }
});

/** Today's date, the tabs that switch the list and the progress of "My Day". */
export const HeaderItem = GObject.registerClass(
class HeaderItem extends InertItem {
    constructor(done, total, {allTasks, onSelect}) {
        super('rs-header');
        this._tabs = [];

        const column = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
        });
        column.add_child(this._createDate());
        column.add_child(this._createTabs(done, total, allTasks, onSelect));
        if (total > 0)
            column.add_child(this._createProgressBar(done / total));
        this.add_child(column);
    }

    _createDate() {
        const now = GLib.DateTime.new_now_local();
        const row = new St.BoxLayout({style_class: 'rs-header-date'});
        row.add_child(new St.Label({
            text: now.format('%A'),
            style_class: 'rs-date-day',
            y_align: Clutter.ActorAlign.END,
        }));
        // Translators: the date next to the weekday in the menu header, a
        // GLib.DateTime format (like strftime); e.g. "%-d. %B" for German.
        // xgettext:no-javascript-format
        const dateFormat = _('%B %-d');
        row.add_child(new St.Label({
            text: now.format(dateFormat),
            style_class: 'rs-date-rest',
            y_align: Clutter.ActorAlign.END,
        }));
        return row;
    }

    get hasFocus() {
        return this._tabs.some(tab => tab.has_key_focus());
    }

    focus() {
        this._activeTab.grab_key_focus();
    }

    _createTab(text, active, onClicked) {
        const content = new St.BoxLayout({orientation: Clutter.Orientation.VERTICAL});
        content.add_child(new St.Label({text, style_class: 'rs-tab-label'}));
        content.add_child(new St.Widget({style_class: 'rs-tab-underline', x_expand: true}));

        const tab = new St.Button({
            style_class: active ? 'rs-tab rs-tab-active' : 'rs-tab',
            can_focus: true,
            accessible_name: text,
            child: content,
        });
        tab.connect('clicked', onClicked);
        this._tabs.push(tab);
        if (active)
            this._activeTab = tab;
        return tab;
    }

    _createTabs(done, total, allTasks, onSelect) {
        const row = new St.BoxLayout({style_class: 'rs-header-tabs', x_expand: true});
        row.add_child(this._createTab(_('My Day'), !allTasks, () => onSelect(false)));
        // Translators: tab next to "My Day" that lists every open task; keep it short.
        row.add_child(this._createTab(_('All Tasks'), allTasks, () => onSelect(true)));
        row.add_child(new St.Widget({x_expand: true}));
        if (total > 0) {
            // Translators: progress in the menu header, e.g. "4 of 13 done".
            const progress = _('{done} of {total} done')
                .replace('{done}', String(done))
                .replace('{total}', String(total));
            row.add_child(new St.Label({
                text: progress,
                style_class: 'rs-progress-text',
                y_align: Clutter.ActorAlign.CENTER,
            }));
        }
        return row;
    }

    _createProgressBar(fraction) {
        const track = new St.BoxLayout({style_class: 'rs-progress', x_expand: true});
        const fill = new St.Widget({style_class: 'rs-progress-fill', y_expand: true});
        track.add_child(fill);
        track.connect('notify::width', () => {
            fill.width = Math.round(track.width * fraction);
        });
        return track;
    }
});

/** Entry for a new task. */
export const AddItem = GObject.registerClass(
class AddItem extends InertItem {
    constructor(draft, {onSubmit, onChange}) {
        super('rs-add');

        this._entry = new St.Entry({
            style_class: 'rs-add-entry',
            hint_text: _('Add a task'),
            text: draft,
            can_focus: true,
            x_expand: true,
        });
        this._entry.clutter_text.connect('activate', () => onSubmit(this._entry.text));
        this._entry.clutter_text.connect('text-changed', () => onChange(this._entry.text));

        const submit = new St.Button({
            style_class: 'rs-add-submit',
            can_focus: true,
            child: new St.Icon({
                icon_name: 'list-add-symbolic',
                style_class: 'rs-add-submit-icon',
            }),
        });
        submit.connect('clicked', () => onSubmit(this._entry.text));

        const row = new St.BoxLayout({style_class: 'rs-add-row', x_expand: true});
        row.add_child(this._entry);
        row.add_child(submit);

        const box = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            style_class: 'rs-add-box',
        });
        box.add_child(row);
        box.add_child(new St.Widget({style_class: 'rs-add-underline'}));
        this.add_child(box);
    }

    get hasFocus() {
        return this._entry.clutter_text.has_key_focus();
    }

    focus() {
        this._entry.grab_key_focus();
    }

    clear() {
        this._entry.text = '';
    }

    // Only the text line itself takes focus on click; presses on the padding
    // around it end up here.
    vfunc_button_press_event() {
        this.focus();
        return Clutter.EVENT_STOP;
    }

    vfunc_touch_event(event) {
        if (event.type() === Clutter.EventType.TOUCH_BEGIN)
            this.focus();
        return Clutter.EVENT_STOP;
    }
});

/** Expander for the completed tasks. */
export const CompletedToggle = GObject.registerClass(
class CompletedToggle extends PopupMenu.PopupBaseMenuItem {
    constructor(count, expanded, onToggle) {
        super({style_class: 'rs-completed-toggle'});
        this._onToggle = onToggle;

        this.add_child(new St.Icon({
            icon_name: expanded ? 'pan-down-symbolic' : 'pan-end-symbolic',
            style_class: 'rs-expander',
        }));
        this.add_child(new St.Label({
            text: _('Completed'),
            style_class: 'rs-completed-label',
            y_align: Clutter.ActorAlign.CENTER,
        }));
        this.add_child(new St.Label({
            text: String(count),
            style_class: 'rs-count',
            y_align: Clutter.ActorAlign.CENTER,
        }));
    }

    // Not chaining up keeps the menu open.
    activate() {
        this._onToggle();
    }
});

/** Centered icon and message for empty and error states. */
export const StateItem = GObject.registerClass(
class StateItem extends InertItem {
    constructor(iconName, title, hint = null) {
        super('rs-state');

        const box = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
            style_class: 'rs-state-box',
        });
        box.add_child(new St.Bin({
            style_class: 'rs-state-badge',
            x_align: Clutter.ActorAlign.CENTER,
            child: new St.Icon({icon_name: iconName, style_class: 'rs-state-icon'}),
        }));
        box.add_child(new St.Label({
            text: title,
            style_class: 'rs-state-title',
            x_align: Clutter.ActorAlign.CENTER,
        }));
        if (hint) {
            const label = new St.Label({
                text: hint,
                style_class: 'rs-state-hint',
                x_align: Clutter.ActorAlign.CENTER,
            });
            label.clutter_text.line_wrap = true;
            label.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
            label.clutter_text.line_alignment = Pango.Alignment.CENTER;
            box.add_child(label);
        }
        this.add_child(box);
    }
});

/** Full-width button. */
export const ButtonItem = GObject.registerClass(
class ButtonItem extends PopupMenu.PopupBaseMenuItem {
    constructor(text, styleClass, onActivate) {
        super({style_class: `rs-open-row ${styleClass}`});
        this.add_child(new St.Label({
            text,
            x_expand: true,
            x_align: Clutter.ActorAlign.CENTER,
        }));
        this.connect('activate', onActivate);
    }
});
