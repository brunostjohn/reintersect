import type { PageLoad } from "./$types";
import { Option } from "effect";
import { SLACK_INSTALL_PARAM } from "$lib/analytics/bearerUrls";

export const load: PageLoad = ({ params, url }) => ({
  token: params.token,
  installNonce: Option.fromNullable(url.searchParams.get(SLACK_INSTALL_PARAM)),
});
