import type { ExecuteSystemEventData } from "@reintersect/effect/schema";
import { Effect } from "effect";
import { ExecuteBriefUnavailableError } from "./errors";
import { loadPostBrief } from "./postBrief";

export interface RenderExecuteBriefOptions {
  readonly conversationId: string;
  readonly owner: { readonly memberId: string; readonly orgId: string };
  readonly event: {
    readonly id: string;
    readonly actorId: string | null;
    readonly createdAt: Date;
  };
  readonly data: ExecuteSystemEventData;
}

export const renderExecuteBrief = Effect.fn("ai.execute.renderBrief")(function* ({
  conversationId,
  owner,
  event,
  data,
}: RenderExecuteBriefOptions) {
  yield* Effect.annotateCurrentSpan({
    "gen_ai.conversation.id": conversationId,
    "reintersect.post.id": data.postId,
  });

  return yield* loadPostBrief({
    owner,
    postId: data.postId,
    asOf: event.createdAt,
    focusReplyId: data.focusReplyId,
    note: data.note,
    requesterMemberId: event.actorId,
  }).pipe(
    Effect.catchTag("PostBriefUnavailableError", ({ postId, reason }) =>
      Effect.fail(new ExecuteBriefUnavailableError({ conversationId, postId, reason })),
    ),
  );
});
