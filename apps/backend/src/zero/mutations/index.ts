import { SessionContext } from "..";
import { createPostClientMutators, createPostServerMutators } from "./post";

export const createClientMutators = (session: SessionContext) => ({
  ...createPostClientMutators(session),
});

export const createServerMutators = (session: SessionContext) => ({
  ...createPostServerMutators(session),
});
