import type { PageServerLoad } from "./$types";
import { loadEmbedImages } from "$lib/server/embedImages";
import { SHARED_ISR_CONFIG } from "$lib/server/isr";
import { loadPublicLinkPage } from "$lib/server/publicLinkPage";
import { runShared } from "$lib/server/runtime";

export const config = SHARED_ISR_CONFIG;

export const csr = false;

export const load: PageServerLoad = async ({ params, url, setHeaders }) => {
  const page = await loadPublicLinkPage({
    segment: params.kind,
    token: params.token,
    url,
    setHeaders,
  });

  return { ...page, loadedImages: await runShared(loadEmbedImages(page.state)) };
};
