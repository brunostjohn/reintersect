import type { ReintersectAppIconContentType } from "@reintersect/api/apps";

interface AppCodeIconKeyOptions {
  readonly appId: string;
  readonly sha256: string;
  readonly contentType: ReintersectAppIconContentType;
}

const ICON_EXTENSIONS = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
  "image/avif": "avif",
} as const satisfies Record<ReintersectAppIconContentType, string>;

const CODE_ICON_KEY = /^appIcons\/([^/]+)\/code\/[0-9a-f]{64}\.(?:png|jpg|gif|webp|avif)$/u;

export const appCodeIconKey = ({ appId, sha256, contentType }: AppCodeIconKeyOptions) =>
  `appIcons/${appId}/code/${sha256}.${ICON_EXTENSIONS[contentType]}`;

export const isAppCodeIconKey = (key: string) => CODE_ICON_KEY.test(key);

export const isAppCodeIconKeyOf = (appId: string) => (key: string) =>
  CODE_ICON_KEY.exec(key)?.[1] === appId;
