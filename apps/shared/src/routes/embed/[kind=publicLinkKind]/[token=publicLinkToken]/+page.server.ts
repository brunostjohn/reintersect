import type { PageServerLoad } from "./$types";
import { SHARED_ISR_CONFIG } from "$lib/server/isr";
import { loadPublicLinkPage } from "$lib/server/publicLinkPage";

export const config = SHARED_ISR_CONFIG;

export const csr = false;

export const load: PageServerLoad = ({ params, url, setHeaders }) =>
  loadPublicLinkPage({ segment: params.kind, token: params.token, url, setHeaders });
