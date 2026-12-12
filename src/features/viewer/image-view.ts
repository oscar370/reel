import Gio from "gi://Gio";
import GObject from "gi://GObject";
import Gtk from "gi://Gtk?version=4.0";
import Gly from "gi://Gly?version=2";
import GlyGtk4 from "gi://GlyGtk4?version=2";
import type { MediaComponent, MediaState } from "./media-component.js";
import { MediaLoad } from "./media-component.js";

export class ReelImageView extends Gtk.Picture implements MediaComponent {
  private _load = new MediaLoad();

  static {
    GObject.registerClass({ GTypeName: "ReelImageView" }, this);
  }

  constructor(params?: Partial<Gtk.Picture.ConstructorProps>) {
    super(params);
    this.add_css_class("view");
  }

  get state(): MediaState {
    return this._load.state;
  }

  load(file: Gio.File): Promise<void> {
    return this._load.run(async (cancellable) => {
      const loader = Gly.Loader.new(file);
      const image = await loader.load_async(cancellable);
      const frame = await image.next_frame_async(cancellable);

      if (cancellable.is_cancelled()) return;

      this.set_paintable(GlyGtk4.frame_get_texture(frame));
    });
  }

  unload(): void {
    this._load.cancel();
    this.set_paintable(null);
  }
}
