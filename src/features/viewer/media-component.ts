import Gio from "gi://Gio";
import { isCancellation } from "../../lib/errors.js";

export type MediaState = "loading" | "ready" | "error";

export type MediaComponent = {
  readonly state: MediaState;
  load(file: Gio.File): Promise<void>;
  unload(): void;
};

export class MediaLoad {
  private _cancellable = new Gio.Cancellable();

  state: MediaState = "loading";

  async run(
    work: (cancellable: Gio.Cancellable) => Promise<void>,
  ): Promise<void> {
    const cancellable = this._restart();

    try {
      await work(cancellable);

      if (!cancellable.is_cancelled()) this.state = "ready";
    } catch (error) {
      if (cancellable.is_cancelled() || isCancellation(error)) return;

      this.state = "error";
      throw error;
    }
  }

  cancel(): void {
    this._cancellable.cancel();
    this.state = "loading";
  }

  private _restart(): Gio.Cancellable {
    this._cancellable.cancel();
    this._cancellable = new Gio.Cancellable();
    this.state = "loading";

    return this._cancellable;
  }
}
