const SHORT_FORMAT_MAX_LENGTH = 5;

const formatOf = (subtype: string) =>
  (subtype.split("+")[0]?.split(".").at(-1) ?? "").toUpperCase();

export const mimeLabelOf = (mimeType: string) => {
  const [family = "", subtype = ""] = mimeType.toLowerCase().split(";")[0]?.split("/") ?? [];
  const format = formatOf(subtype);

  if (family === "application" && subtype === "pdf") return "PDF document";
  if (family === "text" && subtype === "plain") return "Text file";
  if (family === "image" && format) return `${format} image`;
  if (format && format.length <= SHORT_FORMAT_MAX_LENGTH) return `${format} file`;

  return "File";
};
