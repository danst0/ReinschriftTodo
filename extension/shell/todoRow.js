import Clutter from 'gi://Clutter';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import St from 'gi://St';

import {gettext as _} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {dueLabel, isDue, urgencyClass} from './due.js';
import {InertItem} from './menuItems.js';
import {WrapLayout} from './wrapLayout.js';

const CHIP_SPACING = 6;

/**
 * One task. The checkbox (and the margin left of the text) ticks it off, the
 * star right of the text (only with `onPlan`) puts it on or off My Day,
 * anywhere else opens its details. From the keyboard Space ticks and Enter
 * opens the details, which offer My Day as well.
 */
export const TodoRow = GObject.registerClass(
class TodoRow extends PopupMenu.PopupBaseMenuItem {
    constructor(item, {expanded, planned, onToggle, onExpand, onPlan = null}) {
        super({style_class: 'rs-row'});
        this._item = item;
        this._onToggle = onToggle;
        this._onExpand = onExpand;
        this._onPlan = onPlan;
        if (expanded)
            this.add_style_class_name('rs-row-expanded');

        this._check = new St.Icon({
            icon_name: 'object-select-symbolic',
            style_class: 'rs-check',
        });
        this._checkbox = new St.Bin({
            style_class: 'rs-checkbox',
            y_align: Clutter.ActorAlign.CENTER,
            child: this._check,
        });
        this.add_child(this._checkbox);

        this._title = new St.Label({style_class: 'rs-title'});
        this._title.clutter_text.ellipsize = Pango.EllipsizeMode.END;
        // Keeps the label at its natural width, so the highlight ends with the text.
        this._titleBox = new St.Bin({
            style_class: 'rs-title-box',
            x_align: Clutter.ActorAlign.START,
            child: this._title,
        });

        this._textBox = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            y_align: Clutter.ActorAlign.CENTER,
            style_class: 'rs-text',
        });
        this._textBox.add_child(this._titleBox);
        this._addTokens();
        this.add_child(this._textBox);

        if (onPlan) {
            this.add_child(new St.Icon({
                icon_name: planned ? 'starred-symbolic' : 'non-starred-symbolic',
                style_class: planned ? 'rs-star rs-star-planned' : 'rs-star',
                y_align: Clutter.ActorAlign.CENTER,
            }));
        }

        this._setDone(item.done);
    }

    _addTokens() {
        const {projects, contexts, due, recurrence, done} = this._item;
        const line = new St.BoxLayout({style_class: 'rs-meta'});
        const addToken = (text, styleClass) =>
            line.add_child(new St.Label({text, style_class: `rs-tok ${styleClass}`}));

        projects.forEach(project => addToken(`+${project}`, 'rs-tok-project'));
        contexts.forEach(context => addToken(`@${context}`, 'rs-tok-context'));
        if (due) {
            const urgency = done ? null : urgencyClass(due);
            addToken(dueLabel(due), urgency ? `rs-due ${urgency}` : 'rs-due');
        }
        if (recurrence) {
            line.add_child(new St.Icon({
                icon_name: 'media-playlist-repeat-symbolic',
                style_class: 'rs-tok-rec-icon',
            }));
            addToken(recurrence, 'rs-tok-rec');
        }

        if (line.get_n_children() > 0)
            this._textBox.add_child(line);
    }

    _setDone(done) {
        const {title, due} = this._item;
        const markup = GLib.markup_escape_text(title, -1);
        this._title.clutter_text.set_markup(done ? `<s>${markup}</s>` : markup);
        this._check.visible = done;

        if (done) {
            this.add_style_class_name('rs-row-done');
            this._checkbox.add_style_class_name('rs-checkbox-done');
        } else {
            this.remove_style_class_name('rs-row-done');
            this._checkbox.remove_style_class_name('rs-checkbox-done');
        }
        if (!done && due && isDue(due))
            this._titleBox.add_style_class_name('rs-marked');
        else
            this._titleBox.remove_style_class_name('rs-marked');
    }

    // Not chaining up keeps the menu open.
    activate(event) {
        const fromKeyboard = event.type() === Clutter.EventType.KEY_PRESS;
        const ticked = fromKeyboard
            ? event.get_key_symbol() === Clutter.KEY_space
            : this._isLeftOfText(event);
        if (ticked) {
            this._setDone(!this._item.done);
            this._onToggle();
        } else if (this._onPlan && !fromKeyboard && this._isRightOfText(event)) {
            this._onPlan();
        } else {
            this._onExpand(fromKeyboard);
        }
    }

    _isLeftOfText(event) {
        const [x] = event.get_coords();
        const [textLeft] = this._textBox.get_transformed_position();
        return x < textLeft;
    }

    _isRightOfText(event) {
        const [x] = event.get_coords();
        const [textLeft] = this._textBox.get_transformed_position();
        const [textWidth] = this._textBox.get_transformed_size();
        return x >= textLeft + textWidth;
    }
});

/** Note and actions of the task opened below its row. */
export const DetailItem = GObject.registerClass(
class DetailItem extends InertItem {
    constructor(item, {planned, onPostpone, onPlan}) {
        super('rs-detail');

        const box = new St.BoxLayout({
            orientation: Clutter.Orientation.VERTICAL,
            x_expand: true,
            style_class: 'rs-detail-box',
        });
        if (item.note)
            box.add_child(this._createNote(item.note));

        this._actions = new St.Widget({
            layout_manager: new WrapLayout(CHIP_SPACING),
            x_expand: true,
        });
        if (!planned)
            this._addAction(_('Add to My Day'), onPlan);
        if (!item.done) {
            this._addAction(_('Tomorrow'), () => onPostpone('tomorrow'));
            this._addAction(_('Weekend'), () => onPostpone('weekend'));
            this._addAction(_('Next Week'), () => onPostpone('nextweek'));
            this._addAction(_('Someday'), () => onPostpone('someday'));
        }
        if (planned)
            this._addAction(_('Remove from My Day'), onPlan, 'rs-chip rs-chip-quiet');
        box.add_child(this._actions);

        this.add_child(box);
    }

    _createNote(text) {
        const label = new St.Label({
            text,
            style_class: 'rs-detail-note',
            x_expand: true,
        });
        label.clutter_text.line_wrap = true;
        label.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;

        const row = new St.BoxLayout({style_class: 'rs-detail-note-row'});
        row.add_child(new St.Widget({style_class: 'rs-note-rule'}));
        row.add_child(label);
        return row;
    }

    _addAction(label, onClicked, styleClass = 'rs-chip') {
        const button = new St.Button({label, style_class: styleClass, can_focus: true});
        button.connect('clicked', onClicked);
        this._actions.add_child(button);
    }
});
