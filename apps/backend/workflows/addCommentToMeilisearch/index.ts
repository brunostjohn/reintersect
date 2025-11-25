import { addComment, findComment } from "./steps";

export async function addCommentToMeilisearch(commentId: string) {
  "use workflow";

  const comment = await findComment(commentId);

  await addComment(commentId, comment);
}
