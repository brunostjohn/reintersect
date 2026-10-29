import type { LoadSourceLabelsOptions } from "./labels.ts";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, HashMap, Option, pipe } from "effect";
import { CODING_SESSION_PROMPT_SCAN, codingSessionPrompts } from "#stories/units/codingPrompts";
import { loadSourceLabels } from "./labels.ts";
import { whenAny } from "./rows.ts";

export const CODING_SESSION_JUDGE_LINE_MAX_CHARS = 140;

const judgeLine = (prompt: string) => {
  const chars = Array.fromIterable(prompt);

  return chars.length <= CODING_SESSION_JUDGE_LINE_MAX_CHARS
    ? prompt
    : `${pipe(chars, Array.take(CODING_SESSION_JUDGE_LINE_MAX_CHARS - 1), Array.join("")).trimEnd()}…`;
};

export const loadJudgedUnitLabels = Effect.fn("stories.assign.judgedUnitLabels")(function* ({
  organizationId,
  refs,
}: LoadSourceLabelsOptions) {
  const db = yield* PrismaService;

  const sessionIds = Array.dedupe(
    Array.filterMap(refs, ({ kind, id }) =>
      Option.liftPredicate(id, () => kind === "codingSession"),
    ),
  );

  const labels = yield* loadSourceLabels({ organizationId, refs });
  const sessions = yield* whenAny(
    sessionIds,
    db.agentCodingSession.findMany({
      where: { id: { in: sessionIds }, organizationId },
      select: {
        id: true,
        events: {
          where: { role: "person" },
          orderBy: { seq: "asc" },
          take: CODING_SESSION_PROMPT_SCAN,
          select: { seq: true, text: true },
        },
      },
    }),
  );

  const firstPrompts = HashMap.fromIterable(
    Array.filterMap(sessions, ({ id, events }) =>
      Option.map(
        Array.head(codingSessionPrompts(events)),
        (prompt) => [id, judgeLine(prompt)] as const,
      ),
    ),
  );

  return HashMap.fromIterable(
    Array.filterMap(refs, ({ sourceKey, kind, id }) =>
      Option.map(HashMap.get(labels, sourceKey), (label) => {
        const prompt = Option.filter(HashMap.get(firstPrompts, id), () => kind === "codingSession");

        return [sourceKey, { ...label, line: Option.orElse(prompt, () => label.line) }] as const;
      }),
    ),
  );
});
