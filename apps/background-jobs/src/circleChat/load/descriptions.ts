import type { AttachmentKind, ChatAttachment } from "@reintersect/chat-structuring/contract";
import type { ConversationTurnState } from "@reintersect/database/turnState";
import type { JSONContent } from "@tiptap/core";
import type { StructuringMessageRow } from "./messages.ts";
import type { AgentRunDescription, AgentRunState, ReferenceDescription } from "./types.ts";
import { describedText } from "@reintersect/chat-structuring/contract";
import { PrismaService } from "@reintersect/database";
import {
  conversationTurnState,
  conversationTurnStateSelect,
} from "@reintersect/database/turnState";
import { findAgentBlocks, hasNode, INTEGRATION_BLOCK } from "@reintersect/tiptap/isomorphic";
import { Array, Effect, HashMap, Option, pipe, Record } from "effect";
import { messageBlocks } from "./blocks.ts";
import { contentReferences } from "./content.ts";
import { attachmentKindOf } from "./messages.ts";

const IMAGE_KINDS: ReadonlyArray<AttachmentKind> = ["image", "gif"];

const whenAny = <A, E, R>(
  ids: ReadonlyArray<string>,
  query: (ids: Array<string>) => Effect.Effect<ReadonlyArray<A>, E, R>,
) =>
  Effect.suspend(() => query(Array.dedupe(ids))).pipe(
    Effect.when(() => Array.isNonEmptyReadonlyArray(ids)),
    Effect.map(Option.getOrElse(() => Array.empty<A>())),
  );

const contentOf = (row: StructuringMessageRow) => row.content as JSONContent;

const idsWhere = (
  rows: ReadonlyArray<StructuringMessageRow>,
  holds: (content: JSONContent) => boolean,
) => Array.filterMap(rows, (row) => Option.liftPredicate(row.id, () => holds(contentOf(row))));

const runIdsOf = (row: StructuringMessageRow) =>
  Array.filterMap(findAgentBlocks(contentOf(row)), ({ kind, id }) =>
    Option.liftPredicate(id, () => kind !== "decision"),
  );

const runStateOf = ({
  hasError,
  ongoingStreamId,
  generationRequestedAt,
}: ConversationTurnState): AgentRunState => {
  if (hasError) return "failed";

  return ongoingStreamId === null && generationRequestedAt === null ? "finished" : "running";
};

const loadAgentRuns = Effect.fn("circleChat.load.agentRuns")(function* (
  rows: ReadonlyArray<StructuringMessageRow>,
) {
  const db = yield* PrismaService;

  const byTeam = pipe(
    Array.filterMap(rows, (row) =>
      Option.map(Option.fromNullable(row.teamId), (teamId) => ({ teamId, ids: runIdsOf(row) })),
    ),
    Array.filter(({ ids }) => Array.isNonEmptyReadonlyArray(ids)),
    Array.groupBy(({ teamId }) => teamId),
    Record.map((entries) => Array.dedupe(Array.flatMap(entries, ({ ids }) => ids))),
    Record.toEntries,
  );
  const found = yield* Effect.forEach(byTeam, ([teamId, ids]) =>
    db.memberAgentConversation
      .findMany({
        where: {
          id: { in: ids },
          deletedAt: null,
          organization: { Team: { some: { id: teamId } } },
        },
        select: { id: true, title: true, ...conversationTurnStateSelect },
      })
      .pipe(
        Effect.map((runs) => {
          const described = HashMap.fromIterable(
            Array.map(
              runs,
              (run) =>
                [
                  run.id,
                  { title: run.title, state: runStateOf(conversationTurnState(run)) },
                ] as const,
            ),
          );

          return [teamId, described] as const;
        }),
      ),
  );

  return HashMap.fromIterable(found);
});

interface DerivativeText {
  readonly caption: string;
  readonly ocrText: string;
  readonly extractedText: string;
}

