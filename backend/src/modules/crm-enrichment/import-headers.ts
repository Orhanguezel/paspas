export const MAX_IMPORT_HEADER = 255;

// Mapping and preview both use labels as column identifiers. Reserve literal titles first.
export function importHeaders(original: string[], columnName: (index: number) => string): string[] {
  const reserved = new Set(original);
  return original.map((title, index) => {
    if (title && title.length <= MAX_IMPORT_HEADER && original.indexOf(title) === original.lastIndexOf(title)) return title;
    const base = title || "Başlıksız";
    const suffix = columnName(index);
    let label: string;
    let number = 1;
    do {
      const ending = number === 1 ? ` [${suffix}]` : ` (${number}) [${suffix}]`;
      // Keep the column identifier intact and avoid splitting a surrogate pair.
      const prefix = base.slice(0, MAX_IMPORT_HEADER - ending.length).replace(/[\uD800-\uDBFF]$/, "");
      label = prefix + ending;
      number++;
    } while (reserved.has(label));
    reserved.add(label);
    return label;
  });
}
