import { SessionContext } from "..";
import { createPostClientMutators } from "./client";

export const createClientMutators = (session: SessionContext) => ({
  ...createPostClientMutators(session),
});
