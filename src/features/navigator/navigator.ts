import Gio from "gi://Gio";
import { FolderModel } from "./folder-model.js";

export class FolderNavigator {
  private _model: FolderModel;
  private _index: number;

  private constructor(model: FolderModel, file: Gio.File) {
    this._model = model;
    this._index = model.indexOf(file);
  }

  static async create(file: Gio.File): Promise<FolderNavigator> {
    const model = await FolderModel.create(file);

    return new FolderNavigator(model, file);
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
    return this._moveTo(this._model.count - 1);
  }

  filesAround(file: Gio.File, n: number): Gio.File[] | null {
    return this._model.around(file, n);
  }

  private _moveBy(offset: number): Gio.File | null {
    const count = this._model.count;
    if (this._index < 0 || count === 0) return null;

    return this._moveTo((this._index + offset + count) % count);
  }

  private _moveTo(index: number): Gio.File | null {
    const entry = this._model.entryAt(index);
    if (!entry) return null;

    this._index = index;

    return entry.file;
  }
}
