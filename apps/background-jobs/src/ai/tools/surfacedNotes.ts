import type { Prisma } from "@reintersect/database";
import type { ProactiveCase } from "@reintersect/database/generatedClient";
import type { PostReplyHintCitation } from "@reintersect/effect/schema";
import { PrismaService } from "@reintersect/database";
import { PostReplyHintCitationsSchema } from "@reintersect/effect/schema";
import { SYSTEM_METADATA_SENTINEL } from "@reintersect/effect/utils";
import { Array, Effect, HashMap, Option, pipe, Record, Schema, String } from "effect";
import { promptContextValue } from "#ai/prompts/index";

export const SURFACED_TEXT_MAX_CHARS = 240;

const SURFACED_REFERENCES_PER_MESSAGE = 3;

const SURFACED_CITED_MESSAGES_MAX = 5;

const ELLIPSIS = "…";

const PROACTIVE_REASONS: Record.ReadonlyRecord<ProactiveCase, string> = {
  reopens: "this might reopen an earlier Decision",
  same_topic: "the same topic is being discussed in another conversation",
  answerable: "it answered an open question from memory",
  stuck: "the conversation looked stuck",
  who_knows: "a question had no answer and it pointed to people who might know",
  triage: "someone reported a problem and it gathered what was known",
  call_recall: "a call had already covered this",
  follow_up: "the notepad had a follow-up for this conversation",
  overlap: "another circle was working on the same thing",
  run_steer: "it passed this message on to a run working on the conversation",
};

export type SurfacedNotes = HashMap.HashMap<string, ReadonlyArray<string>>;

export const NO_SURFACED_NOTES: SurfacedNotes = HashMap.empty();

export const surfacedFor = (notes: SurfacedNotes, messageId: string) =>
  Option.getOrElse(HashMap.get(notes, messageId), () => Array.empty<string>());

export const surfacedLines = (notes: ReadonlyArray<string> | undefined) =>
  Array.map(notes ?? [], (note) => `↳ ${note}`);

const oneLine = (text: string) => {
  const line = String.trim(text.replaceAll(SYSTEM_METADATA_SENTINEL, "").replaceAll(/\s+/g, " "));

  return line.length > SURFACED_TEXT_MAX_CHARS
    ? `${String.trimEnd(line.slice(0, SURFACED_TEXT_MAX_CHARS))}${ELLIPSIS}`
    : line;
};

const withDetails = (lead: string, details: ReadonlyArray<string>) =>
  Array.match(details, {
    onEmpty: () => lead,
    onNonEmpty: (present) => `${lead} ${present.join(" ")}`,
  });

const decisionRef = (decisionId: string, postId: string) =>
  `Decision ${decisionId} in conversation ${postId}`;

interface HintNoteOptions {
  readonly answer: string;
  readonly citations: ReadonlyArray<PostReplyHintCitation>;
  readonly decisions: HashMap.HashMap<string, string>;
}

export const hintNote = ({ answer, citations, decisions }: HintNoteOptions) => {
  const sources = Array.filterMap(citations, (citation) =>
    citation.kind === "memory"
      ? Option.some(`memory ${citation.memoryId}`)
      : Option.map(HashMap.get(decisions, citation.decisionId), (postId) =>
          decisionRef(citation.decisionId, postId),
        ),
  );

  return withDetails(
    `Reintersect's hint under this message, not the author's words: "${oneLine(answer)}"`,
    Array.match(sources, {
      onEmpty: () => [],
      onNonEmpty: (cited) => [`Sources: ${cited.join(", ")}.`],
    }),
  );
};

interface ProactiveRow {
  readonly kind: ProactiveCase;
  readonly decisionId: string | null;
  readonly relatedPostId: string | null;
  readonly citations: ReadonlyArray<string>;
  readonly dismissedAt: Date | null;
}

interface ProactiveNoteOptions {
  readonly row: ProactiveRow;
  readonly decisions: HashMap.HashMap<string, string>;
  readonly related: HashMap.HashMap<string, string>;
}

const proactiveNote = ({ row, decisions, related }: ProactiveNoteOptions) => {
  const decision = Option.flatMap(Option.fromNullable(row.decisionId), (decisionId) =>
    Option.map(HashMap.get(decisions, decisionId), (postId) => decisionRef(decisionId, postId)),
  );
  const conversation = Option.flatMap(Option.fromNullable(row.relatedPostId), (postId) =>
    Option.map(
      HashMap.get(related, postId),
      (circleName) => `the other conversation ${postId} in ${circleName}`,
    ),
  );
  const cited = Array.take(row.citations, SURFACED_CITED_MESSAGES_MAX);

  return withDetails(
    `Reintersect posted this message on its own because ${PROACTIVE_REASONS[row.kind]}.`,
    [
      ...Option.toArray(
        Option.map(
          Option.orElse(decision, () => conversation),
          (ref) => `It points to ${ref}.`,
        ),
      ),
      ...Array.match(cited, {
        onEmpty: () => [],
        onNonEmpty: (ids) => [`It cites messages ${ids.join(", ")}.`],
      }),
      ...(row.dismissedAt === null ? [] : ["Someone in the circle dismissed it."]),
    ],
  );
};

