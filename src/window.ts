import Adw from "gi://Adw?version=1";
import GObject from "gi://GObject?version=2.0";
import Gtk from "gi://Gtk?version=4.0";
import template from "./window.blp";

export class ReelWindow extends Adw.ApplicationWindow {
  static {
    GObject.registerClass(
      {
        GTypeName: "ReelWindow",
        Template: new TextEncoder().encode(template),
        InternalChildren: ["label"],
      },
      this,
    );
  }

  declare private _label: Gtk.Label;

  constructor(params?: Partial<Adw.ApplicationWindow.ConstructorProps>) {
    super(params);
  }
}
