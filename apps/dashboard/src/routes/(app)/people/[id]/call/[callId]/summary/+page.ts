import type { PageLoad } from "./$types";
import { readRecapParams } from "$lib/components/calls/recap/recapLinks";

export const load: PageLoad = ({ params: { id, callId }, url }) => ({
  partnerMemberId: id,
  callId,
  ...readRecapParams(url),
});
