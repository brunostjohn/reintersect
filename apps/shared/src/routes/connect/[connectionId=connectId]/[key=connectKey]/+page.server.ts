import type { Actions } from "./$types";
import { redirect } from "@sveltejs/kit";
import { viewerStartRedirect } from "$lib/server/connectViewer";
import { runShared } from "$lib/server/runtime";

export const actions = {
  start: async ({ cookies, params }) =>
    redirect(
      303,
      await runShared(
        viewerStartRedirect({
          cookies,
          view: { connectionId: params.connectionId, key: params.key },
        }),
      ),
    ),
} satisfies Actions;
