import type { ExternalReferenceTarget } from "@reintersect/effect/schema";
import { parseLinkUrl } from "@reintersect/effect/links";
import {
  isReintersectAppUrl,
  parseExternalReferenceUrl as parseConnectorTarget,
  parseReintersectReferenceUrl,
} from "@reintersect/effect/schema/externalReferences";
import { parseReferenceUrl } from "@reintersect/tiptap/isomorphic";
import { Option } from "effect";
import { referenceTargetOfAttrs } from "#svelte/nodes/externalReference/targets.ts";

export interface ParseReferencePasteOptions {
  readonly appOrigins: ReadonlyArray<string>;
  readonly parseAppUrl: ((url: URL) => ExternalReferenceTarget | undefined) | undefined;
}

const REFERENCE_NODE_SELECTOR =
  '[data-type="externalReference"], [data-type="referenceBlock"], [data-type="mention"]';

const pastedHtmlHolds = (html: string, text: string) => {
  if (typeof DOMParser === "undefined") return false;

  const { body } = new DOMParser().parseFromString(html, "text/html");
  const anchors = body.querySelectorAll("a[href]");
  if (body.querySelector(REFERENCE_NODE_SELECTOR)) return false;
  if (anchors.length > 1) return false;
  if (anchors.length === 1 && anchors.item(0).textContent?.trim() !== text) return false;

  return body.textContent?.trim() === text;
};

const pastedHref = (event: ClipboardEvent) => {
  const text = (event.clipboardData?.getData("text/plain") ?? "").trim();
  if (text === "" || /\s/u.test(text)) return;

  const html = event.clipboardData?.getData("text/html") ?? "";

  return html === "" || pastedHtmlHolds(html, text) ? text : undefined;
};

const appTargetOf = (url: URL, { appOrigins, parseAppUrl }: ParseReferencePasteOptions) =>
  parseAppUrl
    ? parseAppUrl(url)
    : parseReintersectReferenceUrl(url.href, { extraOrigins: appOrigins });

export const parseReferencePaste = (event: ClipboardEvent, options: ParseReferencePasteOptions) => {
  const href = pastedHref(event);
  const url = href === undefined ? undefined : Option.getOrUndefined(parseLinkUrl(href));
  if (!(href && url)) return;

  const attrs = parseReferenceUrl(href, { appOrigins: options.appOrigins });
  const isAppUrl = isReintersectAppUrl(url, { extraOrigins: options.appOrigins });
  const connectorTarget = attrs ? referenceTargetOfAttrs(attrs) : parseConnectorTarget(href);
  const target = isAppUrl ? appTargetOf(url, options) : connectorTarget;

  return target ? { href, attrs, target } : undefined;
};
