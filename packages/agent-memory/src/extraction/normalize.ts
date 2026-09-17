import { normalizeMemoryText } from "#store/contentHash";

export const wordCount = (text: string) =>
  normalizeMemoryText(text).split(" ").filter(Boolean).length;
