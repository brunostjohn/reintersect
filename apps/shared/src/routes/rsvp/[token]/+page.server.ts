import type { Actions, PageServerLoad } from "./$types";
import { SHARED_ISR_CONFIG } from "$lib/server/isr";
import { loadSharedRsvpPage, recordSharedRsvpAnswer } from "$lib/server/rsvpPage";

export const config = SHARED_ISR_CONFIG;

export const load = (({ params }) => loadSharedRsvpPage(params.token)) satisfies PageServerLoad;

export const actions = {
  record: ({ params, request }) => recordSharedRsvpAnswer(params.token, request),
} satisfies Actions;
