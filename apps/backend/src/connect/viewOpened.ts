import type { ConnectViewOpened } from "@reintersect/effect/schema";
import type { ConnectViewTarget } from "./viewContext";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService } from "@reintersect/effect/services";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Effect, Match, Option } from "effect";
import { DbError } from "#errors/index";
import { findViewCallRef } from "./viewCallRefs";
import { loadViewContext } from "./viewContext";
import { conversationNotFound, visiblePostsWhere } from "./viewVisibility";

export interface RecordViewOpenedOptions extends ConnectViewTarget {
  readonly opened: ConnectViewOpened;
}

export const recordViewOpened = Effect.fn("connect.view.opened")(function* ({
  opened,
  ...target
}: RecordViewOpenedOptions) {
  const db = yield* PrismaService;
  const analytics = yield* AnalyticsService;

  const context = yield* loadViewContext({ ...target, budget: "opened" });

  yield* Match.value(opened).pipe(
    Match.discriminatorsExhaustive("kind")({
      circle: () => Effect.void,
      conversation: ({ postId }) =>
        db.teamMessageBoardPost
          .findFirst({
            where: { id: postId, ...visiblePostsWhere(context.visibility) },
            select: { id: true },
          })
          .pipe(
            Effect.mapError(
              () => new DbError({ message: "Failed to load the shared conversation" }),
            ),
            Effect.andThen(Option.fromNullable),
            Effect.catchTag("NoSuchElementException", () => Effect.fail(conversationNotFound())),
            Effect.asVoid,
          ),
      call: ({ postId, callId }) =>
        findViewCallRef({ visibility: context.visibility, postId, callId }).pipe(Effect.asVoid),
    }),
  );
  yield* analytics
    .forSubject({ userId: `connect-view:${hashSecret(context.key)}`, orgId: context.circle.orgId })
    .capture("connect_view_opened", {
      target_connection_id: context.connectionId,
      kind: opened.kind,
      ...Option.match(Option.fromNullable(opened.openedFrom), {
        onNone: () => ({}),
        onSome: (from) => ({ opened_from: from }),
      }),
    });
});
