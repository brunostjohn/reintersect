import { SessionContext } from "..";
import { createPostClientMutators, createReactionClientMutators } from "./client";

export const createClientMutators = (session: SessionContext) => ({
  ...createPostClientMutators(session),
  ...createReactionClientMutators(session),
});
