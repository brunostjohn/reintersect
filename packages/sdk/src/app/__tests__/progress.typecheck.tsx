import type { Equal, Expect } from "./expect";
import { defineCommand, defineMessageAction } from "@reintersect/sdk/app";
import { Paragraph } from "@reintersect/sdk/components";
import { Effect } from "effect";
import { GoNoGo } from "./fixtures";

const ready = () => Effect.runPromise(Effect.void);

export const Streaming = defineCommand(
  "stream",
  { description: "Stream a launch", progress: { visibility: "public" } },
  async function* () {
    await ready();
    yield { visibility: "public", block: GoNoGo.insert({ title: "Ship" }) };
    yield { notice: "Still shipping" };
    return { visibility: "public", block: GoNoGo.insert({ title: "Shipped" }) };
  },
);

export type StreamingRequires = Expect<Equal<(typeof Streaming)["~requires"], "block:go-no-go">>;

export const StreamingAction = defineMessageAction(
  "stream-action",
  { label: "Stream" },
  async function* ({ message }) {
    await ready();
    yield { visibility: "private", content: <Paragraph>{message.text}</Paragraph> };
  },
);

defineCommand("stream-typo", { description: "x" }, async function* () {
  await ready();
  // @ts-expect-error yielded block props are checked against the block's props schema
  yield { visibility: "public", block: GoNoGo.insert({ titel: "Ship" }) };
});

defineCommand(
  "stream-progress",
  // @ts-expect-error progress visibility is public or private
  { description: "x", progress: { visibility: "everyone" } },
  async function* () {
    await ready();
    yield { notice: "Working" };
  },
);
