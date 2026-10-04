import type { ViewContext } from "./viewContext";
import { connectConversationPath, connectReplyPath } from "@reintersect/effect/schema";
import { Option } from "effect";

export interface ViewPathTarget {
  readonly postId: string;
  readonly replyId: string | null;
}

export interface ViewPathOptions {
  readonly context: ViewContext;
  readonly target: ViewPathTarget;
  readonly search?: string;
}

export const viewPath = ({ context, target, search = "" }: ViewPathOptions) => {
  const conversation = {
    connectionId: context.connectionId,
    key: context.key,
    postId: target.postId,
  };

  return Option.match(Option.fromNullable(target.replyId), {
    onNone: () => `${connectConversationPath(conversation)}${search}`,
    onSome: (replyId) => connectReplyPath({ ...conversation, replyId, search }),
  });
};
