import type { Mutators } from "@reintersect/zero";
import { defineMutators } from "@reintersect/database/zero";
import { clientMutators } from "@reintersect/zero/mutations";
import { commentServerMutators } from "#mutations/server/comment";
import { commentReactionServerMutators } from "#mutations/server/commentReaction";
import { decisionServerMutators } from "#mutations/server/decision";
import { memberServerMutators } from "#mutations/server/member";
import { messageServerMutators } from "#mutations/server/message";
import { messageReactionServerMutators } from "#mutations/server/messageReaction";
import { notificationsServerMutators } from "#mutations/server/notifications";
import { orgServerMutators } from "#mutations/server/org";
import { postServerMutators } from "#mutations/server/post";
import { postDraftServerMutators } from "#mutations/server/postDraft";
import { postReactionServerMutators } from "#mutations/server/postReaction";
import { searchesServerMutators } from "#mutations/server/searches";
import { teamServerMutators } from "#mutations/server/team";
import { teamMemberServerMutators } from "#mutations/server/teamMember";

const __serverOverrides = {
  comment: commentServerMutators,
  commentReaction: commentReactionServerMutators,
  decision: decisionServerMutators,
  member: memberServerMutators,
  message: messageServerMutators,
  messageReaction: messageReactionServerMutators,
  notifications: notificationsServerMutators,
  org: orgServerMutators,
  post: postServerMutators,
  postDraft: postDraftServerMutators,
  postReaction: postReactionServerMutators,
  searches: searchesServerMutators,
  team: teamServerMutators,
  teamMember: teamMemberServerMutators,
};

export const serverMutators: Mutators = defineMutators(clientMutators, __serverOverrides);
export type ServerMutatorsUntouched = typeof __serverOverrides;
