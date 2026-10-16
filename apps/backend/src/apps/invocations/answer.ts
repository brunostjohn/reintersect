import type { ReintersectDocument } from "@reintersect/api";
import type { AppInvocationAnswer } from "@reintersect/effect/services";
import type { JSONContent } from "@tiptap/core";
import type { AppDmMessageTarget, AppReplyTargetRequest } from "#public/apps/types";
import type {
  CircleDraft,
  DmDraft,
  InvocationInstall,
  InvocationPlacement,
  InvocationPosted,
  InvocationRow,
} from "./types";
import { PrismaService } from "@reintersect/database";
import { Prisma } from "@reintersect/database/generatedClient";
import {
  claimAppInvocation,
  failAppInvocation,
  insertIntegrationBlock,
  isAppPreviewTry,
  recordAppInvocationAnswer,
} from "@reintersect/effect/services";
import { documentNode, makeIntegrationBlockNode } from "@reintersect/tiptap/isomorphic";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Effect, Match, Option, Schema } from "effect";
import { appInstallActor } from "#apps/install/actor";
import { resolveAppReplyTarget } from "#public/apps/replyTarget";
import { prepareAppReplyDocument } from "#public/documents";
import { storedFailureReason } from "./failures";
import { blockPosted, placePublicDraft } from "./placeDraft";

type AnswerBlock = NonNullable<AppInvocationAnswer["block"]>;

interface AnswerOptions {
  readonly invocation: InvocationRow;
  readonly install: InvocationInstall;
}

interface PlaceOptions extends AnswerOptions {
  readonly leading: ReadonlyArray<JSONContent>;
  readonly block: Option.Option<AnswerBlock>;
}

interface BlockScope {
  readonly teamId: string | null;
  readonly postId: string | null;
}

const blockSource = ({ kind }: InvocationRow) => (kind === "Command" ? "Command" : "MessageAction");

export const preparedLeading = (document: ReintersectDocument, install: InvocationInstall) =>
  prepareAppReplyDocument(document, install).pipe(
    Effect.flatMap((prepared) =>
      Schema.decodeUnknown(JsonContentSchema)(prepared.document).pipe(Effect.orDie),
    ),
    Effect.map(({ content }) => content ?? []),
  );

export const invocationPlacement = Effect.fn("appInvocations.placement")(function* (
  invocation: InvocationRow,
) {
  const db = yield* PrismaService;

  if (invocation.partnerMemberId !== null) {
    return {
      kind: "dm",
      target: {
        fromMemberId: invocation.invokerMemberId,
        toMemberId: invocation.partnerMemberId,
        replyToMessageId: invocation.targetMessageId,
      },
    } satisfies InvocationPlacement;
  }

  const teamId = invocation.teamId ?? "";
  const target = yield* Effect.transposeMapOption(
    Option.fromNullable(invocation.targetCommentId),
    (id) =>
      db.teamMessageBoardPostComment.findUnique({
        where: { id },
        select: { id: true, repliesToId: true },
      }),
  );

  return Option.match(Option.flatMap(target, Option.fromNullable), {
    onSome: ({ id, repliesToId }) =>
      ({ kind: "circle", teamId, request: { replyTo: repliesToId ?? id } }) as const,
    onNone: () =>
      Option.match(Option.fromNullable(invocation.postId), {
        onSome: (conversationId) =>
          ({ kind: "circle", teamId, request: { conversationId } }) as const,
        onNone: () => ({ kind: "circle", teamId, request: { circleId: teamId } }) as const,
      }),
  });
});

const insertAnswerBlock = Effect.fn("appInvocations.insertBlock")(function* (
  { invocation, install, block }: PlaceOptions,
  { teamId, postId }: BlockScope,
) {
  return yield* Effect.transposeMapOption(block, ({ type, props }) =>
    insertIntegrationBlock({
      organizationId: install.workspaceId,
      installId: install.installId,
      blockType: type,
      props,
      teamId,
      target: {
        ...(teamId === null ? {} : { circleId: teamId }),
        ...(postId === null ? {} : { conversationId: postId }),
      },
      creatorMemberId: Option.some(invocation.invokerMemberId),
      insertSource: blockSource(invocation),
      requireInsertable: false,
    }),
  );
});

interface InsertedAnswerBlock {
  readonly id: string;
  readonly appId: string;
  readonly blockType: string;
  readonly title: string;
  readonly summary: string;
}

export const blockNodes = (inserted: Option.Option<InsertedAnswerBlock>) =>
  Option.match(inserted, {
    onNone: () => [],
    onSome: (block) => [
      makeIntegrationBlockNode({
        blockId: block.id,
        appId: block.appId,
        blockType: block.blockType,
        title: block.title,
        summary: block.summary,
      }),
    ],
  });

