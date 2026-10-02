import type { ConversationActivityInputs, ConversationTask } from "./types";
import { flushSync } from "svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConversationActivity } from "./conversationActivity.svelte";
import { conversationTask } from "./taskFixtures";

type QueryName = "conversationTasks" | "conversationRunningTasks";

interface NamedQuery {
  readonly name: QueryName;
  readonly args: unknown;
}

const mocks = vi.hoisted(() => ({
  rows: {} as Partial<Record<string, ReadonlyArray<unknown>>>,
  loading: {} as Partial<Record<string, boolean>>,
  errors: {} as Partial<Record<string, unknown>>,
  queries: [] as Array<() => NamedQuery | undefined>,
  refetched: [] as string[],
}));

vi.mock("@reintersect/zero", () => ({
  getAgentConversationOpenQueries: (args: { conversationId: string; activity?: boolean }) =>
    args.activity === true
      ? {
          tasks: { name: "conversationTasks", args: { conversationId: args.conversationId } },
          runningTasks: {
            name: "conversationRunningTasks",
            args: { conversationId: args.conversationId },
          },
        }
      : { tasks: undefined, runningTasks: undefined },
}));

vi.mock("$lib/components/zero", () => ({
  useZeroQuery: (query: () => NamedQuery | undefined) => {
    mocks.queries.push(query);

    const name = () => query()?.name;

    return {
      get current() {
        const current = name();

        return current === undefined ? undefined : mocks.rows[current];
      },
      get loading() {
        const current = name();

        return current !== undefined && (mocks.loading[current] ?? false);
      },
      get error() {
        const current = name();

        return current === undefined ? undefined : mocks.errors[current];
      },
      refetch: () => {
        const current = name();

        if (current !== undefined) mocks.refetched.push(current);
      },
    };
  },
}));

const ROWS: ReadonlyArray<ConversationTask> = [
  conversationTask({
    id: "agent-newest",
    kind: "Subagent",
    toolCallId: "toolu_newest",
    startedAt: 9000,
  }),
  conversationTask({
    id: "server",
    kind: "BackgroundCommand",
    toolCallId: "toolu_server",
    startedAt: 4000,
  }),
  conversationTask({
    id: "agent-done",
    kind: "Subagent",
    toolCallId: "toolu_done",
    state: "Completed",
    startedAt: 1000,
    finishedAt: 3000,
  }),
];

const OLD_DEV_SERVER = conversationTask({
  id: "dev-server",
  kind: "Command",
  commandId: "command-dev",
  continuationState: "AwaitingCompletion",
  startedAt: 500,
});

const withActivity = (
  inputs: ConversationActivityInputs,
  assert: (activity: ConversationActivity) => void,
) => {
  const dispose = $effect.root(() => {
    const activity = new ConversationActivity(() => inputs);

    flushSync();
    assert(activity);
  });

  dispose();
};

const subscribed = () => mocks.queries.map((query) => query());

beforeEach(() => {
  mocks.rows = {
    conversationTasks: ROWS,
    conversationRunningTasks: ROWS.filter(({ state }) => state === "Running"),
  };
  mocks.loading = {};
  mocks.errors = {};
  mocks.queries = [];
  mocks.refetched = [];
});

describe("ConversationActivity", () => {
  it("subscribes to the recent and the running task rows only once it has an id", () => {
    withActivity({ conversationId: undefined, turnLive: false }, () => {
      expect(subscribed()).toStrictEqual([undefined, undefined]);
    });

    mocks.queries = [];

    withActivity({ conversationId: "conversation-1", turnLive: false }, () => {
      expect(subscribed()).toStrictEqual([
        { name: "conversationTasks", args: { conversationId: "conversation-1" } },
        { name: "conversationRunningTasks", args: { conversationId: "conversation-1" } },
      ]);
    });
  });

  it("subscribes to nothing and lists nothing while switched off", () => {
    withActivity(
      { conversationId: "conversation-1", turnLive: true, enabled: false },
      (activity) => {
        expect(subscribed()).toStrictEqual([undefined, undefined]);
        expect(activity.tasks).toStrictEqual([]);
      },
    );
  });

  it("keeps every row newest first", () => {
    withActivity({ conversationId: "conversation-1", turnLive: true }, (activity) => {
      expect(activity.tasks.map(({ id }) => id)).toStrictEqual([
        "agent-newest",
        "server",
        "agent-done",
      ]);
    });
  });

  it("keeps a running task that fell out of the recent window, once", () => {
    mocks.rows = {
      conversationTasks: ROWS,
      conversationRunningTasks: [
        ...ROWS.filter(({ state }) => state === "Running"),
        OLD_DEV_SERVER,
      ],
    };

    withActivity({ conversationId: "conversation-1", turnLive: true }, (activity) => {
      expect(activity.tasks.map(({ id }) => id)).toStrictEqual([
        "agent-newest",
        "server",
        "agent-done",
        "dev-server",
      ]);
      expect(activity.byId("dev-server")?.commandId).toBe("command-dev");
    });
  });

  it("looks rows up by id, by tool call, and by the step kind that owns them", () => {
    withActivity({ conversationId: "conversation-1", turnLive: true }, (activity) => {
      expect(activity.byId("server")?.kind).toBe("BackgroundCommand");
      expect(activity.byToolCallId("toolu_done")?.id).toBe("agent-done");
      expect(activity.stepTask({ toolCallId: "toolu_done", kind: "Subagent" })?.id).toBe(
        "agent-done",
      );
      expect(activity.stepTask({ toolCallId: "toolu_server", kind: "Subagent" })).toBeUndefined();
      expect(activity.byToolCallId("toolu_missing")).toBeUndefined();
    });
  });

  it("reports loading and failure from either query and whether the turn is live", () => {
    mocks.rows = {};
    mocks.loading = { conversationRunningTasks: true };

    withActivity({ conversationId: "conversation-1", turnLive: true }, (activity) => {
      expect(activity.tasks).toStrictEqual([]);
      expect(activity.loading).toBe(true);
      expect(activity.failed).toBe(false);
      expect(activity.turnLive).toBe(true);
    });

    mocks.loading = {};
    mocks.errors = { conversationTasks: new Error("connection closed") };

    withActivity({ conversationId: "conversation-1", turnLive: false }, (activity) => {
      expect(activity.loading).toBe(false);
      expect(activity.failed).toBe(true);
      expect(activity.turnLive).toBe(false);
    });
  });

  it("retries both queries", () => {
    withActivity({ conversationId: "conversation-1", turnLive: true }, (activity) => {
      activity.retry();

      expect(mocks.refetched).toStrictEqual(["conversationTasks", "conversationRunningTasks"]);
    });
  });
});
