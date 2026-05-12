import slugify from "slugify";

/**
 * Sanitize a filename for safe use in multipart Content-Disposition headers.
 *
 * The server's multipart parser (multipasta) only handles characters up to
 * U+00FF in Content-Disposition quoted strings. Characters above that range
 * (e.g. U+202F narrow no-break space used by macOS before AM/PM in screenshot
 * filenames) cause the parser to fail to detect the file entirely.
 *
 * Uses `slugify` for proper transliteration of accented Latin characters
 * (café → cafe, über → uber) rather than stripping them.
 *
 * @see https://github.com/Effect-TS/effect/issues/3942
 */
export const sanitizeFileName = (name: string): string => {
  const dotIdx = name.lastIndexOf(".");
  const hasExtension = dotIdx > 0;
  const base = hasExtension ? name.slice(0, dotIdx) : name;
  const ext = hasExtension ? name.slice(dotIdx) : "";

  const sanitized = slugify(base, {
    replacement: " ",
    lower: false,
    strict: false,
    trim: true,
  });
  const file = sanitized === "" ? undefined : sanitized;

  return `${file ?? "file"}${ext}`;
};
