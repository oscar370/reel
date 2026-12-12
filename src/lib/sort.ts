import GLib from "gi://GLib";

// Natural filename order
export function sortByFilename<T>(
  items: readonly T[],
  getName: (item: T) => string,
): T[] {
  return items
    .map((item) => ({
      item,
      key: GLib.utf8_collate_key_for_filename(getName(item), -1),
    }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))
    .map(({ item }) => item);
}
