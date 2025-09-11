import { SessionContext } from "@/zero";
import { createPostServerMutators } from "./post";
import { createReactionServerMutators } from "./reaction";

export const createServerMutators = (session: SessionContext) => ({
  ...createPostServerMutators(session),
  ...createReactionServerMutators(session),
});
