import type { ActorIdentity } from "@/components/chat/model/actorIdentityTypes";

export const profileMemberId = (identity: ActorIdentity) =>
  identity.kind === "member" && identity.user !== null ? identity.avatarId : null;
