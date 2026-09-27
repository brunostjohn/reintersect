import type { FileSearchPart } from "./types";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

const SHORT_FORMAT_MAX_LENGTH = 5;

const formatOf = (subtype: string) =>
  (subtype.split("+")[0]?.split(".").at(-1) ?? "").toUpperCase();

export const mimeLabelOf = (mimeType: string) => {
  const [family = "", subtype = ""] = mimeType.toLowerCase().split(";")[0]?.split("/") ?? [];
  const format = formatOf(subtype);

  if (family === "application" && subtype === "pdf") return m.palette_file_label_pdf();
  if (family === "text" && subtype === "plain") return m.palette_file_label_text();
  if (family === "image" && format) return m.palette_file_label_image({ format });
  if (format && format.length <= SHORT_FORMAT_MAX_LENGTH)
    return m.palette_file_label_format({ format });

  return m.common_labels_file();
};

export const filePartLabelOf = (part: FileSearchPart) =>
  Match.value(part).pipe(
    Match.discriminatorsExhaustive("kind")({
      page: ({ number }) => m.palette_file_part_page({ number }),
      slide: ({ number }) => m.palette_file_part_slide({ number }),
      sheet: ({ label }) => m.palette_file_part_sheet({ label }),
      section: ({ label }) => m.palette_file_part_section({ label }),
      segment: ({ label }) => m.palette_file_part_moment({ label }),
    }),
  );
