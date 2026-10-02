import type { AgentUIMessage } from "@reintersect/background-jobs/ai";
import type { ChatStatus, ChatTransport, UIMessageChunk } from "ai";
import { Predicate } from "effect";
import { describe, expect, it } from "vitest";
import { AgentChat } from "./agentChat.svelte";
import { createFrameScheduler } from "./frameScheduler";
import { createLiveParts, reconcileParts } from "./reconcileParts.svelte";

interface SinkCall {
  kind: "schedule" | "flush";
  message: AgentUIMessage | undefined;
  status: ChatStatus;
}

const turn: readonly UIMessageChunk[] = [
  { type: "start", messageId: "assistant-1" },
  { type: "start-step" },
  { type: "text-start", id: "text-1" },
  { type: "text-delta", id: "text-1", delta: "Hel" },
  { type: "text-delta", id: "text-1", delta: "lo" },
  { type: "text-delta", id: "text-1", delta: " wor" },
  { type: "text-delta", id: "text-1", delta: "ld" },
  { type: "text-end", id: "text-1" },
  { type: "finish-step" },
  { type: "finish" },
];

const deltaCount = turn.filter(({ type }) => type === "text-delta").length;

const streamOf = (chunks: readonly UIMessageChunk[]) =>
  new ReadableStream<UIMessageChunk>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(chunk);
      controller.close();
    },
  });

const transport: ChatTransport<AgentUIMessage> = {
  sendMessages: () => Promise.resolve(streamOf(turn)),
  reconnectToStream: () => Promise.resolve(streamOf(turn)),
};

const field = (value: unknown, key: string) => (Predicate.isRecord(value) ? value[key] : undefined);

const textOf = (message: AgentUIMessage | undefined) =>
  message?.parts.flatMap((part) => (part.type === "text" ? part.text : [])).join("");

const recordingChat = () => {
  const calls: SinkCall[] = [];
  const chat: AgentChat = new AgentChat({
    transport,
    sink: {
      schedule: (messages) => {
        calls.push({ kind: "schedule", message: messages.at(-1), status: chat.status });
      },
      flush: (messages) => {
        calls.push({ kind: "flush", message: messages.at(-1), status: chat.status });
      },
    },
  });

  return { calls, chat };
};

describe("AgentChat", () => {
  it("hands the sink the same raw assistant object on every resumed chunk", async () => {
    const { calls, chat } = recordingChat();

    await chat.resumeStream();

    const [assistant] = chat.messages;
    const scheduled = calls.filter(({ kind }) => kind === "schedule");
    const flushes = calls.filter(({ kind }) => kind === "flush");

    expect(chat.messages).toHaveLength(1);
    expect(assistant?.id).toBe("assistant-1");
    expect(textOf(assistant)).toBe("Hello world");
    expect(scheduled.length).toBeGreaterThan(deltaCount);
    expect(scheduled.every(({ message }) => message === assistant)).toBe(true);
    expect(flushes.map(({ status }) => status)).toStrictEqual(["ready", "submitted", "streaming"]);
    expect(calls.at(-1)?.kind).toBe("flush");
    expect(calls.at(-1)?.status).toBe("streaming");
    expect(calls.at(-1)?.message).toBe(assistant);
    expect(chat.status).toBe("ready");
  });

  it("schedules the user message, then the one streamed assistant object, on submit", async () => {
    const { calls, chat } = recordingChat();

    await chat.sendMessage({ text: "Hi" });

    const [user, assistant] = chat.messages;
    const [first, ...rest] = calls.filter(({ kind }) => kind === "schedule");

    expect(user?.role).toBe("user");
    expect(assistant?.id).toBe("assistant-1");
    expect(textOf(assistant)).toBe("Hello world");
    expect(first?.message).toBe(user);
    expect(rest.length).toBeGreaterThan(0);
    expect(rest.every(({ message }) => message === assistant)).toBe(true);
    expect(calls.at(-1)?.kind).toBe("flush");
    expect(calls.at(-1)?.status).toBe("streaming");
    expect(chat.status).toBe("ready");
  });

  it("coalesces each batch of chunks between status transitions into one frame", async () => {
    const requested: (() => void)[] = [];
    const cancelled: number[] = [];
    const parts = createLiveParts();
    const counts = { runs: 0, schedules: 0 };
    const scheduler = createFrameScheduler({
      run: () => {
        counts.runs += 1;
        reconcileParts(parts, chat.messages.at(-1)?.parts ?? []);
      },
      requestFrame: (callback) => requested.push(callback),
      cancelFrame: (handle) => {
        cancelled.push(handle);
      },
      watchVisibility: () => () => {},
    });
    const chat = new AgentChat({
      transport,
      sink: {
        schedule: () => {
          counts.schedules += 1;
          scheduler.schedule();
        },
        flush: scheduler.flush,
      },
    });

    await chat.resumeStream();

    const raw = chat.messages[0]?.parts;

    expect(counts.schedules).toBeGreaterThan(deltaCount);
    expect(requested).toHaveLength(2);
    expect(cancelled).toEqual([1, 2]);
    expect(counts.runs).toBe(3);
    expect(parts.map(({ type }) => type)).toEqual(["step-start", "text"]);
    expect(field(parts[1], "text")).toBe("Hello world");
    expect(field(parts[1], "state")).toBe("done");
    expect(parts[1]).not.toBe(raw?.[1]);
    expect(chat.status).toBe("ready");
  });
});
