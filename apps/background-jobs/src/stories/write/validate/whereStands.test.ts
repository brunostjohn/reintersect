import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { indexed, passContext, sentence, setStatus } from "#stories/write/testFixtures";
import { factProblems } from "./facts.ts";
import { validateUpdate } from "./index.ts";
import { whereStandsProblems, withoutEmptyWhereStands } from "./whereStands.ts";

const EDITING = passContext({
  title: { emoji: "🎯", title: "Editing and interface issues", lastHumanEditAt: Option.none() },
});

const line = (text: string) =>
  setStatus({ phase: "discussing", whereStands: sentence(text, "e1") });

const kinds = (problems: ReadonlyArray<{ readonly kind: string }>) =>
  Array.map(problems, ({ kind }) => kind);

describe("whereStandsProblems", () => {
  it("rejects Bruno's line, which only says the obvious", () => {
    expect(
      kinds(
        whereStandsProblems(
          EDITING,
          indexed(line("Desktop access and mobile usability issues remain under discussion.")),
        ),
      ),
    ).toStrictEqual(["whereStands"]);
  });

  it("rejects filler and lines that only restate the title and the phase", () => {
    expect(
      Array.map(
        [
          "Editing and interface issues are being discussed.",
          "Work on the editing issues is ongoing.",
          "The interface issues are still in progress.",
          "Editing and interface issues.",
          "The team is still discussing editing issues.",
        ],
        (text) => kinds(whereStandsProblems(EDITING, indexed(line(text)))),
      ),
    ).toStrictEqual([
      ["whereStands"],
      ["whereStands"],
      ["whereStands"],
      ["whereStands"],
      ["whereStands"],
    ]);
  });

  it("accepts a line that carries what the row can't show", () => {
    expect(
      Array.flatMap(
        [
          "Waiting on Kai to confirm the 3 Nov release of the new toolbar.",
          "Ana's fix for the mobile keyboard jump ships in the next build.",
          "Open question: whether desktop gets the same shortcut sheet.",
        ],
        (text) => whereStandsProblems(EDITING, indexed(line(text))),
      ),
    ).toStrictEqual([]);
  });

  it("accepts a status that leaves where it stands empty", () => {
    expect(
      whereStandsProblems(EDITING, indexed(setStatus({ phase: "doing", whereStands: null }))),
    ).toStrictEqual([]);
  });
});

describe("withoutEmptyWhereStands", () => {
  it("keeps the phase and clears a line that says nothing", () => {
    expect(
      Array.map(
        indexed(line("Editing and interface issues remain open.")),
        (at) => withoutEmptyWhereStands(EDITING, at).op,
      ),
    ).toStrictEqual([{ ...line("x"), whereStands: null }]);
  });

  it("still backs the phase through its evidence keys once the line is cleared", () => {
    const ctx = passContext({ ...EDITING, sourcePhases: ["discussing"] });
    const validation = validateUpdate(ctx, {
      ops: [
        setStatus({
          phase: "doing",
          evidence: ["e3"],
          whereStands: sentence("The editing issues remain under discussion.", "e1"),
        }),
      ],
      summary: "Set the status.",
    });

    expect(kinds(validation.problems)).toStrictEqual(["whereStands"]);
    expect(
      Array.map(validation.ops, (op) => ({
        whereStands: op.kind === "SetStatus" ? op.whereStands : "not a status",
        facts: factProblems(ctx, [{ index: 0, op }]),
      })),
    ).toStrictEqual([{ whereStands: null, facts: [] }]);
  });

  it("lands the status after the retry with the line cleared, so the row shows nothing", () => {
    const validation = validateUpdate(EDITING, {
      ops: [line("Desktop access and mobile usability issues remain under discussion.")],
      summary: "Set the status.",
    });

    expect(kinds(validation.problems)).toStrictEqual(["whereStands"]);
    expect(validation.ops).toStrictEqual([{ ...line("x"), whereStands: null }]);
  });
});
