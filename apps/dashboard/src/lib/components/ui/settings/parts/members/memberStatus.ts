import type { MemberStatusColumns, MemberStatusSource } from "./types";

export const memberStatusOf = (member: MemberStatusColumns) =>
  ({
    customStatusEmoji: member.customStatusEmoji ?? null,
    customStatusText: member.customStatusText ?? null,
    customStatusUntil: member.customStatusUntil ?? null,
    inCallSince: member.inCallSince ?? null,
  }) satisfies MemberStatusSource;
