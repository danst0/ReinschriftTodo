import GLib from 'gi://GLib';

import {gettext as _, ngettext} from 'resource:///org/gnome/shell/extensions/extension.js';

const DAY_MS = 86400000;

function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function toDateTime(d) {
    return GLib.DateTime.new_local(d.getFullYear(), d.getMonth() + 1,
        d.getDate(), d.getHours(), d.getMinutes(), 0);
}

function hasTime(due) {
    return due.getHours() !== 0 || due.getMinutes() !== 0;
}

function daysUntil(due) {
    return Math.round((startOfDay(due) - startOfDay(new Date())) / DAY_MS);
}

/** Whether an open task with this due date counts as due (today or earlier). */
export function isDue(due) {
    return daysUntil(due) <= 0;
}

/** Style class for the urgency of an open task, or null. */
export function urgencyClass(due) {
    const days = daysUntil(due);
    if (days < 0 || (hasTime(due) && due < new Date()))
        return 'rs-due-late';
    return days === 0 ? 'rs-due-today' : null;
}

/** Due date relative to today, e.g. "Tomorrow 12:00". */
export function dueLabel(due) {
    // The app stores "someday" as 9999-12-31.
    if (due.getFullYear() === 9999)
        return _('Someday');

    const days = daysUntil(due);
    if (days < -1) {
        return ngettext('{n} day overdue', '{n} days overdue', -days)
            .replace('{n}', String(-days));
    }

    let day;
    if (days === -1) {
        day = _('Yesterday');
    } else if (days === 0) {
        day = _('Today');
    } else if (days === 1) {
        day = _('Tomorrow');
    } else {
        // Translators: short due date within the next weeks, a GLib.DateTime
        // format (like strftime); e.g. "%-d. %b" for German.
        // xgettext:no-javascript-format
        const dateFormat = _('%b %-d');
        day = toDateTime(due).format(days < 7 ? '%A' : dateFormat).trim();
    }
    return hasTime(due) ? `${day} ${toDateTime(due).format('%H:%M')}` : day;
}
