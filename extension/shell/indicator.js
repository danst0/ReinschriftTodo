import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GObject from 'gi://GObject';
import St from 'gi://St';

import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';

import {MyDayMenu} from './myDayMenu.js';

/** Panel button with the number of open tasks; its menu is filled by MyDayMenu. */
export const Indicator = GObject.registerClass(
class Indicator extends PanelMenu.Button {
    constructor(extension) {
        super(0.5, 'Reinschrift');

        const box = new St.BoxLayout({style_class: 'panel-status-menu-box rs-indicator'});
        box.add_child(new St.Icon({
            gicon: Gio.icon_new_for_string(`${extension.path}/icons/reinschrift-symbolic.svg`),
            style_class: 'system-status-icon',
        }));
        this._badge = new St.Label({
            style_class: 'rs-badge',
            visible: false,
            // Without this the label fills the panel height and renders as a disc.
            y_align: Clutter.ActorAlign.CENTER,
        });
        box.add_child(this._badge);
        this.add_child(box);

        this.menu.actor.add_style_class_name('rs-menu');
        this._stSettings = St.Settings.get();
        this._colorSchemeChangedId = this._stSettings.connect(
            'notify::color-scheme', () => this._applyTheme());
        this._applyTheme();

        this._myDay = new MyDayMenu(this.menu, extension, count => this._setBadge(count));
    }

    destroy() {
        this._myDay.destroy();
        this._myDay = null;
        this._stSettings.disconnect(this._colorSchemeChangedId);
        this._stSettings = null;
        super.destroy();
    }

    _setBadge(count) {
        this._badge.visible = count > 0;
        this._badge.text = String(count);
    }

    _applyTheme() {
        // The shell is dark unless the system explicitly prefers light.
        const light = this._stSettings.color_scheme === St.SystemColorScheme.PREFER_LIGHT;
        for (const actor of [this, this.menu.actor]) {
            actor.remove_style_class_name(light ? 'rs-dark' : 'rs-light');
            actor.add_style_class_name(light ? 'rs-light' : 'rs-dark');
        }
    }
});
