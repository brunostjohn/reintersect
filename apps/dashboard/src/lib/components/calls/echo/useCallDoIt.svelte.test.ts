import type { CallDoIt, CallLiveItem } from "$lib/components/calls/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ECHO_FIXTURES } from "./echoFixtures";
import { useCallDoIt } from "./useCallDoIt.svelte";

const state = vi.hoisted(() => ({
  blocked: false,
  ready: true,
  selection: { provider: "anthropic", modelId: "model-1", reasoningEffort: "medium" } as
    | { provider: string; modelId: string; reasoningEffort: string }
    | undefined,
  client: { type: "success" } as { type: string; error?: { message: string } },
  server: { type: "success" } as { type: string; error?: { message: string } },
}));

const mutate = vi.hoisted(() => vi.fn());
const capture = vi.hoisted(() => vi.fn());
const openAgentRunsFor = vi.hoisted(() => vi.fn());

vi.mock("$lib/components/zero", () => ({
  useZero: () => ({
    mutate: (args: unknown) => {
      mutate(args);
      return { client: Promise.resolve(state.client), server: Promise.resolve(state.server) };
    },
  }),
}));
vi.mock("@reintersect/zero", () => ({
  mutators: { ai: { executePost: (args: unknown) => ({ executePost: args }) } },
}));
vi.mock("$lib/components/agents/hooks", () => ({
  useModelProviderGate: () => ({
    get blocked() {
      return state.blocked;
    },
  }),
}));
vi.mock("$lib/components/agents/composer", () => ({
  DefaultAgentModelStore: class DefaultAgentModelStore {
    get ready() {
      return state.ready;
    }

    get selection() {
      return state.selection;
    }
  },
}));
vi.mock("$lib/components/authGuard/context", () => ({ useAuthContext: () => ({ userId: "u1" }) }));
vi.mock("$lib/analytics", () => ({ analytics: { capture } }));
vi.mock("$lib/analytics/session", () => ({ currentAnalyticsSessionId: () => undefined }));
vi.mock("$lib/components/teams/postView/agentRuns", () => ({ openAgentRunsFor }));

const relay = { doIts: [] as CallDoIt[] };

const OPTIONS = {
  callId: "call-1",
  postId: "post-1",
  teamId: "team-1",
  doIts: () => relay.doIts,
};

const RIVAL_RUN: CallDoIt = {
  echoId: "echo-request",
  memberId: "m2",
  name: "Grace",
  conversationId: "conversation-2",
  task: "Get the Q2 numbers",
  state: "running",
  summary: null,
  startedAt: 1000,
  finishedAt: null,
};

const ASK: CallLiveItem = {
  id: "call-1_ask_31",
  kind: "ask",
  status: "open",
  text: "Pull last month's churn numbers",
  quote: "can someone pull last month's churn",
  seq: 31,
  atMs: 300_000,
  speakerIdentity: "member:m2",
  speakerName: "Grace",
  ownerParticipantId: null,
  ownerIdentity: null,
  ownerName: null,
  ownerMemberId: null,
  addresseeMemberId: null,
  addresseeName: null,
  reachesAt: null,
  createdAt: 1000,
};

