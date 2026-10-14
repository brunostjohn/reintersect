import { PrismaService } from "@reintersect/database";
import { Effect } from "effect";

export const isChatConversation = Effect.fn("connect.messages.isChatConversation")(function* (
  postId: string,
) {
  const db = yield* PrismaService;

  const post = yield* db.teamMessageBoardPost.findUnique({
    where: { id: postId },
    select: { fromChat: true },
  });

  return post?.fromChat === true;
});
