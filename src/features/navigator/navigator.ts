import Gio from "gi://Gio";
import type { FileChange } from "./folder-model.js";
import { FolderModel } from "./folder-model.js";

export type NavigatorChange =
  | { type: "current"; file: Gio.File }
  | { type: "renamed"; from: string; file: Gio.File }
  | { type: "empty" };

type NavigatorListener = (change: NavigatorChange) => void;

export class FolderNavigator {
  private _model: FolderModel;
  private _current: Gio.File | null;
  private _index: number;
  private _unsubscribe: () => void;
  private _listeners = new Set<NavigatorListener>();

  private constructor(model: FolderModel, file: Gio.File) {
    this._model = model;
    this._current = file;
    this._index = model.indexOf(file);
    this._unsubscribe = model.subscribe((change) => this._onChange(change));

    void model.ready.then(
      () => this._syncIndex(),
      () => {},
    );
  }

  static async create(file: Gio.File): Promise<FolderNavigator> {
    const model = await FolderModel.create(file);

    return new FolderNavigator(model, file);
  }

  get ready(): Promise<void> {
    return this._model.ready;
  }

  get warning(): Error | null {
    return this._model.warning;
  }

  get count(): number {
    return this._model.count;
  }

  current(): Gio.File | null {
    return this._current;
  }

  currentMime(): string | null {
    if (!this._current) return null;

    return this.mimeOf(this._current);
  }

  mimeOf(file: Gio.File): string | null {
    return this._model.mimeOf(file);
  }

  subscribe(listener: NavigatorListener): () => void {
    this._listeners.add(listener);

    return () => {
      this._listeners.delete(listener);
    };
  }

  next(): Gio.File | null {
    return this._moveBy(1);
  }

  previous(): Gio.File | null {
    return this._moveBy(-1);
  }

  previousClamped(): Gio.File | null {
    if (this._index < 0) return null;

    return this._moveTo(Math.max(0, this._index - 1));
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

  remove(file: Gio.File): void {
    this._model.remove(file);
  }

  dispose(): void {
    this._unsubscribe();
    this._listeners.clear();
    this._model.dispose();
  }

  private _moveBy(offset: number): Gio.File | null {
    const count = this._model.count;
    if (this._index < 0 || count === 0) return null;

    return this._moveTo((this._index + offset + count) % count);
  }

  private _moveTo(index: number): Gio.File | null {
    const previousUri = this._current?.get_uri() ?? null;
    const entry = this._model.entryAt(index);

    if (!entry) {
      this._current = null;
      this._index = -1;

      if (previousUri !== null) this._emit({ type: "empty" });

      return null;
    }

    this._current = entry.file;
    this._index = index;

    if (previousUri !== entry.file.get_uri())
      this._emit({ type: "current", file: entry.file });

    return entry.file;
  }

  private _onChange(change: FileChange): void {
    switch (change.type) {
      case "added":
        this._syncIndex();
        break;

      case "removed":
        if (change.uri === this._current?.get_uri()) this.previousClamped();
        else this._syncIndex();
        break;

      case "moved":
        if (change.from === this._current?.get_uri()) {
          this._current = change.entry.file;
          this._syncIndex();
          this._emit({
            type: "renamed",
            from: change.from,
            file: change.entry.file,
          });
        } else {
          this._syncIndex();
        }
        break;
    }
  }

  private _syncIndex(): void {
    this._index = this._current ? this._model.indexOf(this._current) : -1;
  }

  private _emit(change: NavigatorChange): void {
    for (const listener of this._listeners) {
      try {
        listener(change);
      } catch (error) {
        console.error(error);
      }
    }
  }
}
