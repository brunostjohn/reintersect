import { describe, expect, it } from "@effect/vitest";
import { Array, HashMap, Option } from "effect";
import { STATUS_CASES } from "#evals/stories/write/statusCases";
import { STATUS_GOLD, statusFixtures } from "#evals/stories/write/statusFixtures";
import { STORY_FIRST_PASS_LINE, storyWriterPrompt } from "#stories/write/prompt";
import { factProblems } from "#stories/write/validate/facts";

const fixtures = statusFixtures();

const DECISION_BACKED_PHASES = ["doing", "done"];

describe("status fixtures", () => {
  it("builds one first audience pass per snapshot story, each with a gold phase", () => {
    expect(fixtures).toHaveLength(STATUS_CASES.length);
    expect(STATUS_CASES).toHaveLength(15);
    expect(
      Array.filter(
        fixtures,
        ({ id, pass, built }) =>
          pass._tag !== "Audience" ||
          Option.isSome(built.since) ||
          Option.isNone(HashMap.get(STATUS_GOLD, id)),
      ),
    ).toStrictEqual([]);
  });

  it("never lets a quiet source count as support for a phase", () => {
    expect(
      Array.flatMap(fixtures, ({ built }) =>
        Array.filter(built.ctx.sourcePhases, (phase) => phase === "quiet"),
      ),
    ).toStrictEqual([]);
  });

  it("makes every gold phase a move production validation accepts", () => {
    const refused = Array.flatMap(fixtures, ({ id, built }) =>
      Array.filterMap(
        Option.getOrElse(HashMap.get(STATUS_GOLD, id), () => []),
        (phase) => {
          const cite = Array.filterMap(
            Array.fromIterable(built.ctx.evidence.values()),
            ({ key, kind }) =>
              Option.liftPredicate(
                key,
                () => kind !== "decision" || Array.contains(DECISION_BACKED_PHASES, phase),
              ),
          );
          const problems = factProblems(built.ctx, [
            {
              index: 0,
              op: {
                kind: "SetStatus",
                phase,
                waitingOn: [],
                evidence: cite,
                whereStands: null,
                why: "The evidence shows it.",
                overridesHuman: false,
                contradictingEvidence: [],
              },
            },
          ]);

          return Option.liftPredicate(`${id}:${phase}`, () =>
            Array.isNonEmptyReadonlyArray(problems),
          );
        },
      ),
    );

    expect(refused).toStrictEqual([]);
  });

  it("asks each fixture's writer for a status in the prompt", () => {
    expect(
      Array.filter(
        fixtures,
        ({ built }) =>
          !storyWriterPrompt({ ...built, tools: false }).user.includes(STORY_FIRST_PASS_LINE),
      ),
    ).toStrictEqual([]);
  });
});
