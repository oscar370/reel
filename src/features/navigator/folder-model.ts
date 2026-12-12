import Gio from "gi://Gio";
import GLib from "gi://GLib";
import { FolderNotFoundError } from "../../lib/errors.js";
import { getSupportedImageMimeTypes } from "../../lib/glycin.js";
import { sortByFilename } from "../../lib/sort.js";

const ATTRIBUTES = [
  Gio.FILE_ATTRIBUTE_STANDARD_NAME,
  Gio.FILE_ATTRIBUTE_STANDARD_DISPLAY_NAME,
  Gio.FILE_ATTRIBUTE_STANDARD_CONTENT_TYPE,
  Gio.FILE_ATTRIBUTE_STANDARD_FAST_CONTENT_TYPE,
  Gio.FILE_ATTRIBUTE_STANDARD_IS_HIDDEN,
].join(",");

const BATCH_SIZE = 100;

export type FileEntry = {
  file: Gio.File;
  info: Gio.FileInfo;
};

export type FileChange =
  | { type: "added"; entry: FileEntry }
  | { type: "removed"; uri: string }
  | { type: "moved"; from: string; to: string; entry: FileEntry };

type Listener = (change: FileChange) => void;

export class FolderModel {
  private _entries: FileEntry[] = [];
  private _pinned = new Set<string>();
  private _supported = new Set<string>();
  private _monitor: Gio.FileMonitor | null = null;
  private _monitorHandler: number | null = null;
  private _listeners = new Set<Listener>();
  private _ready!: Promise<void>;
  private _warning: Error | null = null;
  private _disposed = false;

  private constructor() {}

  static async create(file: Gio.File): Promise<FolderModel> {
    const model = new FolderModel();
    model._pinned.add(file.get_uri());

    const info = file.query_info(
      ATTRIBUTES,
      Gio.FileQueryInfoFlags.NONE,
      null,
    );
    model._entries = [{ file, info }];

    model._ready = model._load(file);

    return model;
  }

  get ready(): Promise<void> {
    return this._ready;
  }

  get warning(): Error | null {
    return this._warning;
  }

  get count(): number {
    return this._entries.length;
  }

  indexOf(file: Gio.File): number {
    return this._findIndex(file.get_uri());
  }

  entryAt(index: number): FileEntry | null {
    return this._entries[index] ?? null;
  }

  around(file: Gio.File, n: number): Gio.File[] | null {
    const index = this.indexOf(file);
    if (index < 0) return null;

    const around = Math.max(0, n);

    return this._entries
      .slice(Math.max(0, index - around), index + around + 1)
      .map((entry) => entry.file);
  }

  remove(file: Gio.File): void {
    this._removeFile(file.get_uri());
  }

  mimeOf(file: Gio.File): string | null {
    const entry = this._entryFor(file.get_uri());

    return entry ? this._contentType(entry.info) : null;
  }

  subscribe(listener: Listener): () => void {
    this._listeners.add(listener);

    return () => {
      this._listeners.delete(listener);
    };
  }

  dispose(): void {
    this._disposed = true;

    if (this._monitor) {
      if (this._monitorHandler !== null)
        this._monitor.disconnect(this._monitorHandler);
      this._monitor.cancel();
      this._monitor = null;
      this._monitorHandler = null;
    }

    this._listeners.clear();
  }

  private async _load(file: Gio.File): Promise<void> {
    const parent = file.get_parent();
    if (!parent) throw new FolderNotFoundError();

    try {
      this._supported = new Set(await getSupportedImageMimeTypes());
    } catch (error) {
      this._setWarning(error);
    }

    const pinned = this._entries[0];
    const siblings: FileEntry[] = [];

    try {
      const enumerator = await parent.enumerate_children_async(
        ATTRIBUTES,
        Gio.FileQueryInfoFlags.NONE,
        GLib.PRIORITY_LOW,
        null,
      );

      try {
        let infos: Gio.FileInfo[];
        do {
          infos = await enumerator.next_files_async(
            BATCH_SIZE,
            GLib.PRIORITY_LOW,
            null,
          );

          for (const info of infos) {
            const child = parent.get_child(info.get_name());
            if (!this._isListed(child, info)) continue;

            siblings.push({ file: child, info });
          }
        } while (infos.length > 0);
      } finally {
        enumerator.close(null);
      }
    } catch (error) {
      if (isNotFound(error)) throw new FolderNotFoundError({ cause: error });

      this._setWarning(error);
    }

    if (!siblings.some((entry) => entry.file.equal(pinned.file)))
      siblings.push(pinned);

    this._entries = sortByFilename(siblings, (entry) =>
      displayName(entry.info),
    );

    if (!this._disposed) this._watch(parent);
  }

