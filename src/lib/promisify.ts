import Gio from "gi://Gio";
import Gly from "gi://Gly?version=2";
import Gtk from "gi://Gtk?version=4.0";

Gio._promisify(Gtk.FileDialog.prototype, "open", "open_finish");
Gio._promisify(Gly.Loader, "get_mime_types_async", "get_mime_types_finish");
Gio._promisify(
  Gio.File.prototype,
  "load_contents_async",
  "load_contents_finish",
);
