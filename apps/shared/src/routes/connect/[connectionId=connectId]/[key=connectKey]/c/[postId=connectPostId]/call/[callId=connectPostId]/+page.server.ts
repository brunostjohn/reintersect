import type { PageServerLoad } from "./$types";
import { loadConnectCallPage } from "$lib/server/connectCallPage";

export const load: PageServerLoad = () => loadConnectCallPage();
