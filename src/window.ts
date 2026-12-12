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

    const openAction = Gio.SimpleAction.new("open", null);
    openAction.connect("activate", () => void this._handleFileDialogOpen());
    this.add_action(openAction);
    this.get_application()?.set_accels_for_action("win.open", ["<Primary>o"]);

    const navigation: Array<[string, string[], () => void]> = [
      ["next", ["Right"], () => { this._navigator?.next(); }],
      ["previous", ["Left"], () => { this._navigator?.previous(); }],
      ["first", ["Home"], () => { this._navigator?.first(); }],
      ["last", ["End"], () => { this._navigator?.last(); }],
    ];

    for (const [name, accels, activate] of navigation) {
      const action = Gio.SimpleAction.new(name, null);
      action.connect("activate", () => activate());
      this.add_action(action);
      this.get_application()?.set_accels_for_action(`win.${name}`, accels);
    }

    this.connect("close-request", () => {
      this._navigator?.dispose();
      this._navigator = null;

      return false;
    });

    this._drop_target.set_gtypes([Gdk.FileList.$gtype]);

    this._drop_target.connect("notify::current-drop", () => {
      this._drop_revealer.reveal_child = this._drop_target.current_drop !== null;
    });

    this._drop_target.connect("drop", (_target, value) => {
      const files = (value as Gdk.FileList | null)?.get_files() ?? [];

      if (files.length === 1) void this.handleOpenFile(files[0]);
      else if (files.length > 1) this.get_application()?.open(files, "");

      return files.length > 0;
    });
  }

  get isEmpty(): boolean {
    return this._navigator === null;
  }

  private async _setupFilters(): Promise<void> {
    const mimeTypes = await getSupportedImageMimeTypes(this._cancellable);

    const mediaFilter = new Gtk.FileFilter({ name: _("Images and Videos") });
    mediaFilter.add_mime_types(mimeTypes);
    mediaFilter.add_mime_type("video/*");

    const allFilesFilter = new Gtk.FileFilter({ name: _("All Files") });
    allFilesFilter.add_pattern("*");

    this._filters.append(mediaFilter);
    this._filters.append(allFilesFilter);

    this._fileDialog.filters = this._filters;
    this._fileDialog.default_filter = mediaFilter;
  }

  private async _handleFileDialogOpen() {
    try {
      await this._filtersReady;
      const selection = await this._fileDialog.open_multiple(this, null);
      const files: Gio.File[] = [];

      for (let index = 0; index < selection.get_n_items(); index++) {
        const item = selection.get_item(index);
        if (item) files.push(item as Gio.File);
      }

      if (files.length === 1) await this.handleOpenFile(files[0]);
      else if (files.length > 1) this.get_application()?.open(files, "");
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

      void navigator.ready.then(
        () => {
          if (token !== this._openToken) return;

          if (navigator.warning) this.showToast(_("Could not list the folder"));
        },
        (error) => {
          if (token !== this._openToken) return;

          this._viewer.showError(error);
        },
      );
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
