import type { ImageVariantFormat } from "#imageVariants/index";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { Array, Record } from "effect";

const CONNECT_SECRET_BYTES = 32;

export const mintConnectToken = () => randomBytes(CONNECT_SECRET_BYTES).toString("base64url");

const hmacKey = (nonce: string, data: string) =>
  createHmac("sha256", nonce).update(data).digest("base64url");

export const constantTimeEquals = (expected: string, actual: string) => {
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(actual);

  return (
    expectedBuffer.length === actualBuffer.length && timingSafeEqual(expectedBuffer, actualBuffer)
  );
};

export interface ConnectKeyOptions {
  readonly nonce: string;
  readonly connectionId: string;
}

export const deriveConnectKey = ({ nonce, connectionId }: ConnectKeyOptions) =>
  hmacKey(nonce, connectionId);

export interface VerifyConnectKeyOptions extends ConnectKeyOptions {
  readonly key: string;
}

export const verifyConnectKey = ({ nonce, connectionId, key }: VerifyConnectKeyOptions) =>
  constantTimeEquals(deriveConnectKey({ nonce, connectionId }), key);

export interface AvatarKeyOptions {
  readonly nonce: string;
  readonly actorId: string;
}

export const deriveAvatarKey = ({ nonce, actorId }: AvatarKeyOptions) =>
  hmacKey(nonce, `avatar:${actorId}`);

export interface VerifyAvatarKeyOptions extends AvatarKeyOptions {
  readonly key: string;
}

export const verifyAvatarKey = ({ nonce, actorId, key }: VerifyAvatarKeyOptions) =>
  constantTimeEquals(deriveAvatarKey({ nonce, actorId }), key);

export interface ConnectAvatarPathOptions {
  readonly actorId: string;
  readonly key: string;
}

export const connectAvatarPath = ({ actorId, key }: ConnectAvatarPathOptions) =>
  `/connect/avatar/${encodeURIComponent(actorId)}/${encodeURIComponent(key)}`;

export interface ConnectAvatarUrlOptions extends ConnectAvatarPathOptions {
  readonly backendUrl: string;
}

export const connectAvatarUrl = ({ backendUrl, ...path }: ConnectAvatarUrlOptions) =>
  new URL(connectAvatarPath(path), backendUrl).toString();

const joinSegments = (segments: ReadonlyArray<string>) =>
  Array.join(
    Array.map(segments, (segment) => encodeURIComponent(segment)),
    "/",
  );

export interface ViewAssetKeyOptions {
  readonly nonce: string;
  readonly fileId: string;
}

export const deriveViewAssetKey = ({ nonce, fileId }: ViewAssetKeyOptions) =>
  hmacKey(nonce, `asset:${fileId}`);

export interface VerifyViewAssetKeyOptions extends ViewAssetKeyOptions {
  readonly key: string;
}

export const verifyViewAssetKey = ({ key, ...options }: VerifyViewAssetKeyOptions) =>
  constantTimeEquals(deriveViewAssetKey(options), key);

export interface ViewAssetPathOptions {
  readonly connectionId: string;
  readonly linkNonce: string;
  readonly fileId: string;
}

export const viewAssetPath = ({ connectionId, linkNonce, fileId }: ViewAssetPathOptions) => {
  const key = deriveViewAssetKey({ nonce: linkNonce, fileId });

  return `/connect/asset/${joinSegments([connectionId, key, fileId])}`;
};

export type ViewItemMediaKind = "screen-studio" | "link-image";

export interface ViewItemMediaKeyOptions {
  readonly nonce: string;
  readonly kind: ViewItemMediaKind;
  readonly itemId: string;
  readonly mediaId: string;
}

export const deriveViewItemMediaKey = ({ nonce, kind, itemId, mediaId }: ViewItemMediaKeyOptions) =>
  hmacKey(nonce, `${kind}:${itemId}:${mediaId}`);

export interface VerifyViewItemMediaKeyOptions extends ViewItemMediaKeyOptions {
  readonly key: string;
}

export const verifyViewItemMediaKey = ({ key, ...options }: VerifyViewItemMediaKeyOptions) =>
  constantTimeEquals(deriveViewItemMediaKey(options), key);

export interface ViewItemMediaPathOptions extends Omit<ViewItemMediaKeyOptions, "nonce"> {
  readonly connectionId: string;
  readonly linkNonce: string;
}

export const viewItemMediaPath = ({
  connectionId,
  linkNonce,
  kind,
  itemId,
  mediaId,
}: ViewItemMediaPathOptions) => {
  const key = deriveViewItemMediaKey({ nonce: linkNonce, kind, itemId, mediaId });

  return `/connect/${kind}/${joinSegments([connectionId, key, itemId, mediaId])}`;
};

const withSearch = (path: string, params: Record.ReadonlyRecord<string, string>) =>
  `${path}?${new URLSearchParams(Record.toEntries(params)).toString()}`;

export interface ViewAssetVariantPathOptions {
  readonly base: string;
  readonly width: number;
  readonly format: ImageVariantFormat;
}

export const viewAssetVariantPath = ({ base, width, format }: ViewAssetVariantPathOptions) =>
  withSearch(base, { w: String(width), f: format });

export const viewAssetDownloadPath = (base: string) => withSearch(base, { download: "1" });
