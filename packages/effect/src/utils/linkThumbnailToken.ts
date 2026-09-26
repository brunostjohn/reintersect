import { createHmac, timingSafeEqual } from "node:crypto";
import { Redacted } from "effect";

export const LINK_THUMBNAIL_TOKEN_VERSION = "link-v1";

export interface LinkThumbnailTokenOptions {
  readonly secret: Redacted.Redacted<string>;
  readonly webPageId: string;
}

export const linkThumbnailToken = ({ secret, webPageId }: LinkThumbnailTokenOptions) =>
  createHmac("sha256", Redacted.value(secret))
    .update(`${LINK_THUMBNAIL_TOKEN_VERSION}:${webPageId}`)
    .digest("hex");

export interface VerifyLinkThumbnailTokenOptions extends LinkThumbnailTokenOptions {
  readonly token: string;
}

export const verifyLinkThumbnailToken = ({
  secret,
  webPageId,
  token,
}: VerifyLinkThumbnailTokenOptions) => {
  const expected = Buffer.from(linkThumbnailToken({ secret, webPageId }));
  const actual = Buffer.from(token);

  return expected.length === actual.length && timingSafeEqual(expected, actual);
};

export const linkThumbnailPath = (webPageId: string, token: string) =>
  `/link/thumb/${encodeURIComponent(webPageId)}/${encodeURIComponent(token)}`;