interface ReferenceRow {
  readonly provider: string;
  readonly externalRef: string;
  readonly line: string | null;
}

const referenceNote = ({ provider, externalRef, line }: ReferenceRow) =>
  Option.map(
    Option.filter(Option.fromNullable(line), (why) => String.trim(why).length > 0),
    (why) =>
      `Reintersect's why-it-matters line for the ${provider} reference ${externalRef}, not the author's words: "${oneLine(why)}"`,
  );

export interface LoadSurfacedNotesOptions {
  readonly messageIds: ReadonlyArray<string>;
  readonly circleWhere: Prisma.TeamWhereInput;
}

export const loadSurfacedNotes = Effect.fn("ai.surfacedNotes.load")(function* ({
  messageIds,
  circleWhere,
}: LoadSurfacedNotesOptions) {
  const db = yield* PrismaService;

  const ids = Array.dedupe(messageIds);

  if (!Array.isNonEmptyReadonlyArray(ids)) return NO_SURFACED_NOTES;

  const [hintRows, proactiveRows, referenceRows] = yield* Effect.all(
    [
      db.postReplyHint.findMany({
        where: { replyId: { in: ids }, status: "answered" },
        select: { replyId: true, answer: true, citations: true },
      }),
      db.proactiveMessage.findMany({
        where: { messageId: { in: ids } },
        select: {
          messageId: true,
          kind: true,
          decisionId: true,
          relatedPostId: true,
          citations: true,
          dismissedAt: true,
        },
      }),
      db.referenceContext.findMany({
        where: { commentId: { in: ids }, status: "ready", line: { not: null } },
        orderBy: [{ updatedAt: "desc" }, { id: "asc" }],
        select: { commentId: true, provider: true, externalRef: true, line: true },
      }),
    ],
    { concurrency: 3 },
  );
  const hints = Array.filterMap(hintRows, ({ replyId, answer, citations }) =>
    Option.all({
      replyId: Option.some(replyId),
      answer: Option.filter(Option.fromNullable(answer), (text) => String.trim(text).length > 0),
      citations: Schema.decodeUnknownOption(PostReplyHintCitationsSchema)(citations),
    }),
  );
  const decisionIds = Array.dedupe([
    ...Array.filterMap(proactiveRows, ({ decisionId }) => Option.fromNullable(decisionId)),
    ...Array.flatMap(hints, ({ citations }) =>
      Array.filterMap(citations, (citation) =>
        citation.kind === "decision" ? Option.some(citation.decisionId) : Option.none(),
      ),
    ),
  ]);
  const relatedIds = Array.dedupe(
    Array.filterMap(proactiveRows, ({ relatedPostId }) => Option.fromNullable(relatedPostId)),
  );
  const decisionLookup = Effect.if(Array.isNonEmptyReadonlyArray(decisionIds), {
    onTrue: () =>
      db.teamMessageBoardPostDecision.findMany({
        where: { id: { in: decisionIds }, post: { team: circleWhere } },
        select: { id: true, postId: true },
      }),
    onFalse: () => Effect.succeed([]),
  });
  const relatedLookup = Effect.if(Array.isNonEmptyReadonlyArray(relatedIds), {
    onTrue: () =>
      db.teamMessageBoardPost.findMany({
        where: { id: { in: relatedIds }, mergedIntoPostId: null, team: circleWhere },
        select: { id: true, team: { select: { name: true } } },
      }),
    onFalse: () => Effect.succeed([]),
  });
  const [decisionRows, relatedRows] = yield* Effect.all([decisionLookup, relatedLookup], {
    concurrency: 2,
  });
  const decisions = HashMap.fromIterable(
    Array.map(decisionRows, ({ id, postId }) => [id, postId] as const),
  );
  const related = HashMap.fromIterable(
    Array.map(relatedRows, ({ id, team }) => [id, promptContextValue(team.name)] as const),
  );
  const referenceNotes = pipe(
    Array.filterMap(referenceRows, (row) =>
      Option.map(Option.fromNullable(row.commentId), (commentId) => ({ ...row, commentId })),
    ),
    Array.groupBy(({ commentId }) => commentId),
    Record.toEntries,
    Array.flatMap(([commentId, rows]) =>
      Array.filterMap(Array.take(rows, SURFACED_REFERENCES_PER_MESSAGE), (row) =>
        Option.map(referenceNote(row), (note) => [commentId, note] as const),
      ),
    ),
  );
  const notes = [
    ...Array.map(
      hints,
      ({ replyId, answer, citations }) =>
        [replyId, hintNote({ answer, citations, decisions })] as const,
    ),
    ...Array.map(
      proactiveRows,
      (row) => [row.messageId, proactiveNote({ row, decisions, related })] as const,
    ),
    ...referenceNotes,
  ];

  yield* Effect.annotateCurrentSpan({
    "surfaced_notes.messages": ids.length,
    "surfaced_notes.notes": notes.length,
  });

  return pipe(
    Array.groupBy(notes, ([messageId]) => messageId),
    Record.map((entries) => Array.map(entries, ([, note]) => note)),
    Record.toEntries,
    HashMap.fromIterable,
  ) satisfies SurfacedNotes;
});
