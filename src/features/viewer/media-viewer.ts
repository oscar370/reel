import Adw from "gi://Adw?version=1";
import Gio from "gi://Gio";
import GObject from "gi://GObject";
import Gtk from "gi://Gtk?version=4.0";
import "../../components/empty-state.js";
import { ReelEmptyState } from "../../components/empty-state.js";
import { FolderNavigator } from "../navigator/navigator.js";
import type { NavigatorChange } from "../navigator/navigator.js";
import "./image-view.js";
import "./video-view.js";
import type { ReelImageView } from "./image-view.js";
import type { ReelVideoView } from "./video-view.js";
import template from "./media-viewer.blp";

export class ReelMediaViewer extends Gtk.Overlay {
  declare private _view_stack: Adw.ViewStack;
  declare private _empty_view: ReelEmptyState;
  declare private _image_view: ReelImageView;
  declare private _video_view: ReelVideoView;
  declare private _error_label: Gtk.Label;
  declare private _prev_button: Gtk.Button;
  declare private _next_button: Gtk.Button;
  declare private _prev_revealer: Gtk.Revealer;
  declare private _next_revealer: Gtk.Revealer;

  private _navigator: FolderNavigator | null = null;
  private _unsubscribe: (() => void) | null = null;
  private _loadToken = 0;

  static {
    GObject.registerClass(
      {
        GTypeName: "ReelMediaViewer",
        Template: new TextEncoder().encode(template),
        InternalChildren: [
          "view_stack",
          "empty_view",
          "image_view",
          "video_view",
          "error_label",
          "prev_button",
          "next_button",
          "prev_revealer",
          "next_revealer",
        ],
      },
      this,
    );
  }

  constructor(params?: Partial<Gtk.Overlay.ConstructorProps>) {
    super(params);

    this._prev_button.connect("clicked", () => this._navigator?.previous());
    this._next_button.connect("clicked", () => this._navigator?.next());
  }

  setNavigator(navigator: FolderNavigator | null): void {
    this._unsubscribe?.();
    this._navigator = navigator;
    this._unsubscribe =
      navigator?.subscribe((change) => this._onChange(change)) ?? null;

    this._updateControls();

    const file = navigator?.current() ?? null;
    if (file) void this._showFile(file);
    else this._showEmpty();
  }

  showError(error: unknown): void {
    this._loadToken++;
    this._image_view.unload();
    this._video_view.unload();

    this._error_label.label =
      error instanceof Error ? error.message : String(error);
    this._view_stack.set_visible_child_name("error");
  }

  private _onChange(change: NavigatorChange): void {
    this._updateControls();

    switch (change.type) {
      case "current":
        void this._showFile(change.file);
        break;

      case "empty":
        this._showEmpty();
        break;

      case "renamed":
        break;
    }
  }

  private async _showFile(file: Gio.File): Promise<void> {
    const token = ++this._loadToken;
    const isVideo = (this._navigator?.currentMime() ?? "").startsWith("video/");
    const view = isVideo ? this._video_view : this._image_view;
    const other = isVideo ? this._image_view : this._video_view;

    other.unload();
    this._view_stack.set_visible_child_name(isVideo ? "video" : "image");

    try {
      await view.load(file);
    } catch (error) {
      if (token !== this._loadToken) return;

      this.showError(error);
    }
  }

  private _showEmpty(): void {
    this._loadToken++;
    this._image_view.unload();
    this._video_view.unload();
    this._view_stack.set_visible_child_name("empty");
  }

  private _updateControls(): void {
    const show = (this._navigator?.count ?? 0) > 1;

    this._prev_revealer.reveal_child = show;
    this._next_revealer.reveal_child = show;
  }
}