const draftInCircle = Effect.fn("appInvocations.draftInCircle")(function* (
  options: PlaceOptions,
  request: AppReplyTargetRequest,
) {
  const target = yield* resolveAppReplyTarget(options.install, request);
  const inserted = yield* insertAnswerBlock(options, target);
  const actor = yield* appInstallActor(options.install.installId);

  return {
    kind: "circle",
    target,
    actorId: actor.id,
    content: documentNode([...options.leading, ...blockNodes(inserted)]),
    blockId: Option.map(inserted, ({ id }) => id),
  } satisfies CircleDraft;
});

const draftInDm = Effect.fn("appInvocations.draftInDm")(function* (
  options: PlaceOptions,
  target: AppDmMessageTarget,
) {
  const inserted = yield* insertAnswerBlock(options, options.invocation);

  return {
    kind: "dm",
    target,
    content: documentNode([...options.leading, ...blockNodes(inserted)]),
    blockId: Option.map(inserted, ({ id }) => id),
  } satisfies DmDraft;
});

export const draftPublicAnswer = Effect.fn("appInvocations.draftPublic")(function* (
  options: PlaceOptions,
) {
  const placement = yield* invocationPlacement(options.invocation);

  return yield* Match.value(placement).pipe(
    Match.discriminatorsExhaustive("kind")({
      circle: ({ request }) => draftInCircle(options, request),
      dm: ({ target }) => draftInDm(options, target),
    }),
  );
});

interface StoreAnswerOptions extends PlaceOptions {
  readonly answer: AppInvocationAnswer;
  readonly content: Option.Option<ReadonlyArray<JSONContent>>;
}

const storePrivateAnswer = Effect.fn("appInvocations.storePrivate")(function* (
  options: StoreAnswerOptions,
) {
  const db = yield* PrismaService;

  const { invocation, answer, content } = options;
  const inserted = yield* insertAnswerBlock(options, invocation);

  yield* db.$transaction(
    Effect.gen(function* () {
      yield* claimAppInvocation(invocation.id);
      yield* Effect.transposeMapOption(inserted, ({ id }) =>
        db.integrationBlock.updateMany({
          where: { id, postId: null, commentId: null, messageId: null },
          data: { invocationId: invocation.id },
        }),
      );
      yield* recordAppInvocationAnswer({
        invocationId: invocation.id,
        visibility: "Private",
        notice: answer.notice,
        result: {
          privateContent: Option.match(content, {
            onNone: () => Prisma.DbNull,
            onSome: (nodes) => documentNode([...nodes]),
          }),
        },
      });
    }),
  );

  return blockPosted(Option.map(inserted, ({ id }) => id)) satisfies InvocationPosted;
});

const postPublicAnswer = Effect.fn("appInvocations.postPublic")(function* (
  options: StoreAnswerOptions,
) {
  const db = yield* PrismaService;

  const { invocation, answer, content, block } = options;
  const draft = yield* draftPublicAnswer(options).pipe(
    Effect.when(() => Option.isSome(content) || Option.isSome(block)),
  );
  const placed = yield* db.$transaction(
    Effect.gen(function* () {
      yield* claimAppInvocation(invocation.id);

      const written = yield* Effect.transposeMapOption(draft, (body) =>
        placePublicDraft({ install: options.install, invocationId: invocation.id, draft: body }),
      );
      const posted: InvocationPosted = Option.match(written, {
        onNone: () => ({}),
        onSome: (placement) => placement.posted,
      });

      yield* recordAppInvocationAnswer({
        invocationId: invocation.id,
        visibility: "Public",
        notice: answer.notice,
        result: {
          resultCommentId: posted.resultCommentId ?? null,
          resultMessageId: posted.resultMessageId ?? null,
        },
      });

      return { posted, afterCommit: Option.map(written, ({ afterCommit }) => afterCommit) };
    }),
  );

  yield* Option.getOrElse(placed.afterCommit, () => Effect.void);

  return placed.posted;
});

interface ApplyInvocationAnswerOptions extends AnswerOptions {
  readonly answer: AppInvocationAnswer;
}

export const applyInvocationAnswer = Effect.fn("appInvocations.applyAnswer")(
  function* ({ invocation, install, answer }: ApplyInvocationAnswerOptions) {
    const content = yield* Effect.transposeMapOption(Option.fromNullable(answer.content), (doc) =>
      preparedLeading(doc, install),
    );
    const options: StoreAnswerOptions = {
      invocation,
      install,
      answer,
      content,
      leading: Option.getOrElse(content, () => Array.empty<JSONContent>()),
      block: Option.fromNullable(answer.block),
    };

    if (answer.visibility === "private" || isAppPreviewTry(invocation)) {
      return { visibility: "private" as const, posted: yield* storePrivateAnswer(options) };
    }

    return { visibility: "public" as const, posted: yield* postPublicAnswer(options) };
  },
  (effect, { invocation }) =>
    effect.pipe(
      Effect.tapError((failure) =>
        failAppInvocation({
          invocationId: invocation.id,
          reason: storedFailureReason(failure),
          message: null,
        }),
      ),
    ),
);
