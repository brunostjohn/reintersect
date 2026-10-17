import type { MemberPresenceSource } from "@reintersect/zero/helpers";
import type { MemberStatusSource } from "./types";
import { memberPresence } from "@reintersect/zero/helpers";

export const memberStatusOf = (member: MemberPresenceSource) => {
  const { customStatusEmoji, customStatusText, customStatusUntil, inCallSince } =
    memberPresence(member);

  return {
    customStatusEmoji,
    customStatusText,
    customStatusUntil,
    inCallSince,
  } satisfies MemberStatusSource;
};
