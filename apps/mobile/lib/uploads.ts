import slugify from "slugify";

export const sanitizeFileName = (name: string): string => {
  const dotIdx = name.lastIndexOf(".");
  const hasExtension = dotIdx > 0;
  const base = hasExtension ? name.slice(0, dotIdx) : name;
  const ext = hasExtension ? name.slice(dotIdx) : "";

  const sanitized = slugify(base, {
    lower: false,
    replacement: " ",
    strict: false,
    trim: true,
  });
  const file = sanitized === "" ? undefined : sanitized;

  return `${file ?? "file"}${ext}`;
};

export const MAX_UPLOAD_DIMENSION = 2048;
