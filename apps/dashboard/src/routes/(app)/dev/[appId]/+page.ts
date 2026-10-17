import type { PageLoad } from "./$types";
import { PLAYGROUND_TAB_PARAM } from "$lib/components/apps/playground/playgroundTabs";

export const load: PageLoad = ({ params: { appId }, url }) => ({
  appId,
  versionId: url.searchParams.get("version") ?? undefined,
  tab: url.searchParams.get(PLAYGROUND_TAB_PARAM) ?? undefined,
});
