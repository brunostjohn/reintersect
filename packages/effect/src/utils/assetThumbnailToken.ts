import { createHmac, timingSafeEqual } from "node:crypto";
import { Config, Redacted } from "effect";

export const ASSET_THUMBNAIL_TOKEN_VERSION = "v1";

export const AssetThumbnailSigningSecret = Config.redacted("ASSET_THUMBNAIL_SIGNING_SECRET");

export interface AssetThumbnailTokenOptions {
  readonly secret: Redacted.Redacted<string>;
  readonly fileUploadId: string;
}

export const assetThumbnailToken = ({ secret, fileUploadId }: AssetThumbnailTokenOptions) =>
  createHmac("sha256", Redacted.value(secret))
    .update(`${ASSET_THUMBNAIL_TOKEN_VERSION}:${fileUploadId}`)
    .digest("hex");

export interface VerifyAssetThumbnailTokenOptions extends AssetThumbnailTokenOptions {
  readonly token: string;
}

export const verifyAssetThumbnailToken = ({
  secret,
  fileUploadId,
  token,
}: VerifyAssetThumbnailTokenOptions) => {
  const expected = Buffer.from(assetThumbnailToken({ secret, fileUploadId }));
  const actual = Buffer.from(token);

  return expected.length === actual.length && timingSafeEqual(expected, actual);
};

export const assetThumbnailPath = (fileUploadId: string, token: string) =>
  `/asset/thumb/${encodeURIComponent(fileUploadId)}/${encodeURIComponent(token)}`;