const describedAttachment = (
  { fileName, mimeType }: StructuringMessageRow["attachments"][number],
  derivative: Option.Option<DerivativeText>,
): ChatAttachment => {
  const kind = attachmentKindOf(mimeType);
  const caption = Option.flatMap(derivative, (derived) => describedText(derived.caption));
  const text = Option.flatMap(derivative, ({ ocrText, extractedText }) =>
    Array.findFirst(
      Array.contains(IMAGE_KINDS, kind) ? [ocrText] : [extractedText, ocrText],
      describedText,
    ),
  );

  return {
    kind,
    name: fileName,
    ...Option.match(caption, { onNone: () => ({}), onSome: (value) => ({ caption: value }) }),
    ...Option.match(text, { onNone: () => ({}), onSome: (value) => ({ text: value }) }),
  };
};

export const describeRows = Effect.fn("circleChat.load.describeRows")(function* (
  rows: ReadonlyArray<StructuringMessageRow>,
) {
  const db = yield* PrismaService;

  const uploadIds = Array.flatMap(rows, ({ attachments }) =>
    Array.map(attachments, ({ id }) => id),
  );
  const appIds = idsWhere(rows, (content) => hasNode(content, INTEGRATION_BLOCK));
  const referenceIds = idsWhere(rows, (content) =>
    Array.isNonEmptyReadonlyArray(contentReferences(content)),
  );
  const [derivatives, apps, occurrences, contexts, runs] = yield* Effect.all(
    [
      whenAny(uploadIds, (ids) =>
        db.fileUploadDerivative.findMany({
          where: { fileUploadId: { in: ids } },
          select: { fileUploadId: true, caption: true, ocrText: true, extractedText: true },
        }),
      ),
      whenAny(appIds, (ids) =>
        db.integrationBlock.findMany({
          where: { commentId: { in: ids }, removedAt: null },
          select: { id: true, treeText: true },
        }),
      ),
      whenAny(referenceIds, (ids) =>
        db.referenceOccurrence.findMany({
          where: { replyId: { in: ids } },
          orderBy: [{ position: "asc" }, { id: "asc" }],
          select: {
            replyId: true,
            externalRef: true,
            provider: true,
            resource: { select: { title: true, description: true, restricted: true } },
          },
        }),
      ),
      whenAny(referenceIds, (ids) =>
        db.referenceContext.findMany({
          where: { commentId: { in: ids }, status: "ready" },
          select: { commentId: true, externalRef: true, line: true },
        }),
      ),
      loadAgentRuns(rows),
    ],
    { concurrency: "unbounded" },
  );

  yield* Effect.annotateCurrentSpan({
    "circle_chat.descriptions.attachments": derivatives.length,
    "circle_chat.descriptions.references": occurrences.length,
  });

  const derivativeById = HashMap.fromIterable(
    Array.map(derivatives, (derivative) => [derivative.fileUploadId, derivative] as const),
  );
  const appTexts = HashMap.fromIterable(
    Array.map(apps, ({ id, treeText }) => [id, treeText] as const),
  );
  const lines = HashMap.fromIterable(
    Array.filterMap(contexts, ({ commentId, externalRef, line }) =>
      Option.map(
        Option.fromNullable(line),
        (text) => [`${commentId}:${externalRef}`, text] as const,
      ),
    ),
  );
  const referencesOf = (messageId: string) =>
    pipe(
      Array.filter(occurrences, ({ replyId }) => replyId === messageId),
      Array.dedupeWith((left, right) => left.externalRef === right.externalRef),
      Array.map(({ externalRef, provider, resource }): ReferenceDescription => {
        const shareable = provider !== "Reintersect" && !resource.restricted;
        const line = HashMap.get(lines, `${messageId}:${externalRef}`);

        return {
          title: shareable ? resource.title : "",
          summary: Option.getOrElse(line, () => (shareable ? resource.description : "")),
        };
      }),
    );

  return Array.map(rows, (row) => ({
    ...row,
    described: {
      attachments: Array.map(row.attachments, (attachment) =>
        describedAttachment(attachment, HashMap.get(derivativeById, attachment.id)),
      ),
      blocks: messageBlocks({
        content: contentOf(row),
        appTexts,
        runs: pipe(
          Option.fromNullable(row.teamId),
          Option.flatMap((teamId) => HashMap.get(runs, teamId)),
          Option.getOrElse(() => HashMap.empty<string, AgentRunDescription>()),
        ),
        references: referencesOf(row.id),
      }),
    },
  }));
});
