import { gettext as _ } from "gettext";
import Adw from "gi://Adw?version=1";
import Gdk from "gi://Gdk?version=4.0";
import Gio from "gi://Gio";
import GObject from "gi://GObject";
import Gtk from "gi://Gtk?version=4.0";
import { FolderNavigator } from "./features/navigator/navigator.js";
import "./features/viewer/media-viewer.js";
import type { ReelMediaViewer } from "./features/viewer/media-viewer.js";
import { notifyError } from "./lib/errors.js";
import { getSupportedImageMimeTypes } from "./lib/glycin.js";
import template from "./window.blp";

export class ReelWindow extends Adw.ApplicationWindow {
  declare private _header_open_button: Gtk.Button;
  declare private _toast_overlay: Adw.ToastOverlay;
  declare private _drop_target: Gtk.DropTarget;
  declare private _drop_revealer: Gtk.Revealer;
  declare private _viewer: ReelMediaViewer;
  declare private _file_title: Adw.WindowTitle;
  private _fileDialog: Gtk.FileDialog;
  private _filters: Gio.ListStore;
  private _cancellable: Gio.Cancellable;
  private _filtersReady: Promise<void>;
  private _navigator: FolderNavigator | null = null;
  private _openToken = 0;

  static {
    GObject.registerClass(
      {
        GTypeName: "ReelWindow",
        Template: new TextEncoder().encode(template),
        InternalChildren: [
          "header_open_button",
          "toast_overlay",
          "drop_target",
          "drop_revealer",
          "viewer",
          "file_title",
        ],
      },
      this,
    );
  }

  constructor(params?: Partial<Adw.ApplicationWindow.ConstructorProps>) {
    super(params);

    this._cancellable = new Gio.Cancellable();
    this._fileDialog = new Gtk.FileDialog();
    this._filters = new Gio.ListStore({ item_type: Gtk.FileFilter });

    this._filtersReady = this._setupFilters();

    this._header_open_button.connect("clicked", () =>
      this._handleFileDialogOpen(),
    );

    this._drop_target.set_gtypes([Gdk.FileList.$gtype]);

    this._drop_target.connect("notify::current-drop", () => {
      this._drop_revealer.reveal_child = this._drop_target.current_drop !== null;
    });

    this._drop_target.connect("drop", (_target, value) => {
      const files = (value as Gdk.FileList | null)?.get_files() ?? [];

      for (const file of files) this.handleOpenFile(file);

      return files.length > 0;
    });
  }

  private async _setupFilters(): Promise<void> {
    const imageFilter = new Gtk.FileFilter({ name: _("Images") });
    const videoFilter = new Gtk.FileFilter({ name: _("Videos") });
    const mimeTypes = await getSupportedImageMimeTypes(this._cancellable);

    imageFilter.add_mime_types(mimeTypes);
    videoFilter.add_mime_type("video/*");

    this._filters.append(imageFilter);
    this._filters.append(videoFilter);

    this._fileDialog.filters = this._filters;
  }

  private async _handleFileDialogOpen() {
    try {
      await this._filtersReady;
      const file = await this._fileDialog.open(this, null);
      if (file) await this.handleOpenFile(file);
    } catch (error) {
      notifyError(error, this);
    }
  }

  async handleOpenFile(file: Gio.File) {
    const token = ++this._openToken;

    this._navigator?.dispose();
    this._navigator = null;
    this._viewer.setNavigator(null);
    this._updateTitle(null);

    try {
      const navigator = await FolderNavigator.create(file);

      if (token !== this._openToken) {
        navigator.dispose();
        return;
      }

      this._navigator = navigator;
      this._viewer.setNavigator(navigator);
      this._updateTitle(navigator.current());

      navigator.subscribe((change) => {
        this._updateTitle(change.type === "empty" ? null : change.file);
      });
    } catch (error) {
      if (token !== this._openToken) return;

      this._viewer.showError(error);
    }
  }

  private _updateTitle(file: Gio.File | null) {
    this._file_title.title = file?.get_basename() ?? _("Reel");
  }

  showToast(title: string) {
    this._toast_overlay.add_toast(new Adw.Toast({ title, timeout: 5 }));
  }
}
