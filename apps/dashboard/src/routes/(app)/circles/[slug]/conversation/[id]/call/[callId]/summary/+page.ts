import type { PageLoad } from "./$types";
import { readRecapParams } from "$lib/components/calls/recap/recapLinks";

export const load: PageLoad = ({ params: { id, slug, callId }, url }) => ({
  postId: id,
  teamSlug: slug,
  callId,
  ...readRecapParams(url),
});
