import type { AllParts } from "$lib/components/agents/parts/types";
import type { HarnessAgentCallStep, HarnessStepPart } from "./types";
import { Option } from "effect";
import { describe, expect, it } from "vitest";
import { agentCallPhase, agentStatusLabel, getAgentCallActivity } from "./agentCallActivity";
import { harnessTurnItems } from "./harnessCoverageFixtures";
import { normalizeHarnessItem } from "./harnessItems";
import { getHarnessStepActivity } from "./harnessStepActivity";

const LIVE = { live: true };

const AGENT_ID = "abaab2e3eec37b986";

const THREADS = ["thread-1", "thread-2", "thread-3"];

const tool = (type: string, fields: Record<string, unknown>) => ({
  type,
  toolCallId: `${type}-1`,
  state: "output-available",
  providerExecuted: true,
  ...fields,
});

const stepPart = (part: unknown) => {
  const [normalized] = normalizeHarnessItem(part as AllParts, LIVE);

  return normalized as HarnessStepPart;
};

const previewPart = (part: unknown) => {
  const [item] = harnessTurnItems([{ type: "step-start" }, part]).items;

  return stepPart(item?.part);
};

const callStep = (part: HarnessStepPart) => part.step as HarnessAgentCallStep;

const labelOf = (part: unknown) => getHarnessStepActivity(stepPart(part)).label;

const named = (part: unknown, name: string) => {
  const step = stepPart(part);

  return getAgentCallActivity({
    step: callStep(step),
    phase: agentCallPhase(step, callStep(step)),
    name: Option.some(name),
  }).label;
};

const sendMessage = (output: unknown, state = "output-available") =>
  tool("tool-SendMessage", {
    state,
    input: { to: AGENT_ID, summary: "Check the cap", message: "Check the retry cap too." },
    ...(output === undefined ? {} : { output }),
  });

const DELIVERED = {
  success: true,
  message: `Message queued for delivery to ${AGENT_ID} at its next tool round.`,
  pin: { id: AGENT_ID },
};

const waitAgent = (output: unknown, targets: ReadonlyArray<string> = THREADS) =>
  tool("tool-wait_agent", { input: { targets }, output });

describe("Claude Code's SendMessage", () => {
  it("becomes a message step aimed at the agent it pinned", () => {
    expect(stepPart(sendMessage(DELIVERED))).toMatchObject({
      type: "harness-step",
      toolName: "SendMessage",
      step: {
        kind: "agentCall",
        action: "message",
        targets: [{ agentIds: [AGENT_ID] }],
        message: "Check the retry cap too.",
        undelivered: false,
      },
    });
    expect(labelOf(sendMessage(DELIVERED))).toBe("Messaged a subagent.");
  });

  it("tries the pinned id, the resumed id, then the recipient", () => {
    const step = callStep(
      stepPart(
        tool("tool-SendMessage", {
          input: { to: "auditor", message: "Go on." },
          output: { success: true, resumedAgentId: AGENT_ID, pin: { id: "pinned" } },
        }),
      ),
    );

    expect(step.targets).toStrictEqual([{ agentIds: ["pinned", AGENT_ID, "auditor"] }]);
  });

  it("reads a send that returned success false as not delivered, with the CLI's reason", () => {
    const part = stepPart(
      sendMessage({ success: false, message: "Agent was stopped by the user." }),
    );

    expect(part.state).toBe("output-available");
    expect(callStep(part)).toMatchObject({
      undelivered: true,
      reason: "Agent was stopped by the user.",
    });
    expect(getHarnessStepActivity(part)).toMatchObject({
      icon: { type: "alert" },
      label: "Couldn't message a subagent.",
    });
  });

  it("names the subagent once its task row is known", () => {
    expect(named(sendMessage(DELIVERED), "audit the webhook retries")).toBe(
      "Messaged the subagent to audit the webhook retries.",
    );
    expect(named(sendMessage(undefined, "input-available"), "audit the retries.")).toBe(
      "Messaging the subagent to audit the retries…",
    );
  });

  it("keeps a long message's detail behind its preview", () => {
    const part = previewPart(
      tool("tool-SendMessage", {
        input: { to: AGENT_ID, message: "m".repeat(900) },
        output: DELIVERED,
      }),
    );

    expect(part.hasDetail).toBe(true);
    expect(callStep(part).message).toBe(`${"m".repeat(511)}…`);
  });
});

