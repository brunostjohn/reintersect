import type { EvidenceDraft, EvidenceLoadOptions } from "./types.ts";
import { PrismaService } from "@reintersect/database";
import { Array, DateTime, Effect, HashMap, Option, pipe, String } from "effect";
import { CODING_SESSION_PROMPT_SCAN, codingSessionPrompts } from "#stories/units/codingPrompts";
import { isAfterSince, keysOf, provenanceGate, sourcesBy } from "./draft.ts";
import { cutExcerpt, cutText, joinSentences, markdownToPlainText } from "./excerpt.ts";

export const CODING_SESSION_PROMPT_MAX_CHARS = 100;

export const CODING_SESSION_ANSWER_MAX_CHARS = 160;

const CODING_SESSION_ANSWER_READ_CONCURRENCY = 4;

export interface CodingSessionExcerptOptions {
  readonly repository: Option.Option<string>;
  readonly branch: Option.Option<string>;
  readonly prompts: ReadonlyArray<string>;
  readonly answer: Option.Option<string>;
}

const shortened = (text: string, maxChars: number) =>
  Option.liftPredicate(cutText(markdownToPlainText(text), maxChars), String.isNonEmpty);

export const codingSessionExcerpt = ({
  repository,
  branch,
  prompts,
  answer,
}: CodingSessionExcerptOptions) => {
  const header = pipe(
    [
      Option.map(repository, (name) => `in ${name}`),
      Option.map(branch, (name) => `on branch ${name}`),
    ],
    Array.getSomes,
    Array.match({
      onEmpty: () => Option.none<string>(),
      onNonEmpty: (parts) => Option.some(`Coding session ${Array.join(parts, " ")}`),
    }),
  );
  const said = [
    ...Array.map(
      Array.filterMap(prompts, (prompt) => shortened(prompt, CODING_SESSION_PROMPT_MAX_CHARS)),
      (prompt) => `Asked: ${prompt}`,
    ),
    ...Option.toArray(
      Option.map(
        Option.flatMap(answer, (text) => shortened(text, CODING_SESSION_ANSWER_MAX_CHARS)),
        (text) => `The agent answered: ${text}`,
      ),
    ),
  ];

  return Array.match(said, {
    onEmpty: () => "",
    onNonEmpty: (lines) => cutExcerpt(joinSentences([...Option.toArray(header), ...lines])),
  });
};

export const loadCodingSessionEvidence = Effect.fn("stories.write.evidence.codingSessions")(
  function* ({ organizationId, sources, since }: EvidenceLoadOptions) {
    const db = yield* PrismaService;

    const bySession = sourcesBy(
      Array.filter(sources, ({ kind }) => kind === "codingSession"),
      ({ codingSessionId }) => codingSessionId,
    );
    const sessionIds = keysOf(bySession);

    if (!Array.isNonEmptyReadonlyArray(sessionIds)) return Array.empty<EvidenceDraft>();

    const sessions = yield* db.agentCodingSession.findMany({
      where: { id: { in: sessionIds }, organizationId },
      select: {
        id: true,
        memberId: true,
        repositoryFullName: true,
        branch: true,
        lastEventAt: true,
        events: {
          where: { role: "person" },
          orderBy: { seq: "asc" },
          take: CODING_SESSION_PROMPT_SCAN,
          select: { seq: true, text: true },
        },
      },
    });
    const moved = Array.filter(sessions, ({ lastEventAt }) => isAfterSince(since, lastEventAt));

    if (!Array.isNonEmptyReadonlyArray(moved)) return Array.empty<EvidenceDraft>();

    const answers = yield* Effect.forEach(
      moved,
      ({ id }) =>
        db.agentCodingSessionEvent.findFirst({
          where: { sessionId: id, role: "agent" },
          orderBy: { seq: "desc" },
          select: { sessionId: true, text: true },
        }),
      { concurrency: CODING_SESSION_ANSWER_READ_CONCURRENCY },
    );

    const lastAnswers = HashMap.fromIterable(
      Array.map(
        Array.filterMap(answers, Option.fromNullable),
        ({ sessionId, text }) => [sessionId, text] as const,
      ),
    );

    return Array.filterMap(moved, (session) =>
      Option.flatMap(HashMap.get(bySession, session.id), (source) =>
        Option.map(
          Option.liftPredicate(
            codingSessionExcerpt({
              repository: Option.fromNullable(session.repositoryFullName),
              branch: Option.fromNullable(session.branch),
              prompts: codingSessionPrompts(session.events),
              answer: HashMap.get(lastAnswers, session.id),
            }),
            String.isNonEmpty,
          ),
          (excerpt): EvidenceDraft => ({
            id: `codingSession:${session.id}`,
            kind: "codingSession",
            provenance: {
              kind: "coding_session",
              ref: session.id,
              quote: null,
              ...provenanceGate(source.gate),
            },
            gate: source.gate,
            at: DateTime.unsafeFromDate(session.lastEventAt),
            authorMemberId: session.memberId,
            sourceKey: source.sourceKey,
            excerpt,
            phase: null,
          }),
        ),
      ),
    );
  },
);
