import Adw from "gi://Adw?version=1";
import GObject from "gi://GObject?version=2.0";
import template from "./empty-state.blp";

export class ReelEmptyState extends Adw.Bin {
  static {
    GObject.registerClass(
      {
        GTypeName: "ReelEmptyState",
        Template: new TextEncoder().encode(template),
      },
      this,
    );
  }
}
