import Adw from "gi://Adw?version=1";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import GObject from "gi://GObject";
import Gtk from "gi://Gtk?version=4.0";
import "../../components/empty-state.js";
import { ReelEmptyState } from "../../components/empty-state.js";
import { FolderNavigator } from "../navigator/navigator.js";
import type { NavigatorChange } from "../navigator/navigator.js";
import { ReelImageView } from "./image-view.js";
import { ReelVideoView } from "./video-view.js";
import template from "./media-viewer.blp";

const BUFFER = 0;
const SPINNER_DELAY_MS = 300;

type MediaPage = ReelImageView | ReelVideoView;

export class ReelMediaViewer extends Gtk.Overlay {
  declare private _view_stack: Adw.ViewStack;
  declare private _empty_view: ReelEmptyState;
  declare private _media_stack: Gtk.Stack;
  declare private _error_label: Gtk.Label;
  declare private _prev_button: Gtk.Button;
  declare private _next_button: Gtk.Button;
  declare private _prev_revealer: Gtk.Revealer;
  declare private _next_revealer: Gtk.Revealer;
  declare private _loading_revealer: Gtk.Revealer;

  private _navigator: FolderNavigator | null = null;
  private _unsubscribe: (() => void) | null = null;
  private _pages = new Map<string, MediaPage>();
  private _visibleUri: string | null = null;
  private _loadToken = 0;
  private _spinnerSource: number | null = null;

  static {
    GObject.registerClass(
      {
        GTypeName: "ReelMediaViewer",
        Template: new TextEncoder().encode(template),
        InternalChildren: [
          "view_stack",
          "empty_view",
          "media_stack",
          "error_label",
          "prev_button",
          "next_button",
          "prev_revealer",
          "next_revealer",
          "loading_revealer",
        ],
      },
      this,
    );
  }

  constructor(params?: Partial<Gtk.Overlay.ConstructorProps>) {
    super(params);

    this._prev_button.connect("clicked", () => this._navigator?.previous());
    this._next_button.connect("clicked", () => this._navigator?.next());

    const back = new Gtk.GestureClick();
    back.set_button(8);
    back.connect("pressed", () => this._navigator?.previous());
    this.add_controller(back);

    const forward = new Gtk.GestureClick();
    forward.set_button(9);
    forward.connect("pressed", () => this._navigator?.next());
    this.add_controller(forward);
  }

  setNavigator(navigator: FolderNavigator | null): void {
    this._unsubscribe?.();
    this._navigator = navigator;
    this._unsubscribe =
      navigator?.subscribe((change) => this._onChange(change)) ?? null;

    this._updateControls();

    void navigator?.ready.then(
      () => {
        if (this._navigator !== navigator) return;

        this._updateControls();
      },
      () => {},
    );

    const file = navigator?.current() ?? null;
    if (file) void this._update(file);
    else this._showEmpty();
  }

  showError(error: unknown): void {
    this._showError(error);
  }

  private _onChange(change: NavigatorChange): void {
    this._updateControls();

    switch (change.type) {
      case "current":
        void this._update(change.file);
        break;

      case "renamed":
        this._renamePage(change.from, change.file);
        break;

      case "empty":
        this._showEmpty();
        break;
    }
  }

  private async _update(file: Gio.File): Promise<void> {
    const token = ++this._loadToken;
    const uri = file.get_uri();
    const target = this._navigator?.filesAround(file, BUFFER) ?? [file];
    const targetUris = new Set(target.map((entry) => entry.get_uri()));
    targetUris.add(uri);

    // Drop superseded pages, but keep the visible one until the new one is ready.
    this._prunePages(targetUris, this._visibleUri);

    const page = this._ensurePage(file);
    const loading = page.load(file);

    this._loadNeighbours(target, uri);
    this._startSpinner(token);

    try {
      await loading;
    } catch (error) {
      if (token !== this._loadToken) return;

      this._showError(error);
      return;
    }

    if (token !== this._loadToken) return;

    this._stopSpinner();
    this._visibleUri = uri;
    this._media_stack.set_visible_child(page);
    this._view_stack.set_visible_child_name("media");
    this._prunePages(targetUris, this._visibleUri);
  }

  private _loadNeighbours(target: Gio.File[], currentUri: string): void {
    for (const entry of target) {
      const uri = entry.get_uri();
      if (uri === currentUri) continue;
      if (!(this._navigator?.mimeOf(entry) ?? "").startsWith("image/")) continue;

      const page = this._ensurePage(entry);
      void page.load(entry).catch(() => {
        if (this._pages.has(uri)) this._navigator?.remove(entry);
      });
    }
  }

  private _ensurePage(file: Gio.File): MediaPage {
    const uri = file.get_uri();
    const existing = this._pages.get(uri);
    if (existing) return existing;

    const isVideo = (this._navigator?.mimeOf(file) ?? "").startsWith("video/");
    const page: MediaPage = isVideo ? new ReelVideoView() : new ReelImageView();

    if (page instanceof ReelVideoView) {
      page.set_autoplay(true);
      page.set_loop(true);
    } else {
      page.set_content_fit(Gtk.ContentFit.CONTAIN);
    }

    page.set_hexpand(true);
    page.set_vexpand(true);

    this._media_stack.add_child(page);
    this._pages.set(uri, page);

    return page;
  }

  private _renamePage(from: string, file: Gio.File): void {
    const page = this._pages.get(from);
    if (!page) return;

    const to = file.get_uri();
    this._pages.delete(from);
    this._pages.set(to, page);

    if (this._visibleUri === from) this._visibleUri = to;
  }

  private _showEmpty(): void {
    this._loadToken++;
    this._stopSpinner();
    this._clearPages();
    this._view_stack.set_visible_child_name("empty");
  }

  private _showError(error: unknown): void {
    this._loadToken++;
    this._stopSpinner();
    this._clearPages();

    this._error_label.label =
      error instanceof Error ? error.message : String(error);
    this._view_stack.set_visible_child_name("error");
  }

  private _clearPages(): void {
    for (const [uri, page] of [...this._pages]) this._removePage(uri, page);

    this._visibleUri = null;
  }

  private _prunePages(target: Set<string>, keep: string | null): void {
    for (const [uri, page] of [...this._pages]) {
      if (target.has(uri) || uri === keep) continue;

      this._removePage(uri, page);
    }
  }

  private _removePage(uri: string, page: MediaPage): void {
    page.unload();
    this._media_stack.remove(page);
    this._pages.delete(uri);

    if (this._visibleUri === uri) this._visibleUri = null;
  }

  private _startSpinner(token: number): void {
    this._stopSpinner();

    this._spinnerSource = GLib.timeout_add(
      GLib.PRIORITY_DEFAULT,
      SPINNER_DELAY_MS,
      () => {
        this._spinnerSource = null;
        if (token === this._loadToken) this._loading_revealer.reveal_child = true;

        return GLib.SOURCE_REMOVE;
      },
    );
  }

  private _stopSpinner(): void {
    if (this._spinnerSource !== null) {
      GLib.source_remove(this._spinnerSource);
      this._spinnerSource = null;
    }

    this._loading_revealer.reveal_child = false;
  }

  private _updateControls(): void {
    const show = (this._navigator?.count ?? 0) > 1;

    this._prev_revealer.reveal_child = show;
    this._next_revealer.reveal_child = show;
  }
}
