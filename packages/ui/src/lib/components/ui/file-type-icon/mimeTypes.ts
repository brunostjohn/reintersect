import type { FileTypeCategory } from "./types.ts";
import { Array, HashMap } from "effect";

const MIME_TYPES_BY_CATEGORY: ReadonlyArray<readonly [FileTypeCategory, ReadonlyArray<string>]> = [
  ["document", ["application/vnd.apple.pages", "application/x-iwork-pages-sffpages"]],
  ["spreadsheet", ["application/vnd.apple.numbers", "application/x-iwork-numbers-sffnumbers"]],
  ["presentation", ["application/vnd.apple.keynote", "application/x-iwork-keynote-sffkey"]],
  [
    "archive",
    [
      "application/zip",
      "application/x-zip-compressed",
      "application/x-7z-compressed",
      "application/vnd.rar",
      "application/x-rar-compressed",
      "application/gzip",
      "application/x-gzip",
      "application/x-tar",
      "application/x-bzip2",
      "application/x-xz",
      "application/zstd",
    ],
  ],
  [
    "code",
    [
      "application/javascript",
      "text/javascript",
      "application/typescript",
      "text/typescript",
      "application/x-sh",
      "text/x-shellscript",
      "text/x-python",
      "text/html",
      "text/css",
    ],
  ],
  [
    "data",
    ["application/json", "application/xml", "text/xml", "application/x-yaml", "application/yaml"],
  ],
  ["text", ["text/markdown", "text/plain"]],
  ["design", ["image/vnd.adobe.photoshop", "application/illustrator", "application/x-sketch"]],
  ["ebook", ["application/epub+zip", "application/x-mobipocket-ebook"]],
  [
    "disk",
    [
      "application/x-apple-diskimage",
      "application/x-iso9660-image",
      "application/x-msdownload",
      "application/x-msi",
      "application/vnd.android.package-archive",
      "application/x-rpm",
      "application/vnd.debian.binary-package",
    ],
  ],
  ["database", ["application/vnd.sqlite3", "application/x-sqlite3", "application/sql"]],
  ["calendar", ["text/calendar"]],
  ["contact", ["text/vcard", "text/x-vcard"]],
  ["mail", ["message/rfc822", "application/vnd.ms-outlook", "application/mbox"]],
];

export const CATEGORY_BY_MIME_TYPE = HashMap.fromIterable(
  Array.flatMap(MIME_TYPES_BY_CATEGORY, ([category, mimeTypes]) =>
    Array.map(mimeTypes, (mimeType) => [mimeType, category] as const),
  ),
);

export const CATEGORY_BY_MIME_PREFIX: ReadonlyArray<readonly [string, FileTypeCategory]> = [
  ["video/", "video"],
  ["model/", "model"],
];
