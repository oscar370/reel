import { gettext as _ } from "gettext";
import Gio from "gi://Gio";
import GLib from "gi://GLib";
import Gtk from "gi://Gtk?version=4.0";

export class AppError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = new.target.name;
  }
}

export class UnexpectedError extends AppError {
  constructor(options?: ErrorOptions) {
    super(_("An unexpected error occurred"), options);
  }
}

export class FolderNotFoundError extends AppError {
  constructor(options?: ErrorOptions) {
    super(_("The folder could not be found"), options);
  }
}

interface ToastTarget {
  showToast(message: string): void;
}

export function notifyError(error: unknown, target: ToastTarget) {
  if (isCancellation(error)) return;

  const appError =
    error instanceof AppError ? error : new UnexpectedError({ cause: error });

  target.showToast(appError.message);
  logError(appError);
}

function logError(error: unknown) {
  console.error(error);

  let cause = error instanceof Error ? error.cause : undefined;
  while (cause !== undefined) {
    console.error("Caused by:", cause);
    cause = cause instanceof Error ? cause.cause : undefined;
  }
}

export function isCancellation(error: unknown): boolean {
  return (
    error instanceof GLib.Error &&
    (error.matches(Gtk.DialogError, Gtk.DialogError.DISMISSED) ||
      error.matches(Gtk.DialogError, Gtk.DialogError.CANCELLED) ||
      error.matches(Gio.IOErrorEnum, Gio.IOErrorEnum.CANCELLED))
  );
}
