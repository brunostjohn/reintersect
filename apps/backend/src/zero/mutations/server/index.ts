import { SessionContext } from "@/zero";
import { createPostServerMutators } from "./post";
import { createReactionServerMutators } from "./reaction";
import { createMessageServerMutators } from "./message";
import { createCommentServerMutators } from "./comment";

export const createServerMutators = (session: SessionContext) => ({
  ...createPostServerMutators(session),
  ...createReactionServerMutators(session),
  ...createMessageServerMutators(session),
  ...createCommentServerMutators(session),
});
