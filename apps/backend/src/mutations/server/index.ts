import { defineMutators } from "@reintersect/database/zero";
import { mutators as clientMutators } from "@/zero";
import { commentServerMutators } from "./comment";
import { commentReactionServerMutators } from "./commentReaction";
import { memberServerMutators } from "./member";
import { messageServerMutators } from "./message";
import { messageReactionServerMutators } from "./messageReaction";
import { orgServerMutators } from "./org";
import { postServerMutators } from "./post";
import { postReactionServerMutators } from "./postReaction";
import { searchesServerMutators } from "./searches";
import { teamServerMutators } from "./team";
import { teamMemberServerMutators } from "./teamMember";

const __serverOverrides = {
  comment: commentServerMutators,
  commentReaction: commentReactionServerMutators,
  member: memberServerMutators,
  message: messageServerMutators,
  messageReaction: messageReactionServerMutators,
  org: orgServerMutators,
  post: postServerMutators,
  postReaction: postReactionServerMutators,
  searches: searchesServerMutators,
  team: teamServerMutators,
  teamMember: teamMemberServerMutators,
};

export const serverMutators = defineMutators(clientMutators, __serverOverrides);
export type ServerMutatorsUntouched = typeof __serverOverrides;
