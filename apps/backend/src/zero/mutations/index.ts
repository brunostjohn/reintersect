import { SessionContext } from "..";
import {
  createMessageClientMutators,
  createPostClientMutators,
  createReactionClientMutators,
} from "./client";

export const createClientMutators = (session: SessionContext) => ({
  ...createPostClientMutators(session),
  ...createReactionClientMutators(session),
  ...createMessageClientMutators(session),
});
