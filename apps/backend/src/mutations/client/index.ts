/// <reference types="@reintersect/effect" />

import { defineMutators } from "@reintersect/database/zero";
import { commentClientMutators } from "@/mutations/client/comment";
import { commentReactionClientMutators } from "@/mutations/client/commentReaction";
import { memberClientMutators } from "@/mutations/client/member";
import { messageClientMutators } from "@/mutations/client/message";
import { messageReactionClientMutators } from "@/mutations/client/messageReaction";
import { notificationsClientMutators } from "@/mutations/client/notifications";
import { orgClientMutators } from "@/mutations/client/org";
import { postClientMutators } from "@/mutations/client/post";
import { postReactionClientMutators } from "@/mutations/client/postReaction";
import { searchesClientMutators } from "@/mutations/client/searches";
import { teamClientMutators } from "@/mutations/client/team";
import { teamMemberClientMutators } from "@/mutations/client/teamMember";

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

export const clientMutators = defineMutators(__clientMutators);