describe("Codex's subagent tools", () => {
  it("messages one target", () => {
    const part = stepPart(
      tool("tool-send_input", {
        input: { target: "thread-1", message: "Now reply ping." },
        output: { agents: [{ agentId: "thread-1", status: "running" }] },
      }),
    );

    expect(callStep(part)).toMatchObject({
      action: "message",
      targets: [{ agentIds: ["thread-1"], status: "running" }],
      message: "Now reply ping.",
    });
    expect(getHarnessStepActivity(part).label).toBe("Messaged a subagent.");
  });

  it("counts a wait on several subagents and joins each one's state", () => {
    const part = stepPart(
      waitAgent({
        timedOut: false,
        agents: [
          { agentId: "thread-1", status: "completed", message: "pong" },
          { agentId: "thread-3", status: "errored" },
        ],
      }),
    );

    expect(callStep(part).targets).toMatchObject([
      { agentIds: ["thread-1"], status: "completed", reply: "pong" },
      { agentIds: ["thread-2"] },
      { agentIds: ["thread-3"], status: "errored" },
    ]);
    expect(getHarnessStepActivity(part).label).toBe("Waited for 3 subagents.");
  });

  it("says when a wait timed out", () => {
    expect(labelOf(waitAgent({ timedOut: true, agents: [] }))).toBe(
      "Timed out waiting for 3 subagents.",
    );
    expect(named(waitAgent({ timedOut: true, agents: [] }, ["thread-1"]), "reply pong")).toBe(
      "Timed out waiting for the subagent to reply pong.",
    );
  });

  it("waits with an ellipsis while the call runs", () => {
    expect(
      labelOf(tool("tool-wait_agent", { state: "input-available", input: { targets: THREADS } })),
    ).toBe("Waiting for 3 subagents…");
  });

  it.each([
    ["tool-close_agent", "Closed a subagent."],
    ["tool-resume_agent", "Resumed a subagent."],
  ])("names %s's action", (type, label) => {
    expect(
      labelOf(
        tool(type, {
          input: { target: "thread-1" },
          output: { agents: [{ agentId: "thread-1", status: "shutdown" }] },
        }),
      ),
    ).toBe(label);
  });

  it("falls back to the agents it reported when the targets are missing", () => {
    const step = callStep(
      stepPart(
        tool("tool-close_agent", {
          input: {},
          output: { agents: [{ agentId: "thread-2", status: "shutdown" }] },
        }),
      ),
    );

    expect(step.targets).toMatchObject([{ agentIds: ["thread-2"], status: "shutdown" }]);
  });

  it("keeps Codex's spawn on the subagent step", () => {
    expect(
      stepPart(
        tool("tool-Agent", {
          input: { description: "Reply pong", prompt: "Reply pong", reasoningEffort: "medium" },
          output: { status: "async_launched", isAsync: true, agentId: "thread-1" },
        }),
      ),
    ).toMatchObject({ step: { kind: "subagent", agentId: "thread-1", background: true } });
  });
});

describe("agent states", () => {
  it("words the states Codex reports and hides the rest", () => {
    expect(Option.getOrUndefined(agentStatusLabel("completed"))).toBe("Finished");
    expect(Option.getOrUndefined(agentStatusLabel("shutdown"))).toBe("Closed");
    expect(Option.isNone(agentStatusLabel("somethingNew"))).toBe(true);
    expect(Option.isNone(agentStatusLabel(undefined))).toBe(true);
  });
});
