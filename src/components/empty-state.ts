import Adw from "gi://Adw?version=1";
import Gdk from "gi://Gdk?version=4.0";
import GObject from "gi://GObject?version=2.0";
import Gtk from "gi://Gtk?version=4.0";
import template from "./empty-state.blp";

export class ReelEmptyState extends Adw.Bin {
  declare private _status_page: Adw.StatusPage;

  static {
    GObject.registerClass(
      {
        GTypeName: "ReelEmptyState",
        Template: new TextEncoder().encode(template),
        InternalChildren: ["status_page"],
      },
      this,
    );
  }

  constructor(params?: Partial<Adw.Bin.ConstructorProps>) {
    super(params);

    // Some icon themes only ship the closed folder icon.
    const display = Gdk.Display.get_default();
    const theme = display ? Gtk.IconTheme.get_for_display(display) : null;

    if (theme && !theme.has_icon("folder-open-symbolic"))
      this._status_page.set_icon_name("folder-symbolic");
  }
}
