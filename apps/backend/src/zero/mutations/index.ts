import { SessionContext } from "..";
import {
  createMessageClientMutators,
  createPostClientMutators,
  createReactionClientMutators,
  createCommentClientMutators,
} from "./client";

export const createClientMutators = (session: SessionContext) => ({
  ...createPostClientMutators(session),
  ...createReactionClientMutators(session),
  ...createMessageClientMutators(session),
  ...createCommentClientMutators(session),
});
