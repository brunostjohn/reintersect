import type { Prisma } from "@reintersect/database/generatedClient";
import type { SharedPublicTarget } from "@reintersect/tiptap/server";
import type { JSONContent } from "@tiptap/core";
import { PrismaService } from "@reintersect/database";
import { getPublicLinkPermalink } from "@reintersect/effect/schema";
import { shareUrl } from "@reintersect/effect/utils";
import {
  referencedAgentIds,
  referencedConversationIds,
  referencedDecisionIds,
} from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Match, Option } from "effect";
import { DbError } from "#errors/index";
import { isLiveReferenceTarget, LIVE_LINK_SELECT } from "#publicLinks/liveness";

const PUBLIC_TARGET_SELECT = {
  ...LIVE_LINK_SELECT,
  postId: true,
  decisionId: true,
  agentConversationId: true,
} satisfies Prisma.PublicLinkSelect;

type PublicTargetRow = Prisma.PublicLinkGetPayload<{ select: typeof PUBLIC_TARGET_SELECT }>;

const targetKey = (link: PublicTargetRow) =>
  Match.value(link.kind).pipe(
    Match.withReturnType<Option.Option<string>>(),
    Match.whenOr("post", "chatConversation", () =>
      Option.map(Option.fromNullable(link.postId), (id) => `post:${id}`),
    ),
    Match.when("decision", () =>
      Option.map(Option.fromNullable(link.decisionId), (id) => `decision:${id}`),
    ),
    Match.when("agentChat", () =>
      Option.map(Option.fromNullable(link.agentConversationId), (id) => `agent:${id}`),
    ),
    Match.orElse(() => Option.none()),
  );

export interface LoadViewPublicTargetsOptions {
  readonly orgId: string;
  readonly documents: ReadonlyArray<JSONContent>;
}

export const loadViewPublicTargets = Effect.fn("connect.view.publicTargets")(function* ({
  orgId,
  documents,
}: LoadViewPublicTargetsOptions) {
  const db = yield* PrismaService;

  const postIds = referencedConversationIds(documents);
  const decisionIds = referencedDecisionIds(documents);
  const agentIds = referencedAgentIds(documents);

  if (
    !(
      Array.isNonEmptyReadonlyArray(postIds) ||
      Array.isNonEmptyReadonlyArray(decisionIds) ||
      Array.isNonEmptyReadonlyArray(agentIds)
    )
  ) {
    return HashMap.empty<string, SharedPublicTarget>();
  }

  const links = yield* db.publicLink
    .findMany({
      where: {
        organizationId: orgId,
        snapshot: { isNot: null },
        OR: [
          { kind: { in: ["post", "chatConversation"] }, postId: { in: postIds } },
          { kind: "decision", decisionId: { in: decisionIds } },
          { kind: "agentChat", agentConversationId: { in: agentIds } },
        ],
      },
      orderBy: { createdAt: "asc" },
      select: PUBLIC_TARGET_SELECT,
    })
    .pipe(
      Effect.mapError(() => new DbError({ message: "Failed to load the referenced public links" })),
    );
  const live = yield* Effect.filter(links, isLiveReferenceTarget, { concurrency: 4 });

  return HashMap.fromIterable(
    Array.filterMap(live, (link) =>
      Option.map(
        targetKey(link),
        (key) =>
          [
            key,
            {
              url: getPublicLinkPermalink({ origin: shareUrl, kind: link.kind, token: link.token }),
              title: link.title,
            } satisfies SharedPublicTarget,
          ] as const,
      ),
    ),
  );
});
