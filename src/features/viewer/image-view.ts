import Gio from "gi://Gio";
import GObject from "gi://GObject";
import Gtk from "gi://Gtk?version=4.0";
import type { MediaComponent, MediaState } from "./media-component.js";
import { MediaLoad } from "./media-component.js";

export class ReelImageView extends Gtk.Picture implements MediaComponent {
  private _load = new MediaLoad();

  static {
    GObject.registerClass({ GTypeName: "ReelImageView" }, this);
  }

  get state(): MediaState {
    return this._load.state;
  }

  load(file: Gio.File): Promise<void> {
    return this._load.run(async (cancellable) => {
      // TODO: decode `file` with Gly using `cancellable`.
    });
  }

  unload(): void {
    this._load.cancel();
    this.set_paintable(null);
  }
}
