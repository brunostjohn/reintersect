const ALLOWED_HREF_PROTOCOLS = new Set(["https:", "mailto:"]);

export interface AgentHrefPolicyOptions {
  allowedHttpOrigin?: string;
}

export const isAllowedAgentHref = (
  href: string,
  { allowedHttpOrigin }: AgentHrefPolicyOptions = {},
) => {
  try {
    const url = new URL(href);

    if (ALLOWED_HREF_PROTOCOLS.has(url.protocol)) return true;
    if (url.protocol !== "http:" || allowedHttpOrigin === undefined) return false;

    return url.origin === allowedHttpOrigin;
  } catch {
    return false;
  }
};
