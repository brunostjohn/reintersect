import { describe, expect, it } from "vitest";
import {
  QUEUE_PAUSE_HINTS,
  resolveQueuePanelPresence,
  resolveQueuePauseReason,
  sortTodosForDisplay,
} from "./queuePanelState";

describe("resolveQueuePanelPresence", () => {
  it("hides the panel when nothing is queued and no todos exist", () => {
    expect(resolveQueuePanelPresence({ queueCount: 0, todoCount: 0 })).toStrictEqual({
      showQueue: false,
      showTodos: false,
      sectioned: false,
      visible: false,
    });
  });

  it("shows a single queue list without sections", () => {
    expect(resolveQueuePanelPresence({ queueCount: 3, todoCount: 0 })).toMatchObject({
      showQueue: true,
      sectioned: false,
      visible: true,
    });
  });

  it("shows a single todo list without sections", () => {
    expect(resolveQueuePanelPresence({ queueCount: 0, todoCount: 4 })).toMatchObject({
      showTodos: true,
      sectioned: false,
      visible: true,
    });
  });

  it("splits into sections when both exist", () => {
    expect(resolveQueuePanelPresence({ queueCount: 2, todoCount: 5 })).toMatchObject({
      sectioned: true,
      visible: true,
    });
  });

  it("stays hidden in compact mode when nothing is queued and no todos exist", () => {
    expect(resolveQueuePanelPresence({ queueCount: 0, todoCount: 0, compact: true })).toStrictEqual(
      {
        showQueue: false,
        showTodos: false,
        sectioned: false,
        visible: false,
      },
    );
  });

  it("sections a lone queue list in compact mode", () => {
    expect(resolveQueuePanelPresence({ queueCount: 3, todoCount: 0, compact: true })).toStrictEqual(
      {
        showQueue: true,
        showTodos: false,
        sectioned: true,
        visible: true,
      },
    );
  });

  it("sections a lone todo list in compact mode", () => {
    expect(resolveQueuePanelPresence({ queueCount: 0, todoCount: 4, compact: true })).toStrictEqual(
      {
        showQueue: false,
        showTodos: true,
        sectioned: true,
        visible: true,
      },
    );
  });

  it("stays visible for an unavailable queue with nothing to show", () => {
    expect(
      resolveQueuePanelPresence({ queueCount: 0, todoCount: 0, unavailable: true }),
    ).toStrictEqual({
      showQueue: false,
      showTodos: false,
      sectioned: false,
      visible: true,
    });
  });

  it("sections an unavailable queue in compact mode", () => {
    expect(
      resolveQueuePanelPresence({ queueCount: 0, todoCount: 0, compact: true, unavailable: true }),
    ).toStrictEqual({
      showQueue: false,
      showTodos: false,
      sectioned: true,
      visible: true,
    });
  });

  it("keeps both sections in compact mode", () => {
    expect(resolveQueuePanelPresence({ queueCount: 2, todoCount: 5, compact: true })).toMatchObject(
      {
        showQueue: true,
        showTodos: true,
        sectioned: true,
      },
    );
  });
});

describe("sortTodosForDisplay", () => {
  const todo = (id: string, status: "pending" | "in_progress" | "completed") => ({ id, status });

  it("sinks completed todos to the bottom while preserving relative order", () => {
    const sorted = sortTodosForDisplay([
      todo("a", "completed"),
      todo("b", "in_progress"),
      todo("c", "pending"),
      todo("d", "completed"),
      todo("e", "pending"),
    ]);

    expect(sorted.map(({ id }) => id)).toStrictEqual(["b", "c", "e", "a", "d"]);
  });

  it("returns the original list when nothing is completed", () => {
    const todos = [todo("a", "in_progress"), todo("b", "pending")];

    expect(sortTodosForDisplay(todos)).toBe(todos);
  });

  it("keeps an all-completed list in todo order", () => {
    const sorted = sortTodosForDisplay([todo("a", "completed"), todo("b", "completed")]);

    expect(sorted.map(({ id }) => id)).toStrictEqual(["a", "b"]);
  });
});

describe("resolveQueuePauseReason", () => {
  it("stays quiet without pending items", () => {
    expect(resolveQueuePauseReason({ queueCount: 0, queuePausedAt: 1, hasError: true })).toBe(null);
  });

  it("stays quiet while the queue is flowing", () => {
    expect(resolveQueuePauseReason({ queueCount: 2, queuePausedAt: null, hasError: false })).toBe(
      null,
    );
  });

  it("reports an error pause", () => {
    expect(resolveQueuePauseReason({ queueCount: 2, queuePausedAt: 1, hasError: true })).toBe(
      "error",
    );
  });

  it("reports a stop pause", () => {
    expect(resolveQueuePauseReason({ queueCount: 2, queuePausedAt: 1, hasError: false })).toBe(
      "stopped",
    );
  });
});

describe("QUEUE_PAUSE_HINTS", () => {
  it("tells you how each pause ends", () => {
    expect(QUEUE_PAUSE_HINTS.error).toBe("Queue paused after an error. Resume to keep sending.");
    expect(QUEUE_PAUSE_HINTS.stopped).toBe("Queue paused. Resume to keep sending.");
  });
});
