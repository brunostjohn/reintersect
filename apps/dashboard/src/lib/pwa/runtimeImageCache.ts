import { type RuntimeLocation, resolveServiceOrigin } from "$lib/serviceOrigins";

interface RuntimeImageRouteMatchOptions {
  request: Pick<Request, "destination">;
  url: URL;
}

interface ResolveServiceWorkerApiOriginOptions {
  deploymentEnvironment: string;
  isPlaywright: boolean;
  location: RuntimeLocation;
}

export const APOLLO_IMAGE_CACHE_NAME = "reintersect-apollo-images";
export const BACKEND_ASSET_CACHE_NAME = "reintersect-backend-assets";
export const BACKEND_PREVIEW_CACHE_NAME = "reintersect-backend-previews";
export const GENERATED_BANNER_CACHE_NAME = "reintersect-generated-banners";

export const isGeneratedBannerRequest = ({ request, url }: RuntimeImageRouteMatchOptions) =>
  request.destination === "image" && url.origin === "https://avatar.vercel.sh";

export const TOOLKIT_LOGO_CACHE_NAME = "reintersect-toolkit-logos";

const apolloDeploymentEnvironment = import.meta.env.APP_DEPLOYMENT_ENV as string;
const apolloSubdomain =
  apolloDeploymentEnvironment === "undeployed" ? "local-dev" : apolloDeploymentEnvironment;

export const APOLLO_IMAGE_ORIGIN =
  apolloDeploymentEnvironment === "production"
    ? "https://apollo.cdn.reintersect.com"
    : `https://${apolloSubdomain}.apollo.cdn-internal.corp.reintersect.com`;

export const isApolloImageRequest = ({ request, url }: RuntimeImageRouteMatchOptions) =>
  request.destination === "image" && url.origin === APOLLO_IMAGE_ORIGIN;

interface BackendAssetRouteMatchOptions extends RuntimeImageRouteMatchOptions {
  apiOrigin: string;
}

const isApiImageRequest = (
  { request, url, apiOrigin }: BackendAssetRouteMatchOptions,
  path: "/asset/image/" | "/asset/banner/" | "/link/image/" | "/link/favicon/" | "/toolkit-logo/",
) => {
  const apiUrl = new URL(apiOrigin);
  const basePath = apiUrl.pathname.replace(/\/$/u, "");

  return (
    request.destination === "image" &&
    url.origin === apiUrl.origin &&
    url.pathname.startsWith(`${basePath}${path}`)
  );
};

export const isBackendAssetImageRequest = (options: BackendAssetRouteMatchOptions) =>
  isApiImageRequest(options, "/asset/image/") ||
  isApiImageRequest(options, "/asset/banner/") ||
  isApiImageRequest(options, "/link/image/") ||
  isApiImageRequest(options, "/link/favicon/");

export const isAttachmentImageRequest = (options: BackendAssetRouteMatchOptions) =>
  isApiImageRequest(options, "/asset/image/");

export const isToolkitLogoRequest = (options: BackendAssetRouteMatchOptions) =>
  isApiImageRequest(options, "/toolkit-logo/");

/** Asks the backend for the presigned URL as JSON instead of the 302. */
export const toAssetPresignUrl = (url: string) => {
  const presign = new URL(url);
  presign.searchParams.set("redirect", "false");
  return presign.toString();
};

interface AssetPresign {
  pending?: boolean;
}

export const isCacheablePresign = ({ pending }: AssetPresign) => pending !== true;

export const resolveServiceWorkerApiOrigin = ({
  deploymentEnvironment,
  isPlaywright,
  location,
}: ResolveServiceWorkerApiOriginOptions) => {
  if (isPlaywright) return `http://${location.hostname || "localhost"}:3007`;
  return resolveServiceOrigin({ deploymentEnvironment, location, service: "api" });
};

export const isCacheableRuntimeImageResponse = (response: Pick<Response, "status">) =>
  response.status === 200;

export const runtimeImageResponsePlugin = {
  // Refetch in cors mode so the CDN's real status is visible (the apollo R2
  // buckets send Access-Control-Allow-Origin: *); a no-cors image response
  // would hide a 404/500 behind an opaque status 0 and get cached. no-cache
  // forces a conditional revalidation past the browser HTTP cache, whose
  // entries can predate the bucket CORS policy and lack the header — the
  // 304 re-grafts fresh headers without re-downloading the bytes.
  requestWillFetch: async ({ request }: { request: Request }) =>
    new Request(request.url, { mode: "cors", cache: "no-cache" }),
  cacheWillUpdate: async ({ response }: { response: Response }) =>
    isCacheableRuntimeImageResponse(response) ? response : null,
};

export const toolkitLogoResponsePlugin = {
  requestWillFetch: async ({ request }: { request: Request }) =>
    new Request(request.url, { mode: "cors" }),
  cacheWillUpdate: async ({ response }: { response: Response }) =>
    isCacheableRuntimeImageResponse(response) ? response : null,
};
