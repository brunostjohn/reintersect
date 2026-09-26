import { parseReferenceUrl } from "@reintersect/tiptap/isomorphic";

const REFERENCE_OWNER_SELECTOR =
  '[data-type="externalReference"], [data-type="referenceBlock"], [data-type="mention"], [data-agent-citation], [data-quote]';

const WEB_PROTOCOLS = new Set(["http:", "https:"]);

export const linkPreviewAttrs = (anchor: HTMLAnchorElement, appOrigins: ReadonlyArray<string>) => {
  if (!(anchor.hasAttribute("href") && WEB_PROTOCOLS.has(anchor.protocol))) return;
  if (anchor.classList.contains("notiptap") || anchor.closest(REFERENCE_OWNER_SELECTOR)) return;

  return parseReferenceUrl(anchor.href, { appOrigins });
};
