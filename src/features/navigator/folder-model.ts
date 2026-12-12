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

export type FileEntry = {
  file: Gio.File;
  info: Gio.FileInfo;
};

export class FolderModel {
  private _entries: FileEntry[] = [];

  private constructor() {}

  static async create(file: Gio.File): Promise<FolderModel> {
    const model = new FolderModel();
    await model._load(file);

    return model;
  }

  get count(): number {
    return this._entries.length;
  }

  indexOf(file: Gio.File): number {
    return this._entries.findIndex((entry) => entry.file.equal(file));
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

  private async _load(current: Gio.File): Promise<void> {
    const parent = current.get_parent();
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
    const siblings: FileEntry[] = [];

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

          // The opened file is always kept, even when its type is unsupported.
          if (!file.equal(current)) {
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

    this._entries = sortByFilename(siblings, (entry) => entry.info.get_name());
  }
}

function isNotFound(error: unknown): boolean {
  return (
    error instanceof GLib.Error &&
    error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND)
  );
}
