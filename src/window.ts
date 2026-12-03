import Adw from "gi://Adw?version=1";
import Gio from "gi://Gio";
import GObject from "gi://GObject?version=2.0";
import "./features/viewer/media-viewer.js";
import { ReelMediaViewer } from "./features/viewer/media-viewer.js";
import template from "./window.blp";

export class ReelWindow extends Adw.ApplicationWindow {
  static {
    GObject.registerClass(
      {
        GTypeName: "ReelWindow",
        Template: new TextEncoder().encode(template),
        InternalChildren: ["viewer"],
      },
      this,
    );
  }

  constructor(params?: Partial<Adw.ApplicationWindow.ConstructorProps>) {
    super(params);
  }

  declare private _viewer: ReelMediaViewer;

  handleOpenFile(file: Gio.File) {
    console.log(file.get_path());
  }
}
