import { CIRCLE_STATUS_ICONS, LOOP_PHASES } from "@reintersect/effect/schema";
import { CONVERSATION_TITLE_MAX_LENGTH } from "@reintersect/zero/mutations";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { STORY_ACTIVE_STATUSES, STORY_PROPOSALS } from "./settingsStoryFixtures";
import { STATUS_ICONS, statusIconFrom } from "./statusIcons";
import {
  activeLabels,
  checkNewStatus,
  circleStatusSet,
  committedLabel,
  NewStatusCheck,
  proposalExamples,
} from "./statusSet";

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
    const set = circleStatusSet([...Array.reverse(STORY_ACTIVE_STATUSES), ...STORY_PROPOSALS]);

    expect(labelsIn(set, "doing")).toEqual(["In review", "Shipping"]);
    expect(labelsIn(set, "waiting")).toEqual(["Waiting on legal"]);
    expect(labelsIn(set, "quiet")).toEqual([]);
    expect(Array.map(set.proposals, ({ label }) => label)).toEqual(["Blocked on design", "In QA"]);
    expect(set.customCount).toBe(STORY_ACTIVE_STATUSES.length);
  });

  it("leaves dismissed and removed statuses out", () => {
    const [first, second] = STORY_ACTIVE_STATUSES;
    const set = circleStatusSet([
      { ...first, state: "dismissed" },
      { ...second, state: "removed" },
    ]);

    expect(set.customCount).toBe(0);
    expect(set.proposals).toEqual([]);
  });
});

describe("proposalExamples", () => {
  it("shows at most three distinct example conversations", () => {
    const [proposal] = STORY_PROPOSALS;

    expect(proposalExamples(proposal)).toEqual([
      "post-onboarding",
      "post-pricing",
      "post-empty-states",
    ]);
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
    const long = "x".repeat(CONVERSATION_TITLE_MAX_LENGTH + 10);

    expect(
      Option.map(committedLabel({ draft: long, current: "QA" }), (label) => label.length),
    ).toEqual(Option.some(CONVERSATION_TITLE_MAX_LENGTH));
  });
});

describe("checkNewStatus", () => {
  const takenLabels = activeLabels(circleStatusSet([...STORY_ACTIVE_STATUSES, ...STORY_PROPOSALS]));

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

  it("takes a long label whole", () => {
    const long = "Waiting on legal review from Northwind's procurement team";

    expect(checkNewStatus({ draft: long, takenLabels })).toEqual(
      NewStatusCheck.Ready({ label: long }),
    );
  });

  it("flags a label an active status already uses, ignoring case", () => {
    expect(checkNewStatus({ draft: "in REVIEW", takenLabels })).toEqual(
      NewStatusCheck.Taken({ label: "in REVIEW" }),
    );
  });
});

describe("status icons", () => {
  it("draws every icon on the allowlist and decodes only those names", () => {
    expect(Object.keys(STATUS_ICONS).sort()).toEqual([...CIRCLE_STATUS_ICONS].sort());
    expect(statusIconFrom("rocket")).toEqual(Option.some("rocket"));
    expect(statusIconFrom("not-an-icon")).toEqual(Option.none());
    expect(statusIconFrom(null)).toEqual(Option.none());
  });
});
