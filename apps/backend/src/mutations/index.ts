import { defineMutators } from "@reintersect/database/zero";
import {
  commentClientMutators,
  commentReactionClientMutators,
  memberClientMutators,
  messageClientMutators,
  messageReactionClientMutators,
  notificationsClientMutators,
  orgClientMutators,
  postClientMutators,
  postReactionClientMutators,
  searchesClientMutators,
  teamClientMutators,
  teamMemberClientMutators,
} from "@/mutations/client";

const __clientMutators = {
  comment: commentClientMutators,
  commentReaction: commentReactionClientMutators,
  member: memberClientMutators,
  message: messageClientMutators,
  messageReaction: messageReactionClientMutators,
  notifications: notificationsClientMutators,
  org: orgClientMutators,
  post: postClientMutators,
  postReaction: postReactionClientMutators,
  searches: searchesClientMutators,
  team: teamClientMutators,
  teamMember: teamMemberClientMutators,
};

export type ClientMutatorsUntouched = typeof __clientMutators;
// export type { ServerMutatorsUntouched } from "@/mutations/server";

export const clientMutators = defineMutators(__clientMutators);