beforeEach(() => {
  relay.doIts = [];
  state.blocked = false;
  state.ready = true;
  state.selection = { provider: "anthropic", modelId: "model-1", reasoningEffort: "medium" };
  state.client = { type: "success" };
  state.server = { type: "success" };
  mutate.mockClear();
  capture.mockClear();
  openAgentRunsFor.mockClear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useCallDoIt", () => {
  it("starts an execute run with the task and the call window, and reports the tap", async () => {
    await expect(useCallDoIt(OPTIONS).start(ECHO_FIXTURES.request)).resolves.toBe("started");

    expect(mutate).toHaveBeenCalledWith({
      executePost: expect.objectContaining({
        postId: "post-1",
        modelProvider: "anthropic",
        modelId: "model-1",
        note: {
          type: "doc",
          content: [{ type: "paragraph", content: [{ type: "text", text: "Get the Q2 numbers" }] }],
        },
        call: { callId: "call-1", echoId: "echo-request", fromMs: 1_750_000, toMs: 1_870_000 },
      }),
    });
    expect(capture).toHaveBeenCalledWith(
      "post_execute_submitted",
      expect.objectContaining({ source: "call_request", call_id: "call-1", skipped_dialog: true }),
    );
    expect(openAgentRunsFor).toHaveBeenCalledWith("post-1");
  });

  it("starts an item with its text, the window around it and the item id as the claim", async () => {
    await expect(useCallDoIt(OPTIONS).startItem(ASK)).resolves.toBe("started");

    expect(mutate).toHaveBeenCalledWith({
      executePost: expect.objectContaining({
        note: {
          type: "doc",
          content: [
            {
              type: "paragraph",
              content: [{ type: "text", text: "Pull last month's churn numbers" }],
            },
          ],
        },
        call: { callId: "call-1", echoId: "call-1_ask_31", fromMs: 190_000, toMs: 310_000 },
      }),
    });
    expect(capture).toHaveBeenCalledWith(
      "post_execute_submitted",
      expect.objectContaining({ source: "call_item", call_id: "call-1" }),
    );
  });

  it("says someone else has an item when its run arrives after a refused start", async () => {
    vi.useFakeTimers();
    state.server = { type: "error", error: { message: "Effect Error" } };

    const outcome = useCallDoIt(OPTIONS).startItem(ASK);

    await vi.advanceTimersByTimeAsync(500);
    relay.doIts = [{ ...RIVAL_RUN, echoId: ASK.id }];
    await vi.advanceTimersByTimeAsync(200);

    await expect(outcome).resolves.toBe("taken");
    expect(capture).not.toHaveBeenCalled();
  });

  it("says someone else won when a refused start is followed by their run's relay", async () => {
    vi.useFakeTimers();
    state.server = { type: "error", error: { message: "Effect Error" } };

    const outcome = useCallDoIt(OPTIONS).start(ECHO_FIXTURES.request);

    await vi.advanceTimersByTimeAsync(1000);
    relay.doIts = [RIVAL_RUN];
    await vi.advanceTimersByTimeAsync(200);

    await expect(outcome).resolves.toBe("taken");
    expect(openAgentRunsFor).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
  });

  it("fails a refused start when no run for this request arrives within three seconds", async () => {
    vi.useFakeTimers();
    state.server = { type: "error", error: { message: "Effect Error" } };
    relay.doIts = [{ ...RIVAL_RUN, echoId: "echo-other" }];

    const outcome = useCallDoIt(OPTIONS).start(ECHO_FIXTURES.request);

    await vi.advanceTimersByTimeAsync(3100);

    await expect(outcome).resolves.toBe("failed");
    expect(openAgentRunsFor).not.toHaveBeenCalled();
    expect(capture).not.toHaveBeenCalled();
  });

  it("retries rather than asking for a model while the model store is still loading", async () => {
    state.ready = false;
    state.selection = undefined;

    await expect(useCallDoIt(OPTIONS).start(ECHO_FIXTURES.request)).resolves.toBe("failed");
    expect(mutate).not.toHaveBeenCalled();
  });

  it("fails without writing when the optimistic write fails", async () => {
    state.client = { type: "error", error: { message: "offline" } };

    await expect(useCallDoIt(OPTIONS).start(ECHO_FIXTURES.request)).resolves.toBe("failed");
    expect(capture).not.toHaveBeenCalled();
  });

  it("asks for a model instead of starting when none is usable", async () => {
    state.blocked = true;
    const doIt = useCallDoIt(OPTIONS);

    await expect(doIt.start(ECHO_FIXTURES.request)).resolves.toBe("noModel");
    expect(doIt.blocked).toBe(true);
    expect(mutate).not.toHaveBeenCalled();

    state.blocked = false;
    state.selection = undefined;

    await expect(useCallDoIt(OPTIONS).start(ECHO_FIXTURES.request)).resolves.toBe("noModel");
  });
});
