const SAFE_LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:"]);

export const isSafeLinkHref = (href: string) =>
  URL.canParse(href.trim()) && SAFE_LINK_PROTOCOLS.has(new URL(href.trim()).protocol);
