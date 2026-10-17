/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { CircleStatusIcon, ConversationPhase } from "@reintersect/effect/schema";
import type { CircleStatusSource } from "./statusSet";
import { LOOP_PHASES } from "@reintersect/effect/schema";
import { Array, Option } from "effect";
import {
  activeLabels,
  checkNewStatus,
  circleStatusSet,
  committedLabel,
  NewStatusCheck,
  proposalEvidenceCount,
  proposalExamples,
} from "./statusSet";

jest.mock("@reintersect/effect/schema", () =>
  jest.requireActual("../../../../../packages/effect/src/schema/circleChat"),
);
jest.mock("@reintersect/zero/mutations", () => ({ CONVERSATION_TITLE_MAX_LENGTH: 200 }));

const TITLE_LIMIT = 200;

interface StatusOptions {
  readonly id: string;
  readonly phase: ConversationPhase;
  readonly label: string;
  readonly position: number;
  readonly icon?: CircleStatusIcon;
  readonly proposed?: boolean;
  readonly examples?: ReadonlyArray<string>;
}

const status = (options: StatusOptions): CircleStatusSource => ({
  id: `status-${options.id}`,
  phase: options.phase,
  label: options.label,
  icon: options.icon ?? null,
  state: options.proposed ? "proposed" : "active",
  examplePostIds: [...(options.examples ?? [])],
  position: options.position,
});

const ACTIVE = [
  status({ id: "needs-spec", phase: "discussing", label: "Needs a spec", position: 1 }),
  status({ id: "legal", phase: "waiting", label: "Waiting on legal", position: 2, icon: "scale" }),
  status({ id: "review", phase: "doing", label: "In review", position: 3 }),
  status({ id: "shipping", phase: "doing", label: "Shipping", position: 4, icon: "rocket" }),
  status({ id: "shipped", phase: "done", label: "Shipped", position: 5, icon: "package" }),
];

const PROPOSALS = [
  status({
    id: "blocked-design",
    phase: "waiting",
    label: "Blocked on design",
    position: 6,
    proposed: true,
    examples: ["post-onboarding", "post-pricing", "post-empty-states", "post-settings"],
  }),
  status({
    id: "qa",
    phase: "doing",
    label: "In QA",
    position: 7,
    proposed: true,
    examples: ["post-sso", "post-typing", "post-status-page"],
  }),
];

const labelsIn = (set: ReturnType<typeof circleStatusSet>, phase: string) =>
  Array.findFirst(set.groups, (group) => group.phase === phase).pipe(
    Option.map((group) => Array.map(group.statuses, ({ label }) => label)),
    Option.getOrElse(() => []),
  );

describe("circleStatusSet", () => {
  it("keeps every loop phase in order, even with no statuses of its own", () => {
    const set = circleStatusSet([]);

    expect(Array.map(set.groups, ({ phase }) => phase)).toEqual([...LOOP_PHASES]);
    expect(set.customCount).toBe(0);
    expect(set.proposals).toEqual([]);
  });

  it("files active statuses under their phase by position and lists proposals apart", () => {
    const set = circleStatusSet([...Array.reverse(ACTIVE), ...PROPOSALS]);

    expect(labelsIn(set, "doing")).toEqual(["In review", "Shipping"]);
    expect(labelsIn(set, "waiting")).toEqual(["Waiting on legal"]);
    expect(labelsIn(set, "quiet")).toEqual([]);
    expect(Array.map(set.proposals, ({ label }) => label)).toEqual(["Blocked on design", "In QA"]);
    expect(set.customCount).toBe(ACTIVE.length);
  });

  it("leaves dismissed and removed statuses out", () => {
    const [first, second] = ACTIVE;
    const set = circleStatusSet([
      { ...first, state: "dismissed" },
      { ...second, state: "removed" },
    ]);

    expect(set.customCount).toBe(0);
    expect(set.proposals).toEqual([]);
  });
});

describe("proposalExamples", () => {
  it("shows at most three distinct example conversations and counts every distinct one", () => {
    const [proposal] = PROPOSALS;

    expect(proposalExamples(proposal)).toEqual([
      "post-onboarding",
      "post-pricing",
      "post-empty-states",
    ]);
    expect(proposalEvidenceCount(proposal)).toBe(4);
    expect(
      proposalExamples({ ...proposal, examplePostIds: ["post-a", "post-a", "post-b"] }),
    ).toEqual(["post-a", "post-b"]);
  });
});

describe("committedLabel", () => {
  it("trims the draft and skips empty or unchanged names", () => {
    expect(committedLabel({ draft: "  In QA  ", current: "QA" })).toEqual(Option.some("In QA"));
    expect(committedLabel({ draft: "   ", current: "QA" })).toEqual(Option.none());
    expect(committedLabel({ draft: "QA ", current: "QA" })).toEqual(Option.none());
  });

  it("never sends a name longer than the schema allows", () => {
    const long = "x".repeat(TITLE_LIMIT + 10);

    expect(
      Option.map(committedLabel({ draft: long, current: "QA" }), (label) => label.length),
    ).toEqual(Option.some(TITLE_LIMIT));
  });
});

describe("checkNewStatus", () => {
  const takenLabels = activeLabels(circleStatusSet([...ACTIVE, ...PROPOSALS]));

  it("counts only active statuses as taken", () => {
    expect(takenLabels).toContain("In review");
    expect(takenLabels).not.toContain("In QA");
  });

  it("trims a fresh label and waits for something to save", () => {
    expect(checkNewStatus({ draft: "  Ready to ship ", takenLabels })).toEqual(
      NewStatusCheck.Ready({ label: "Ready to ship" }),
    );
    expect(checkNewStatus({ draft: "   ", takenLabels })).toEqual(NewStatusCheck.Empty());
    expect(checkNewStatus({ draft: "In QA", takenLabels })).toEqual(
      NewStatusCheck.Ready({ label: "In QA" }),
    );
  });

  it("rejects a label an active status already uses, ignoring case", () => {
    expect(checkNewStatus({ draft: "in REVIEW", takenLabels })).toEqual(
      NewStatusCheck.Taken({ label: "in REVIEW" }),
    );
  });
});
