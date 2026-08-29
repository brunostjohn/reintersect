export const promptContextValue = (value: string) => {
  const normalized = Array.from(value, (character) => {
    const codePoint = character.codePointAt(0) ?? 0;

    return codePoint < 32 || (codePoint >= 127 && codePoint <= 159) ? " " : character;
  }).join("");

  return normalized
    .replaceAll(/\s+/g, " ")
    .trim()
    .slice(0, 200)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
};
