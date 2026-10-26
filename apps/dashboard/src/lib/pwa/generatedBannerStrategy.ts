import { CacheableResponsePlugin } from "workbox-cacheable-response";
import { ExpirationPlugin } from "workbox-expiration";
import { registerRoute } from "workbox-routing";
import { CacheFirst } from "workbox-strategies";
import { GENERATED_BANNER_CACHE_NAME, isGeneratedBannerRequest } from "./runtimeImageCache";

export const registerGeneratedBannerCache = () => {
  const generatedBannerStrategy = new CacheFirst({
    cacheName: GENERATED_BANNER_CACHE_NAME,
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({
        maxEntries: 300,
        maxAgeSeconds: 24 * 60 * 60,
        purgeOnQuotaError: true,
      }),
    ],
  });
  registerRoute(isGeneratedBannerRequest, async ({ event, request }) => {
    const [response, completion] = generatedBannerStrategy.handleAll({ event, request });
    const result = await response;
    await completion.catch(() => undefined);
    return result;
  });
};
