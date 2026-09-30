import type { PageLoad } from "./$types";

export const load: PageLoad = ({ params: { id, slug, callId } }) => ({
  postId: id,
  teamSlug: slug,
  callId,
});
