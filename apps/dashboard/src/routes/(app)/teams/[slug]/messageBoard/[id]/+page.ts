import type { PageLoad } from "./$types";

export const load: PageLoad = async ({ params: { id, slug } }) => ({ postId: id, teamSlug: slug });
