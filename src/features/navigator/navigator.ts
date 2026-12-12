import Gio from "gi://Gio";
import GLib from "gi://GLib";
import { FolderNotFoundError } from "../../lib/errors.js";
import { getSupportedImageMimeTypes } from "../../lib/glycin.js";
import { sortByFilename } from "../../lib/sort.js";

const ATTRIBUTES = [
  Gio.FILE_ATTRIBUTE_STANDARD_NAME,
  Gio.FILE_ATTRIBUTE_STANDARD_CONTENT_TYPE,
  Gio.FILE_ATTRIBUTE_STANDARD_IS_HIDDEN,
].join(",");

const BATCH_SIZE = 100;

type Sibling = {
  file: Gio.File;
  info: Gio.FileInfo;
};

export class FolderNavigator {
  private _current: Gio.File;
  private _currentInfo: Gio.FileInfo | null = null;
  private _entries: Sibling[] = [];
  private _index = -1;

  private constructor(file: Gio.File) {
    this._current = file;
  }

  static async create(file: Gio.File): Promise<FolderNavigator> {
    const navigator = new FolderNavigator(file);
    await navigator._load();
    return navigator;
  }

  private async _load(): Promise<void> {
    const parent = this._current.get_parent();
    if (!parent) throw new FolderNotFoundError();

    let enumerator: Gio.FileEnumerator;
    try {
      enumerator = await parent.enumerate_children_async(
        ATTRIBUTES,
        Gio.FileQueryInfoFlags.NONE,
        GLib.PRIORITY_LOW,
        null,
      );
    } catch (error) {
      if (isNotFound(error)) throw new FolderNotFoundError({ cause: error });
      throw error;
    }

    const supported = new Set(await getSupportedImageMimeTypes());
    const siblings: Sibling[] = [];

    try {
      let infos: Gio.FileInfo[];
      do {
        infos = await enumerator.next_files_async(
          BATCH_SIZE,
          GLib.PRIORITY_LOW,
          null,
        );

        for (const info of infos) {
          if (info.get_is_hidden()) continue;

          const file = parent.get_child(info.get_name());

          if (!file.equal(this._current)) {
            const contentType = info.get_content_type() ?? "";
            if (!supported.has(contentType) && !contentType.startsWith("video/"))
              continue;
          }

          siblings.push({ file, info });
        }
      } while (infos.length > 0);
    } finally {
      enumerator.close(null);
    }

    this._entries = sortByFilename(siblings, (sibling) =>
      sibling.info.get_name(),
    );
    this._index = this._entries.findIndex((sibling) =>
      sibling.file.equal(this._current),
    );
    this._currentInfo = this._entries[this._index]?.info ?? null;
  }

  next(): Gio.File | null {
    return this._moveBy(1);
  }

  previous(): Gio.File | null {
    return this._moveBy(-1);
  }

  first(): Gio.File | null {
    return this._moveTo(0);
  }

  last(): Gio.File | null {
    return this._moveTo(this._entries.length - 1);
  }

  filesAround(file: Gio.File, n: number): Gio.File[] | null {
    const index = this._entries.findIndex((entry) => entry.file.equal(file));
    if (index < 0) return null;

    const around = Math.max(0, n);

    return this._entries
      .slice(Math.max(0, index - around), index + around + 1)
      .map((entry) => entry.file);
  }

  private _moveBy(offset: number): Gio.File | null {
    const count = this._entries.length;
    if (this._index < 0 || count === 0) return null;

    return this._moveTo((this._index + offset + count) % count);
  }

  private _moveTo(index: number): Gio.File | null {
    const entry = this._entries[index];
    if (!entry) return null;

    this._index = index;
    this._current = entry.file;
    this._currentInfo = entry.info;

    return entry.file;
  }
}

function isNotFound(error: unknown): boolean {
  return (
    error instanceof GLib.Error &&
    error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND)
  );
}
