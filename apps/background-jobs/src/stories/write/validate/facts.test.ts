import { describe, expect, it } from "@effect/vitest";
import { Array } from "effect";
import {
  addHistory,
  DEFAULT_EVIDENCE,
  evidence,
  evidenceChart,
  evidenceMap,
  indexed,
  insertChart,
  passContext,
  sentence,
  setStatus,
} from "#stories/write/testFixtures";
import { factProblems } from "./facts.ts";

const kinds = (problems: ReadonlyArray<{ readonly kind: string }>) =>
  Array.map(problems, ({ kind }) => kind);

const citing = (key: string) => sentence("The story moved on.", key);

describe("factProblems", () => {
  it("keeps waitingOn to the waiting-on candidates", () => {
    const waiting = passContext({ sourcePhases: ["waiting"] });

    expect(
      factProblems(waiting, indexed(setStatus({ phase: "waiting", waitingOn: ["member_b"] }))),
    ).toStrictEqual([]);
    expect(
      kinds(
        factProblems(
          waiting,
          indexed(setStatus({ phase: "waiting", waitingOn: ["member_b", "member_c"] })),
        ),
      ),
    ).toStrictEqual(["waitingOnUnknown"]);
  });

  it("backs done with a cited Decision or a cited status change to done", () => {
    const doneSources = passContext({ sourcePhases: ["doing", "done"] });

    expect(
      factProblems(doneSources, indexed(setStatus({ phase: "done", whereStands: citing("e3") }))),
    ).toStrictEqual([]);
    expect(
      factProblems(
        passContext({ sourcePhases: ["doing"] }),
        indexed(setStatus({ phase: "done", whereStands: citing("e5") })),
      ),
    ).toStrictEqual([]);
    expect(
      kinds(
        factProblems(doneSources, indexed(setStatus({ phase: "done", whereStands: citing("e1") }))),
      ),
    ).toStrictEqual(["doneUncited"]);
    expect(
      kinds(
        factProblems(
          passContext({ sourcePhases: ["doing"] }),
          indexed(setStatus({ phase: "done", whereStands: citing("e2") })),
        ),
      ),
    ).toStrictEqual(["doneUncited", "phaseUnsupported"]);
  });

  it("rejects a phase no covered source and no cited status change shows", () => {
    expect(
      kinds(
        factProblems(
          passContext({ sourcePhases: ["discussing", "doing"] }),
          indexed(setStatus({ phase: "waiting", whereStands: citing("e1") })),
        ),
      ),
    ).toStrictEqual(["phaseUnsupported"]);
  });

  it("accepts a phase shown only by a cited status change", () => {
    expect(
      factProblems(
        passContext({ sourcePhases: ["discussing"] }),
        indexed(setStatus({ phase: "doing", whereStands: citing("e2") })),
      ),
    ).toStrictEqual([]);
  });

  it("lets a cited Decision support doing or done whatever the sources show", () => {
    const discussing = passContext({ sourcePhases: ["discussing"] });
    const backedBy = (phase: "doing" | "done" | "waiting") =>
      indexed(setStatus({ phase, evidence: ["e3"], whereStands: null }));

    expect(factProblems(discussing, backedBy("doing"))).toStrictEqual([]);
    expect(factProblems(discussing, backedBy("done"))).toStrictEqual([]);
    expect(kinds(factProblems(discussing, backedBy("waiting")))).toStrictEqual([
      "phaseUnsupported",
    ]);
  });

  it("reads the phase's support from its evidence keys, not only from where it stands", () => {
    expect(
      kinds(
        factProblems(
          passContext({ sourcePhases: ["discussing"] }),
          indexed(setStatus({ phase: "done", evidence: ["e1"], whereStands: null })),
        ),
      ),
    ).toStrictEqual(["doneUncited", "phaseUnsupported"]);
  });

  it("accepts any phase when no source carries one", () => {
    expect(
      factProblems(
        passContext({ sourcePhases: [] }),
        indexed(setStatus({ phase: "doing", whereStands: citing("e1") })),
      ),
    ).toStrictEqual([]);
  });

  it("ignores ops other than SetStatus", () => {
    expect(factProblems(passContext(), indexed(addHistory()))).toStrictEqual([]);
  });

  describe("charts", () => {
    const ctx = passContext({
      evidence: evidenceMap([
        ...DEFAULT_EVIDENCE,
        evidence("e6", {
          excerpt: "Signups hit 1,200 in week one and 45% came back in week two.",
        }),
      ]),
    });

    const chart = (second: number) =>
      insertChart("title", {
        chartKind: "bar",
        data: evidenceChart(
          [
            { label: "Week 1", value: 1200 },
            { label: "Week 2", value: second },
          ],
          "e6",
        ),
      });

    it("accepts a metric chart, whose numbers come from code", () => {
      expect(factProblems(ctx, indexed(insertChart("title")))).toStrictEqual([]);
    });

    it("accepts evidence points stated in a cited excerpt, ignoring separators and percent signs", () => {
      expect(factProblems(ctx, indexed(chart(45)))).toStrictEqual([]);
    });

    it("rejects an evidence point no cited excerpt states", () => {
      const problems = factProblems(ctx, indexed(chart(50)));

      expect(kinds(problems)).toStrictEqual(["chartNumberUncited"]);
      expect(problems[0]?.message).toContain('"Week 2" is 50');
    });
  });
});
