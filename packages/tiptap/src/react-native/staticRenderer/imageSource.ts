import { isUrl } from "#isomorphic/nodes/utils.ts";

interface ResolveImageSourceOptions {
  readonly src: string | null;
  readonly title: string | null;
  readonly assetBaseUrl?: string;
  readonly assetHeaders?: Record<string, string>;
}

const isApiOrigin = (uri: string, assetBaseUrl: string) => {
  try {
    const api = new URL(assetBaseUrl);
    const image = new URL(uri);
    return (
      (api.protocol === "http:" || api.protocol === "https:") &&
      (image.protocol === "http:" || image.protocol === "https:") &&
      image.origin === api.origin
    );
  } catch {
    return false;
  }
};

export const resolveImageSource = ({
  src,
  title,
  assetBaseUrl,
  assetHeaders,
}: ResolveImageSourceOptions) => {
  if (!src) return undefined;

  const local = src.startsWith("blob:") || src.startsWith("file:") || src.startsWith("data:");
  const internalUri =
    assetBaseUrl && `${assetBaseUrl}/asset/image/${src}/${encodeURIComponent(title ?? "image")}`;
  const uri = local || isUrl(src) ? src : internalUri;
  if (!uri) return undefined;

  return assetBaseUrl && assetHeaders && isApiOrigin(uri, assetBaseUrl)
    ? { uri, headers: assetHeaders }
    : { uri };
};
