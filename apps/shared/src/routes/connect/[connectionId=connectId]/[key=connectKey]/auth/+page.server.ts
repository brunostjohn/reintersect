import type { Config } from "@sveltejs/adapter-vercel";
import type { PageServerLoad } from "./$types";
import { CONNECT_VIEW_HANDOFF_PARAM } from "@reintersect/effect/schema/connectView";
import { redirect } from "@sveltejs/kit";
import { Option } from "effect";
import { viewerPageHeaders } from "$lib/connectViewer/status";
import { redeemViewerHandoff, viewerAuthPage } from "$lib/server/connectViewer";
import { runShared } from "$lib/server/runtime";

export const config = { isr: false } satisfies Config;

export const load: PageServerLoad = async ({ cookies, params, url, setHeaders }) => {
  const view = { connectionId: params.connectionId, key: params.key };
  const handoff = url.searchParams.get(CONNECT_VIEW_HANDOFF_PARAM);

  if (handoff !== null) {
    const destination = await runShared(redeemViewerHandoff({ cookies, view, handoff }));

    if (Option.isSome(destination)) redirect(303, destination.value);
  }

  const page = await runShared(viewerAuthPage({ cookies, view, searchParams: url.searchParams }));

  setHeaders(viewerPageHeaders(page.failure));

  return { ...view, ...page };
};
