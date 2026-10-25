import type { FollowedWait } from "./followExternalWaits.ts";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { planWaitFollows, reflaggedFollows } from "./followExternalWaits.ts";

const wait = (id: string, personId: string, sourceRef = "call_1:4"): FollowedWait => ({
  id,
  personId,
  postId: "post_1",
  sourceRef,
  probable: false,
});

const summary = (plan: ReturnType<typeof planWaitFollows>) => ({
  moves: Array.map(plan.moves, ({ wait: moved, personId }) => [moved.id, personId]),
  retractions: Array.map(plan.retractions, ({ id }) => id),
});

describe("planWaitFollows", () => {
  it("moves a wait to the corrected person, keeps one that is right and retracts one with nobody", () => {
    const sam = wait("wait_sam", "person_sam");
    const greta = wait("wait_greta", "person_greta", "call_1:7");
    const gone = wait("wait_gone", "person_gone", "call_1:9");

    expect(
      summary(
        planWaitFollows({
          follows: [
            { wait: sam, personId: Option.some("person_priya"), probable: false },
            { wait: greta, personId: Option.some("person_greta"), probable: false },
            { wait: gone, personId: Option.none(), probable: false },
          ],
          existing: [sam, greta, gone],
        }),
      ),
    ).toStrictEqual({ moves: [["wait_sam", "person_priya"]], retractions: ["wait_gone"] });
  });

  it("retracts instead of duplicating when the corrected person already has a wait for the line", () => {
    const sam = wait("wait_sam", "person_sam");
    const answered = { id: "wait_priya_answered", personId: "person_priya", sourceRef: "call_1:4" };

    expect(
      summary(
        planWaitFollows({
          follows: [{ wait: sam, personId: Option.some("person_priya"), probable: false }],
          existing: [sam, answered],
        }),
      ),
    ).toStrictEqual({ moves: [], retractions: ["wait_sam"] });
  });

  it("lets two waits on one line swap people", () => {
    const sam = wait("wait_a", "person_sam");
    const priya = wait("wait_b", "person_priya");

    expect(
      summary(
        planWaitFollows({
          follows: [
            { wait: sam, personId: Option.some("person_priya"), probable: false },
            { wait: priya, personId: Option.some("person_sam"), probable: false },
          ],
          existing: [sam, priya],
        }),
      ),
    ).toStrictEqual({
      moves: [
        ["wait_a", "person_priya"],
        ["wait_b", "person_sam"],
      ],
      retractions: [],
    });
  });

  it("keeps one wait when two on one line now point at the same person", () => {
    const sam = wait("wait_a", "person_sam");
    const quinn = wait("wait_b", "person_quinn");

    expect(
      summary(
        planWaitFollows({
          follows: [
            { wait: quinn, personId: Option.some("person_priya"), probable: false },
            { wait: sam, personId: Option.some("person_priya"), probable: false },
          ],
          existing: [sam, quinn],
        }),
      ),
    ).toStrictEqual({ moves: [["wait_a", "person_priya"]], retractions: ["wait_b"] });
  });
});

describe("reflaggedFollows", () => {
  it("clears a probable wait once its person is confirmed and leaves a settled one alone", () => {
    const guessed = { ...wait("wait_guessed", "person_sam"), probable: true };
    const settled = wait("wait_settled", "person_priya", "call_1:7");

    expect(
      reflaggedFollows([
        { wait: guessed, personId: Option.some("person_sam"), probable: false },
        { wait: settled, personId: Option.some("person_priya"), probable: false },
        { wait: settled, personId: Option.some("person_quinn"), probable: true },
      ]).map(({ wait: flagged, probable }) => [flagged.id, probable]),
    ).toStrictEqual([["wait_guessed", false]]);
  });
});
