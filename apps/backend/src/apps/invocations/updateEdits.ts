import type { JSONContent } from "@tiptap/core";
import type { InvocationInstall, PublicDraft, UpdatableInvocation } from "./types";
import { isDeepStrictEqual } from "node:util";
import { PrismaService } from "@reintersect/database";
import { documentNode, INTEGRATION_BLOCK } from "@reintersect/tiptap/isomorphic";
import { JsonContentSchema } from "@reintersect/tiptap/isomorphic/validators";
import { Array, Clock, Effect, Match, Option, Schema } from "effect";
import { draftPublicAnswer } from "./answer";
import { placePublicDraft } from "./placeDraft";

export type AnswerEdit =
  | { readonly _tag: "Comment"; readonly id: string; readonly content: JSONContent }
  | { readonly _tag: "DmMessage"; readonly id: string; readonly content: JSONContent }
  | { readonly _tag: "Place"; readonly draft: PublicDraft }
  | { readonly _tag: "Private"; readonly content: JSONContent };

const decodeStored = (content: unknown) =>
  Schema.decodeUnknown(JsonContentSchema)(content).pipe(Effect.orDie);

const withBlocksOf = (stored: JSONContent, leading: ReadonlyArray<JSONContent>) =>
  documentNode([
    ...leading,
    ...Array.filter(stored.content ?? [], ({ type }) => type === INTEGRATION_BLOCK),
  ]);

const changed = (stored: JSONContent, next: JSONContent) =>
  isDeepStrictEqual(stored, next) ? Option.none() : Option.some(next);

const commentEdit = Effect.fn("appInvocations.commentEdit")(function* (
  id: string,
  leading: ReadonlyArray<JSONContent>,
) {
  const db = yield* PrismaService;

  const row = yield* db.teamMessageBoardPostComment.findUniqueOrThrow({
    where: { id },
    select: { content: true },
  });
  const stored = yield* decodeStored(row.content);

  return Option.map(
    changed(stored, withBlocksOf(stored, leading)),
    (content): AnswerEdit => ({ _tag: "Comment", id, content }),
  );
});

const dmMessageEdit = Effect.fn("appInvocations.dmMessageEdit")(function* (
  id: string,
  leading: ReadonlyArray<JSONContent>,
) {
  const db = yield* PrismaService;

  const row = yield* db.memberChatMessage.findUniqueOrThrow({
    where: { id },
    select: { content: true },
  });
  const stored = yield* decodeStored(row.content);

  return Option.map(
    changed(stored, withBlocksOf(stored, leading)),
    (content): AnswerEdit => ({ _tag: "DmMessage", id, content }),
  );
});

export interface PlanAnswerEditOptions {
  readonly invocation: UpdatableInvocation;
  readonly install: InvocationInstall;
  readonly leading: Option.Option<ReadonlyArray<JSONContent>>;
}

export const planAnswerEdit = Effect.fn("appInvocations.planEdit")(function* ({
  invocation,
  install,
  leading,
}: PlanAnswerEditOptions) {
  return yield* Effect.transposeMapOption(leading, (nodes) =>
    Match.value(invocation).pipe(
      Match.when({ visibility: "Private" }, () =>
        Effect.succeedSome<AnswerEdit>({ _tag: "Private", content: documentNode([...nodes]) }),
      ),
      Match.when({ resultCommentId: Match.string }, ({ resultCommentId }) =>
        commentEdit(resultCommentId, nodes),
      ),
      Match.when({ resultMessageId: Match.string }, ({ resultMessageId }) =>
        dmMessageEdit(resultMessageId, nodes),
      ),
      Match.orElse(() =>
        draftPublicAnswer({ invocation, install, leading: nodes, block: Option.none() }).pipe(
          Effect.map((draft) => Option.some<AnswerEdit>({ _tag: "Place", draft })),
        ),
      ),
    ),
  ).pipe(Effect.map(Option.flatten));
});

export interface WriteAnswerEditOptions {
  readonly invocation: UpdatableInvocation;
  readonly install: InvocationInstall;
  readonly edit: AnswerEdit;
}

export const writeAnswerEdit = Effect.fn("appInvocations.writeEdit")(function* ({
  invocation,
  install,
  edit,
}: WriteAnswerEditOptions) {
  const db = yield* PrismaService;

  const updatedAt = new Date(yield* Clock.currentTimeMillis);

  return yield* Match.value(edit).pipe(
    Match.tagsExhaustive({
      Comment: ({ id, content }) =>
        db.teamMessageBoardPostComment
          .update({ where: { id }, data: { content, updatedAt }, select: { id: true } })
          .pipe(Effect.as({ result: {}, afterCommit: Effect.void })),
      DmMessage: ({ id, content }) =>
        db.memberChatMessage
          .update({ where: { id }, data: { content, updatedAt }, select: { id: true } })
          .pipe(Effect.as({ result: {}, afterCommit: Effect.void })),
      Place: ({ draft }) =>
        placePublicDraft({ install, invocationId: invocation.id, draft }).pipe(
          Effect.map(({ posted, afterCommit }) => ({
            result: {
              resultCommentId: "resultCommentId" in posted ? posted.resultCommentId : null,
              resultMessageId: "resultMessageId" in posted ? posted.resultMessageId : null,
            },
            afterCommit,
          })),
        ),
      Private: ({ content }) =>
        Effect.succeed({ result: { privateContent: content }, afterCommit: Effect.void }),
    }),
  );
});
