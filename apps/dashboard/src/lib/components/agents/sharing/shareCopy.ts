import { m } from "@reintersect/copy/messages";

export const shareSurfaceDescription = (isOwner: boolean) =>
  isOwner ? m.agents_share_description_owner() : m.agents_share_description_participant();
