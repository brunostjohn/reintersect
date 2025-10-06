import { SessionContext } from "..";
import {
  createMessageClientMutators,
  createPostClientMutators,
  createReactionClientMutators,
  createCommentClientMutators,
  createMemberClientMutators,
  createTeamClientMutators,
  createTeamMemberClientMutators,
  createOrgClientMutators,
  createNotificationsClientMutators,
  createSearchClientMutators,
} from "./client";

export const createClientMutators = (session: SessionContext) => ({
  ...createPostClientMutators(session),
  ...createReactionClientMutators(session),
  ...createMessageClientMutators(session),
  ...createCommentClientMutators(session),
  ...createMemberClientMutators(session),
  ...createTeamClientMutators(session),
  ...createTeamMemberClientMutators(session),
  ...createOrgClientMutators(session),
  ...createNotificationsClientMutators(session),
  ...createSearchClientMutators(session),
});
