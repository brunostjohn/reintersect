import type { PublicLink } from "@reintersect/database/generatedClient";
import type { PublicDecisionPayload } from "@reintersect/effect/types";
import { PrismaService } from "@reintersect/database";
import {
  PublicLinkNotShareableError,
  PublicLinkUnavailableError,
} from "@reintersect/effect/errors";
import { Effect, Option } from "effect";
import { loadViewResources } from "#connect/viewResources";
import { toViewConversationBase, VIEW_POST_SELECT } from "#connect/viewSummary";
import { conversationNotFound } from "#connect/viewVisibility";
import { DbError } from "#errors/index";
import { buildChatDecisionSnapshot } from "./chatDecision";
import { PUBLIC_POST_WHERE } from "./chatRows";
import { publicViewContext } from "./viewContext";
import { publicLinkMedia, withoutVideoPlayback } from "./viewMedia";

export interface BuildDecisionSnapshotOptions {
  readonly link: Pick<PublicLink, "postId">;
  readonly token: string;
}

export const buildDecisionSnapshot = Effect.fn("publicLinks.snapshot.decision")(function* ({
  link,
  token,
}: BuildDecisionSnapshotOptions) {
  const db = yield* PrismaService;

  const postId = yield* Option.fromNullable(link.postId).pipe(
    Effect.catchTag("NoSuchElementException", () => new PublicLinkUnavailableError()),
  );
  const context = yield* publicViewContext({
    kind: "decision",
    postId,
    includeReplies: false,
    token,
  });
  const post = yield* db.teamMessageBoardPost
    .findFirst({
      where: { id: postId, teamId: context.circle.id, ...PUBLIC_POST_WHERE },
      select: VIEW_POST_SELECT,
    })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to load the shared decision" })),
      Effect.andThen(Option.fromNullable),
      Effect.catchTag("NoSuchElementException", () => Effect.fail(conversationNotFound())),
    );

  if (post.fromChat) {
    return yield* buildChatDecisionSnapshot({
      postId,
      organizationId: context.circle.orgId,
      token,
    });
  }

  const base = yield* toViewConversationBase({
    post,
    context,
    lastActivityAt: post.createdAt,
    replyCount: 0,
  });
  const decision = yield* Option.fromNullable(base.decision).pipe(
    Effect.catchTag(
      "NoSuchElementException",
      () => new PublicLinkNotShareableError({ reason: "no_decision" }),
    ),
  );
  const resources = yield* loadViewResources({ context, items: [], decisionIds: [decision.id] });

  const payload = {
    decision: { ...decision, url: context.links.conversationUrl(post.id) },
    post: { title: base.title, author: base.author },
    resources: withoutVideoPlayback(resources),
  } satisfies PublicDecisionPayload;

  return { payload, media: publicLinkMedia([resources]) };
});
