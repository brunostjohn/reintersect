/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import { m } from "@reintersect/copy/messages";
import {
  mergePlan,
  moveToNewPlan,
  moveToPlan,
  renamePlan,
  splitPlan,
  startConversationPlan,
  statusPlan,
  unfilePlan,
} from "./correctionPlans";

const TEAM = "team-1";

const ids = () => {
  const counter = { value: 0 };

  return () => {
    counter.value += 1;

    return `id-${counter.value}`;
  };
};

const scope = () => ({ teamId: TEAM, nextId: ids() });

const PRICING = { postId: "post-pricing", title: "Team price" };
const LAUNCH = { postId: "post-launch", title: "Launch plan" };

describe("moveToPlan", () => {
  it("moves the message and undoes by moving it back to where it was", () => {
    const plan = moveToPlan({ ...scope(), messageIds: ["m-1"], from: PRICING, to: LAUNCH });

    expect(plan.call).toStrictEqual({
      kind: "move",
      args: { teamId: TEAM, messageIds: ["m-1"], toPostId: LAUNCH.postId, correctionId: "id-1" },
    });
    expect(plan.correctionId).toBe("id-1");
    expect(plan.failure).toBe(m.circle_chat_machine_move_failed());
    expect(plan.undo.message).toBe(m.circle_chat_machine_moved({ title: LAUNCH.title }));
    expect(plan.undo.call("undo-1")).toStrictEqual({
      kind: "move",
      args: { teamId: TEAM, messageIds: ["m-1"], toPostId: PRICING.postId, correctionId: "undo-1" },
    });
  });

  it("undoes a move of an unfiled message by unfiling it again", () => {
    const plan = moveToPlan({ ...scope(), messageIds: ["m-1"], from: null, to: LAUNCH });

    expect(plan.undo.call("undo-1")).toMatchObject({ kind: "move", args: { toPostId: null } });
  });
});

describe("unfilePlan", () => {
  it("unfiles and undoes by filing the message back", () => {
    const plan = unfilePlan({ ...scope(), messageIds: ["m-1"], from: PRICING });

    expect(plan.call).toMatchObject({ kind: "move", args: { toPostId: null } });
    expect(plan.undo.message).toBe(m.circle_chat_machine_unfiled({ title: PRICING.title }));
    expect(plan.undo.call("undo-1")).toMatchObject({
      kind: "move",
      args: { messageIds: ["m-1"], toPostId: PRICING.postId, correctionId: "undo-1" },
    });
  });
});

describe("startConversationPlan", () => {
  it("starts a conversation under a fresh id with nothing to undo", () => {
    const plan = startConversationPlan({ ...scope(), messageId: "m-1" });

    expect(plan.call).toStrictEqual({
      kind: "start",
      args: { teamId: TEAM, messageId: "m-1", postId: "id-1", correctionId: "id-2" },
    });
    expect(plan.correctionId).toBe("id-2");
    expect(plan.undo).toBeNull();
  });
});

describe("moveToNewPlan", () => {
  it("undoes a move to a new conversation by merging the new one back", () => {
    const plan = moveToNewPlan({ ...scope(), messageId: "m-1", from: PRICING });

    expect(plan.call).toMatchObject({
      kind: "start",
      args: { postId: "id-1", correctionId: "id-2" },
    });
    expect(plan.undo.message).toBe(m.circle_chat_machine_moved_new());
    expect(plan.undo.call("undo-1")).toStrictEqual({
      kind: "merge",
      args: {
        teamId: TEAM,
        sourcePostId: "id-1",
        targetPostId: PRICING.postId,
        correctionId: "undo-1",
      },
    });
  });
});

describe("splitPlan", () => {
  it("splits into a new conversation and undoes by merging it back into the original", () => {
    const plan = splitPlan({ ...scope(), postId: PRICING.postId, fromMessageId: "m-4" });

    expect(plan.call).toStrictEqual({
      kind: "split",
      args: {
        teamId: TEAM,
        postId: PRICING.postId,
        fromMessageId: "m-4",
        newPostId: "id-1",
        correctionId: "id-2",
      },
    });
    expect(plan.undo.message).toBe(m.circle_chat_machine_split_done());
    expect(plan.undo.call("undo-1")).toStrictEqual({
      kind: "merge",
      args: {
        teamId: TEAM,
        sourcePostId: "id-1",
        targetPostId: PRICING.postId,
        correctionId: "undo-1",
      },
    });
  });
});

describe("mergePlan", () => {
  it("undoes a merge by unmerging the source with the messages it carried", () => {
    const plan = mergePlan({
      ...scope(),
      sourcePostId: PRICING.postId,
      target: LAUNCH,
      messageIds: ["root-a", "root-b"],
    });

    expect(plan.call).toStrictEqual({
      kind: "merge",
      args: {
        teamId: TEAM,
        sourcePostId: PRICING.postId,
        targetPostId: LAUNCH.postId,
        correctionId: "id-1",
      },
    });
    expect(plan.undo.message).toBe(m.circle_chat_machine_merged({ title: LAUNCH.title }));
    expect(plan.undo.call("undo-1")).toStrictEqual({
      kind: "unmerge",
      args: {
        teamId: TEAM,
        postId: PRICING.postId,
        mergeCorrectionId: "id-1",
        messageIds: ["root-a", "root-b"],
        correctionId: "undo-1",
      },
    });
  });
});

describe("renamePlan and statusPlan", () => {
  it("rename with no undo, like the web", () => {
    const plan = renamePlan({ ...scope(), postId: PRICING.postId, title: "Pricing for teams" });

    expect(plan.call).toStrictEqual({
      kind: "rename",
      args: {
        teamId: TEAM,
        postId: PRICING.postId,
        title: "Pricing for teams",
        correctionId: "id-1",
      },
    });
    expect(plan.undo).toBeNull();
  });

  it("set the chosen phase and circle status with fresh change and correction ids", () => {
    const plan = statusPlan({
      ...scope(),
      postId: PRICING.postId,
      option: {
        key: "review",
        phase: "doing",
        circleStatusId: "review",
        label: "Review",
        icon: null,
      },
    });

    expect(plan.call).toStrictEqual({
      kind: "status",
      args: {
        teamId: TEAM,
        postId: PRICING.postId,
        phase: "doing",
        circleStatusId: "review",
        changeId: "id-1",
        correctionId: "id-2",
      },
    });
    expect(plan.failure).toBe(m.circle_chat_machine_status_failed());
    expect(plan.undo).toBeNull();
  });
});
