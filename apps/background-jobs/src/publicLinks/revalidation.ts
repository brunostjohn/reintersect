import {
  getPublicLinkEmbedUrl,
  getPublicLinkPermalink,
  type PublicLinkPermalinkOptions,
} from "@reintersect/effect/schema/permalinkUrls";
import { publicPageRevalidationUrls } from "#lib/shareAppRevalidation";

export const publicLinkRevalidationUrls = (link: PublicLinkPermalinkOptions) =>
  [
    ...publicPageRevalidationUrls(getPublicLinkPermalink(link)),
    { kind: "embed", url: getPublicLinkEmbedUrl(link) },
  ] as const;
