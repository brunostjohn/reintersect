export const toAppPath = (url: string | null | undefined, origin: string) => {
  if (!url) return "/";

  try {
    const parsed = new URL(url, origin);
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return "/";
  }
};
