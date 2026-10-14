import type { PageLoad } from "./$types";

export const load: PageLoad = ({ params: { id, callId } }) => ({
  partnerMemberId: id,
  callId,
});
