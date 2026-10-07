import type { PageLoad } from "./$types";
import { Option } from "effect";
import { CHAT_INSTALL_PARAM } from "$lib/analytics/bearerUrls";

export const load: PageLoad = ({ params, url }) => ({
  token: params.token,
  installNonce: Option.fromNullable(url.searchParams.get(CHAT_INSTALL_PARAM)),
});
