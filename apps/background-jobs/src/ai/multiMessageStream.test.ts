import type { UIMessage, UIMessageChunk } from "ai";
import { readUIMessageStream, validateUIMessages } from "ai";
import { describe, expect, it, vi } from "vitest";

const chunkStream = (chunks: ReadonlyArray<UIMessageChunk>) =>
  new ReadableStream<UIMessageChunk>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });

const textOf = (message: UIMessage | undefined) =>
  (message?.parts ?? []).flatMap((part) => (part.type === "text" ? [part.text] : [])).join("");

describe("patched multi-message UI stream folding", () => {
  it("preserves reasoning and step timestamps through message validation", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(1_700_000_000_000);

    try {
      const chunks: ReadonlyArray<UIMessageChunk> = [
        { type: "start", messageId: "message-timing" },
        { type: "start-step" },
        { type: "reasoning-start", id: "reasoning-1" },
        { type: "reasoning-delta", id: "reasoning-1", delta: "Thinking" },
        { type: "reasoning-end", id: "reasoning-1" },
        { type: "finish-step" },
        { type: "finish" },
      ];
      const messages = await Array.fromAsync(readUIMessageStream({ stream: chunkStream(chunks) }));
      const message = messages.at(-1);

      expect(message?.parts).toEqual([
        { type: "step-start", startedAt: 1_700_000_000_000 },
        expect.objectContaining({
          type: "reasoning",
          text: "Thinking",
          state: "done",
          startedAt: 1_700_000_000_000,
          finishedAt: 1_700_000_000_000,
        }),
      ]);
      expect(await validateUIMessages({ messages: [message] })).toEqual([message]);
    } finally {
      now.mockRestore();
    }
  });

  it("resets the folded message when a second start carries a new id", async () => {
    const chunks: ReadonlyArray<UIMessageChunk> = [
      { type: "start", messageId: "message-a" },
      { type: "start-step" },
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: "first segment" },
      { type: "text-end", id: "t1" },
      { type: "finish-step" },
      { type: "finish" },
      { type: "start", messageId: "message-b" },
      { type: "start-step" },
      { type: "text-start", id: "t2" },
      { type: "text-delta", id: "t2", delta: "second segment" },
      { type: "text-end", id: "t2" },
      { type: "finish-step" },
      { type: "finish" },
    ];

    const snapshots: UIMessage[] = [];
    for await (const message of readUIMessageStream({ stream: chunkStream(chunks) })) {
      snapshots.push(structuredClone(message));
    }

    const lastOfA = snapshots.filter((message) => message.id === "message-a").at(-1);
    const lastOfB = snapshots.filter((message) => message.id === "message-b").at(-1);

    expect(textOf(lastOfA)).toBe("first segment");
    expect(textOf(lastOfB)).toBe("second segment");
    expect(snapshots.at(-1)?.id).toBe("message-b");
  });

  it("keeps appending when a start repeats the same id", async () => {
    const chunks: ReadonlyArray<UIMessageChunk> = [
      { type: "start", messageId: "message-a" },
      { type: "start-step" },
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: "one" },
      { type: "text-end", id: "t1" },
      { type: "start", messageId: "message-a" },
      { type: "text-start", id: "t2" },
      { type: "text-delta", id: "t2", delta: " two" },
      { type: "text-end", id: "t2" },
      { type: "finish" },
    ];

    const snapshots: UIMessage[] = [];
    for await (const message of readUIMessageStream({ stream: chunkStream(chunks) })) {
      snapshots.push(structuredClone(message));
    }

    expect(textOf(snapshots.at(-1))).toBe("one two");
  });
});
