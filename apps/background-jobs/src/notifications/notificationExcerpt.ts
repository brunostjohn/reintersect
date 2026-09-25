export const notificationExcerpt = (text: string, maxLength: number) => {
  const collapsed = text.replace(/\s+/g, " ").trim();
  if (collapsed.length <= maxLength) return collapsed;

  const cut = collapsed.slice(0, maxLength - 1);
  const wordBoundary = cut.lastIndexOf(" ");

  return `${(wordBoundary > 0 ? cut.slice(0, wordBoundary) : cut).trimEnd()}…`;
};
