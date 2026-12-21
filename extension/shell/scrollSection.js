import St from 'gi://St';

import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

/**
 * Menu section living inside a scroll view. It is added to the menu the
 * regular way so its items are wired up (keyboard navigation, closing), then
 * mount() moves its box into the scroll view — the shell's max-height on the
 * menu only helps if some of the content can scroll.
 */
export class ScrollSection extends PopupMenu.PopupMenuSection {
    constructor() {
        super();
        this.scroll = new St.ScrollView({
            style_class: 'rs-scroll',
            hscrollbar_policy: St.PolicyType.NEVER,
            vscrollbar_policy: St.PolicyType.AUTOMATIC,
            // A real gutter, so row hover highlights stop short of the bar.
            overlay_scrollbars: false,
            x_expand: true,
            y_expand: true,
        });
        // Lets the menu's removeAll()/isEmpty() find the section through
        // its new parent.
        this.scroll._delegate = this;
    }

    mount(menuBox) {
        menuBox.replace_child(this.actor, this.scroll);
        this.scroll.set_child(this.actor);
    }

    destroy() {
        super.destroy();
        // Only after the box is gone: destroying the scroll view from the
        // box's own destroy handler trips a Clutter assertion and aborts
        // the shell.
        this.scroll.destroy();
    }
}
