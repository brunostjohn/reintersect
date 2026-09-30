import type { PageServerLoad } from "./$types";
import { SHARED_ISR_CONFIG } from "$lib/server/isr";
import { loadSharedRecapPage } from "$lib/server/recapPage";

export const config = SHARED_ISR_CONFIG;

export const load: PageServerLoad = ({ params }) => loadSharedRecapPage(params.id);
