import { gettext as _ } from "gettext";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import Gtk from "gi://Gtk?version=4.0";
import { ReelWindow } from "../window";

export class AppError extends Error {
  constructor(
    msg: string,
    public extended?: string,
    options?: ErrorOptions,
  ) {
    super(msg, options);
  }
}

export class UnexpectedError extends AppError {
  constructor(extended?: string) {
    super(_("An unexpected error occurred"), extended);
    this.name = new.target.name;
  }
}

export function notifyError(error: unknown, window: ReelWindow) {
  if (isCancellation(error)) return;

  if (error instanceof AppError) {
    window.showToast(error.message);
  } else {
    window.showToast(_("An unexpected error occurred"));
  }

  console.log(error);
}

export function isCancellation(error: unknown): boolean {
  return (
    error instanceof GLib.Error &&
    (error.matches(Gtk.DialogError, Gtk.DialogError.DISMISSED) ||
      error.matches(Gtk.DialogError, Gtk.DialogError.CANCELLED) ||
      error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
  );
}
