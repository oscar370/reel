import Gio from "gi://Gio";
import GObject from "gi://GObject";
import Gtk from "gi://Gtk?version=4.0";
import type Gdk from "gi://Gdk?version=4.0";
import Gly from "gi://Gly?version=2";
import GlyGtk4 from "gi://GlyGtk4?version=2";
import { isCancellation } from "../../lib/errors.js";
import type { MediaComponent, MediaState } from "./media-component.js";
import { MediaLoad } from "./media-component.js";

type ImageFrame = {
  texture: Gdk.Texture;
  delay: number;
};

type DecodedImage = ImageFrame & {
  image: Gly.Image;
};

export class ReelImageView extends Gtk.Picture implements MediaComponent {
  private _load = new MediaLoad();
  private _file: Gio.File | null = null;
  private _monitor: Gio.FileMonitor | null = null;
  private _monitorHandler: number | null = null;
  private _reloadCancellable: Gio.Cancellable | null = null;
  private _image: Gly.Image | null = null;
  private _currentFrame: ImageFrame | null = null;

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
    this._cancelReload();

    return this._load.run(async (cancellable) => {
      const decoded = await this._decode(file, cancellable);

      if (cancellable.is_cancelled()) return;

      this._applyDecoded(decoded);
      this._watch(file);
    });
  }

  unload(): void {
    this._load.cancel();
    this._cancelReload();
    this._unwatch();
    this._image = null;
    this._currentFrame = null;
    this.set_paintable(null);
  }

  private async _decode(
    file: Gio.File,
    cancellable: Gio.Cancellable,
  ): Promise<DecodedImage> {
    const loader = Gly.Loader.new(file);
    const image = await loader.load_async(cancellable);
    const frame = await image.next_frame_async(cancellable);

    return {
      image,
      texture: GlyGtk4.frame_get_texture(frame),
      delay: frame.get_delay(),
    };
  }

  private _applyDecoded({ image, texture, delay }: DecodedImage): void {
    this._image = delay > 0 ? image : null;
    this._currentFrame = { texture, delay };
    this.set_paintable(texture);
  }

  private _watch(file: Gio.File): void {
    if (
      this._file?.equal(file) &&
      this._monitor &&
      !this._monitor.is_cancelled()
    ) {
      return;
    }

    this._unwatch();

    let monitor: Gio.FileMonitor;
    try {
      monitor = file.monitor_file(Gio.FileMonitorFlags.NONE, null);
    } catch (error) {
      console.warn("Could not monitor the image:", error);
      return;
    }

    this._file = file;
    this._monitor = monitor;
    this._monitorHandler = monitor.connect(
      "changed",
      (_monitor, _child, _other, event) => {
        if (event === Gio.FileMonitorEvent.CHANGES_DONE_HINT) {
          void this._reload();
        }
      },
    );
  }

  private _unwatch(): void {
    const monitor = this._monitor;

    if (monitor) {
      if (this._monitorHandler !== null) {
        monitor.disconnect(this._monitorHandler);
      }
      monitor.cancel();
    }

    this._monitor = null;
    this._monitorHandler = null;
    this._file = null;
  }

  private async _reload(): Promise<void> {
    const file = this._file;
    if (!file) return;

    this._cancelReload();

    const cancellable = new Gio.Cancellable();
    this._reloadCancellable = cancellable;

    try {
      const decoded = await this._decode(file, cancellable);

      if (cancellable.is_cancelled()) return;

      this._applyDecoded(decoded);
    } catch (error) {
      if (cancellable.is_cancelled() || isCancellation(error)) return;

      console.warn("Could not reload the image:", error);
    } finally {
      if (this._reloadCancellable === cancellable) {
        this._reloadCancellable = null;
      }
    }
  }

  private _cancelReload(): void {
    this._reloadCancellable?.cancel();
    this._reloadCancellable = null;
  }
}
