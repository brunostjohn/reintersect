import type { JSONContent } from "@tiptap/core";
import type {
  CircleDraft,
  DmDraft,
  InvocationActor,
  InvocationInstall,
  InvocationPlacement,
  InvocationPosted,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  AppInvocationRejectedError,
  blockDefinitionOf,
  closeAppInvocationUpdates,
} from "@reintersect/effect/services";
import { documentNode, makeIntegrationBlockNode } from "@reintersect/tiptap/isomorphic";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Clock, Effect, Match, Option, Schema } from "effect";
import { appInstallActor } from "#apps/install/actor";
import { resolveAppReplyTarget } from "#public/apps/replyTarget";
import { invocationPlacement } from "./answer";
import { finishAnswerStream } from "./answerStream";
import { loadInstallOfInvocation } from "./install";
import { placePublicDraft } from "./placeDraft";

const missing = () => new AppInvocationRejectedError({ reason: "missing" });

interface ShareAppInvocationOptions {
  readonly actor: InvocationActor;
  readonly invocationId: string;
}

interface ShareDraftOptions {
  readonly placement: InvocationPlacement;
  readonly install: InvocationInstall;
  readonly content: JSONContent;
  readonly blockId: Option.Option<string>;
}

const draftShare = Effect.fn("appInvocations.draftShare")(function* ({
  placement,
  install,
  content,
  blockId,
}: ShareDraftOptions) {
  return yield* Match.value(placement).pipe(
    Match.discriminatorsExhaustive("kind")({
      circle: ({ request }) =>
        Effect.gen(function* () {
          const target = yield* resolveAppReplyTarget(install, request);
          const actor = yield* appInstallActor(install.installId);

          return {
            kind: "circle",
            target,
            actorId: actor.id,
            content,
            blockId,
          } satisfies CircleDraft;
        }),
      dm: ({ target }) =>
        Effect.succeed({ kind: "dm", target, content, blockId } satisfies DmDraft),
    }),
  );
});

export const shareAppInvocation = Effect.fn("appInvocations.share")(function* ({
  actor,
  invocationId,
}: ShareAppInvocationOptions) {
  const db = yield* PrismaService;

  const now = new Date(yield* Clock.currentTimeMillis);
  const invocation = yield* db.appInvocation.findFirst({
    where: {
      id: invocationId,
      organizationId: actor.orgId,
      invokerMemberId: actor.memberId,
      status: "Answered",
      visibility: "Private",
      dismissedAt: null,
      expiresAt: { gt: now },
    },
    select: {
      id: true,
      kind: true,
      name: true,
      installId: true,
      invokerMemberId: true,
      teamId: true,
      postId: true,
      partnerMemberId: true,
      targetCommentId: true,
      targetMessageId: true,
      privateContent: true,
      blocks: {
        where: { removedAt: null },
        take: 1,
        select: { id: true, appId: true, blockType: true, summary: true },
      },
    },
  });
  const found = yield* Option.fromNullable(invocation).pipe(Effect.orElseFail(missing));
  const install = yield* loadInstallOfInvocation(found.installId);
  const leading = yield* Option.match(Option.fromNullable(found.privateContent), {
    onNone: () => Effect.succeed(Array.empty<JSONContent>()),
    onSome: (stored) =>
      Schema.decodeUnknown(JsonContentSchema)(stored).pipe(
        Effect.orDie,
        Effect.map((decoded) => decoded.content ?? []),
      ),
  });
  const block = Array.head(found.blocks);
  const content = documentNode([
    ...leading,
    ...Option.match(block, {
      onNone: () => [],
      onSome: ({ id, appId, blockType, summary }) => [
        makeIntegrationBlockNode({
          blockId: id,
          appId,
          blockType,
          title: Option.match(blockDefinitionOf(install.manifest, blockType), {
            onNone: () => blockType,
            onSome: ({ title }) => title,
          }),
          summary,
        }),
      ],
    }),
  ]);
  const placement = yield* invocationPlacement(found);
  const draft = yield* draftShare({
    placement,
    install,
    content,
    blockId: Option.map(block, ({ id }) => id),
  }).pipe(
    Effect.catchTags({
      ReintersectApiConversationNotFoundError: () => Effect.fail(missing()),
      ReintersectApiReplyNotFoundError: () => Effect.fail(missing()),
      ReintersectAppCircleNotFoundError: () => Effect.fail(missing()),
    }),
  );
  const shared = yield* db.$transaction(
    Effect.gen(function* () {
      const placed = yield* placePublicDraft({ install, invocationId: found.id, draft });
      const posted: InvocationPosted = placed.posted;

      yield* db.appInvocation.update({
        where: { id: found.id },
        data: {
          resultCommentId: posted.resultCommentId ?? null,
          resultMessageId: posted.resultMessageId ?? null,
          visibility: "Public",
          privateContent: Prisma.DbNull,
          notice: Prisma.DbNull,
          expiresAt: null,
        },
      });
      yield* closeAppInvocationUpdates(found.id);

      return placed;
    }),
  );

  yield* shared.afterCommit;
  yield* finishAnswerStream({ invocationId: found.id, reason: "shared" });

  return {};
});
