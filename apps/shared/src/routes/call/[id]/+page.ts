import type { PageLoad } from "./$types";
import { SHARED_STATUS_HEADER } from "$lib/constants";
import { recapChromeQueryOptions, recapStateStatus } from "$lib/recapChrome";
import { backendUrlFor } from "$lib/serviceOrigins";

const HTTP_OK = 200;

export const load: PageLoad = async ({ data, fetch, parent, params, url, setHeaders }) => {
  const { queryClient } = await parent();

  const backendUrl = backendUrlFor(url);
  const state = await queryClient.fetchQuery(
    recapChromeQueryOptions({ backendUrl, token: params.id, fetch }),
  );
  const status = recapStateStatus(state);

  if (status !== HTTP_OK) setHeaders({ [SHARED_STATUS_HEADER]: String(status) });

  return { ...data, backendUrl };
};
