import type { Prisma } from "@reintersect/database";

export const PUBLISHED_COMMENT = {
  uploadStaged: false,
} as const satisfies Prisma.TeamMessageBoardPostCommentWhereInput;

export const PUBLISHED_DM = {
  uploadStaged: false,
} as const satisfies Prisma.MemberChatMessageWhereInput;
