import type { PageLoad } from "./$types";
import {
  CONNECT_START_INVITE_PARAM,
  viewerStartFailureParam,
} from "@reintersect/connect-svelte/start";
import { Option } from "effect";

export const load: PageLoad = ({ params: { connectionId, key }, url }) => ({
  connectionId,
  key,
  inviteToken: url.searchParams.get(CONNECT_START_INVITE_PARAM),
  startFailure: Option.getOrNull(viewerStartFailureParam(url.searchParams)),
});
