import Gio from "gi://Gio";
import Gly from "gi://Gly?version=2";
import Gtk from "gi://Gtk?version=4.0";

Gio._promisify(
  Gtk.FileDialog.prototype,
  "open_multiple",
  "open_multiple_finish",
);
Gio._promisify(Gly.Loader, "get_mime_types_async", "get_mime_types_finish");
Gio._promisify(Gly.Loader.prototype, "load_async", "load_finish");
Gio._promisify(
  Gly.Image.prototype,
  "next_frame_async",
  "next_frame_finish",
);
Gio._promisify(
  Gio.File.prototype,
  "load_contents_async",
  "load_contents_finish",
);
Gio._promisify(
  Gio.File.prototype,
  "enumerate_children_async",
  "enumerate_children_finish",
);
Gio._promisify(
  Gio.FileEnumerator.prototype,
  "next_files_async",
  "next_files_finish",
);
