import { defineMutators } from "@rocicorp/zero";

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
} from "./client";

export const clientMutators = defineMutators({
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
});
