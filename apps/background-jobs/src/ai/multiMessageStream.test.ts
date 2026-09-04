import type { UIMessage, UIMessageChunk } from "ai";
import { readUIMessageStream } from "ai";
import { describe, expect, it } from "vitest";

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
