import type { PageLoad } from "./$types";
import { arrivedFromJoinLanding } from "@reintersect/connect-svelte/join";

export const load: PageLoad = ({ params, url }) => ({
  token: params.token,
  fromLanding: arrivedFromJoinLanding(url),
});
