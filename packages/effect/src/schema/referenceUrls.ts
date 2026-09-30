import { Array, Option } from "effect";
import { parseLinkUrl } from "#links/index";
import { connectorLinkOfTarget, parseConnectorResourceUrl } from "./connectorReferences";
import {
  isPublicRecapOrigin,
  isReintersectAppUrl,
  parseReintersectReferenceUrl,
  parseWebReferenceUrl,
  type ReintersectReferenceUrlOptions,
} from "./externalReferences";

export const REINTERSECT_ASSET_HOSTS: ReadonlyArray<RegExp> = [
  /^api\.reintersect\.com$/u,
  /^[a-z0-9-]+\.api-internal\.corp\.reintersect\.com$/u,
  /^(?:apollo|aphrodite)\.cdn\.reintersect\.com$/u,
  /^[a-z0-9-]+\.(?:apollo|aphrodite)\.cdn-internal\.corp\.reintersect\.com$/u,
];

export const MEDIA_PATH_EXTENSIONS: ReadonlyArray<string> = [
  "png",
  "jpg",
  "jpeg",
  "gif",
  "webp",
  "avif",
  "svg",
  "mp4",
  "mov",
  "webm",
  "mp3",
  "wav",
  "m4a",
];

export type ReferenceUrlSkipReason =
  | "protocol"
  | "app_other"
  | "share_host"
  | "asset_host"
  | "media";

export interface ReferenceUrlOptions extends ReintersectReferenceUrlOptions {
  readonly shareOrigins?: ReadonlyArray<string>;
}

const isAssetHost = (hostname: string) =>
  Array.some(REINTERSECT_ASSET_HOSTS, (host) => host.test(hostname));

const isMediaPath = (pathname: string) => {
  const name = pathname.slice(pathname.lastIndexOf("/") + 1);
  const dot = name.lastIndexOf(".");

  return dot > 0 && MEDIA_PATH_EXTENSIONS.includes(name.slice(dot + 1).toLowerCase());
};

const skip = (reason: ReferenceUrlSkipReason) => ({ _tag: "skip", reason }) as const;

export const classifyReferenceUrl = (url: string, options: ReferenceUrlOptions = {}) => {
  const provider = parseConnectorResourceUrl(url);
  if (Option.isSome(provider)) return { _tag: "provider", link: provider.value } as const;

  const parsed = Option.getOrUndefined(parseLinkUrl(url));
  if (!parsed) return skip("protocol");

  const reintersect = parseReintersectReferenceUrl(url, options);
  if (reintersect)
    return { _tag: "reintersect", link: connectorLinkOfTarget(reintersect) } as const;
  if (isReintersectAppUrl(parsed, options)) return skip("app_other");
  if (isPublicRecapOrigin(parsed, { extraOrigins: options.shareOrigins })) {
    return skip("share_host");
  }
  if (isAssetHost(parsed.hostname)) return skip("asset_host");
  if (isMediaPath(parsed.pathname)) return skip("media");

  const web = parseWebReferenceUrl(url);

  return web ? ({ _tag: "web", link: connectorLinkOfTarget(web) } as const) : skip("protocol");
};

export type ReferenceUrlClassification = ReturnType<typeof classifyReferenceUrl>;
