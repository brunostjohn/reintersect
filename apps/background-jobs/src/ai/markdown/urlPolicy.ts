const ALLOWED_HREF_PROTOCOLS = new Set(["https:", "mailto:"]);

export const isAllowedAgentHref = (href: string) => {
  try {
    return ALLOWED_HREF_PROTOCOLS.has(new URL(href).protocol);
  } catch {
    return false;
  }
};
