import { SessionContext } from "@/zero";
import { createPostServerMutators } from "./post";

export const createServerMutators = (session: SessionContext) => ({
  ...createPostServerMutators(session),
});