  private _watch(directory: Gio.File): void {
    try {
      this._monitor = directory.monitor_directory(
        Gio.FileMonitorFlags.WATCH_MOVES,
        null,
      );
    } catch (error) {
      console.warn("Could not monitor the folder:", error);
      return;
    }

    this._monitorHandler = this._monitor.connect(
      "changed",
      (_monitor, file, other, event) => {
        this._onChanged(file, other, event);
      },
    );
  }

  private _onChanged(
    file: Gio.File,
    other: Gio.File | null,
    event: Gio.FileMonitorEvent,
  ): void {
    switch (event) {
      case Gio.FileMonitorEvent.CREATED:
      case Gio.FileMonitorEvent.MOVED_IN:
      case Gio.FileMonitorEvent.CHANGES_DONE_HINT:
        this._addFile(file);
        break;

      case Gio.FileMonitorEvent.DELETED:
      case Gio.FileMonitorEvent.MOVED_OUT:
      case Gio.FileMonitorEvent.UNMOUNTED:
        this._removeFile(file.get_uri());
        break;

      case Gio.FileMonitorEvent.RENAMED:
        if (other) this._renameFile(file, other);
        break;
    }
  }

  private _addFile(file: Gio.File): void {
    const info = this._queryInfo(file);
    if (!info || !this._isListed(file, info)) return;

    const entry = this._insert(file, info);
    if (entry) this._emit({ type: "added", entry });
  }

  private _removeFile(uri: string): void {
    if (!this._removeEntry(uri)) return;

    this._pinned.delete(uri);
    this._emit({ type: "removed", uri });
  }

  private _renameFile(from: Gio.File, to: Gio.File): void {
    const fromUri = from.get_uri();
    const toUri = to.get_uri();

    const removed = this._removeEntry(fromUri);

    if (this._pinned.delete(fromUri)) this._pinned.add(toUri);

    const info = this._queryInfo(to);
    const entry =
      info && this._isListed(to, info)
        ? (this._insert(to, info) ?? this._entryFor(toUri))
        : null;

    if (entry && removed) {
      this._emit({ type: "moved", from: fromUri, to: toUri, entry });
    } else if (entry) {
      this._emit({ type: "added", entry });
    } else if (removed) {
      this._emit({ type: "removed", uri: fromUri });
    }
  }

  private _insert(file: Gio.File, info: Gio.FileInfo): FileEntry | null {
    const uri = file.get_uri();
    if (this._findIndex(uri) >= 0) return null;

    const entry: FileEntry = { file, info };
    this._entries.push(entry);
    this._entries = sortByFilename(this._entries, (sibling) =>
      displayName(sibling.info),
    );

    return entry;
  }

  private _removeEntry(uri: string): boolean {
    const index = this._findIndex(uri);
    if (index < 0) return false;

    this._entries.splice(index, 1);

    return true;
  }

  private _entryFor(uri: string): FileEntry | null {
    return this._entries[this._findIndex(uri)] ?? null;
  }

  private _findIndex(uri: string): number {
    return this._entries.findIndex((entry) => entry.file.get_uri() === uri);
  }

  private _isListed(file: Gio.File, info: Gio.FileInfo): boolean {
    if (this._pinned.has(file.get_uri())) return true;
    if (info.get_is_hidden()) return false;

    const contentType = this._contentType(info);

    return this._supported.has(contentType) || contentType.startsWith("video/");
  }

  private _contentType(info: Gio.FileInfo): string {
    const full = info.get_content_type();
    if (full) return full;

    return (
      info.get_attribute_string(Gio.FILE_ATTRIBUTE_STANDARD_FAST_CONTENT_TYPE) ??
      ""
    );
  }

  private _queryInfo(file: Gio.File): Gio.FileInfo | null {
    try {
      return file.query_info(
        ATTRIBUTES,
        Gio.FileQueryInfoFlags.NONE,
        null,
      );
    } catch {
      return null;
    }
  }

  private _setWarning(error: unknown): void {
    if (this._warning) return;

    this._warning =
      error instanceof Error ? error : new Error(String(error));
    console.error(this._warning);
  }

  private _emit(change: FileChange): void {
    for (const listener of this._listeners) {
      try {
        listener(change);
      } catch (error) {
        console.error(error);
      }
    }
  }
}

function displayName(info: Gio.FileInfo): string {
  return info.get_display_name() || info.get_name();
}

function isNotFound(error: unknown): boolean {
  return (
    error instanceof GLib.Error &&
    error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND)
  );
}
