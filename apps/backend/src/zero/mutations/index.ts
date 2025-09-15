import { SessionContext } from "..";
import {
  createMessageClientMutators,
  createPostClientMutators,
  createReactionClientMutators,
  createCommentClientMutators,
  createTeamClientMutators,
  createTeamMemberClientMutators,
} from "./client";

export const createClientMutators = (session: SessionContext) => ({
  ...createPostClientMutators(session),
  ...createReactionClientMutators(session),
  ...createMessageClientMutators(session),
  ...createCommentClientMutators(session),
  ...createTeamClientMutators(session),
  ...createTeamMemberClientMutators(session),
});
