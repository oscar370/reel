import { gettext as _ } from "gettext";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import { AppError } from "../../lib/errors.js";
import { getSupportedImageMimeTypes } from "../../lib/glycin.js";

const ATTRIBUTES = [
  Gio.FILE_ATTRIBUTE_STANDARD_NAME,
  Gio.FILE_ATTRIBUTE_STANDARD_CONTENT_TYPE,
  Gio.FILE_ATTRIBUTE_STANDARD_IS_HIDDEN,
].join(",");

const BATCH_SIZE = 100;

type Sibling = {
  file: Gio.File;
  info: Gio.FileInfo;
  sortKey: string;
};

export class FolderNotFoundError extends AppError {
  constructor(options?: ErrorOptions) {
    super(_("The folder could not be found"), options);
  }
}

export class FolderNavigator {
  private _current: Gio.File;
  private _currentInfo: Gio.FileInfo | null = null;
  private _siblings: Gio.File[] = [];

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

          const contentType = info.get_content_type() ?? "";
          if (!supported.has(contentType) && !contentType.startsWith("video/"))
            continue;

          siblings.push({
            file: parent.get_child(info.get_name()),
            info,
            sortKey: GLib.utf8_collate_key_for_filename(info.get_name(), -1),
          });
        }
      } while (infos.length > 0);
    } finally {
      enumerator.close(null);
    }

    siblings.sort((a, b) =>
      a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0,
    );

    this._siblings = siblings.map((sibling) => sibling.file);
    this._currentInfo =
      siblings.find((sibling) => sibling.file.equal(this._current))?.info ??
      null;
  }
}

function isNotFound(error: unknown): boolean {
  return (
    error instanceof GLib.Error &&
    error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.NOT_FOUND)
  );
}
