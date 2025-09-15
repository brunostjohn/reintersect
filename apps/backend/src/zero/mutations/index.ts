import { SessionContext } from "..";
import {
  createMessageClientMutators,
  createPostClientMutators,
  createReactionClientMutators,
  createCommentClientMutators,
  createMemberClientMutators,
} from "./client";

export const createClientMutators = (session: SessionContext) => ({
  ...createPostClientMutators(session),
  ...createReactionClientMutators(session),
  ...createMessageClientMutators(session),
  ...createCommentClientMutators(session),
  ...createMemberClientMutators(session),
});
