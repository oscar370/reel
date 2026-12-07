import Gio from "gi://Gio";
import Gly from "gi://Gly?version=2";

export function getSupportedImageMimeTypes(
  cancellable: Gio.Cancellable | null = null,
): Promise<string[]> {
  return new Promise((resolve, reject) => {
    Gly.Loader.get_mime_types_async(cancellable, (_source, result) => {
      try {
        resolve(Gly.Loader.get_mime_types_finish(result));
      } catch (e) {
        reject(e);
      }
    });
  });
}
