import type { ChatMessage } from "@reintersect/chat-structuring/contract";
import type { StructuringMessage } from "#circleChat/types";
import { describe, expect, it } from "@effect/vitest";
import { Array, HashSet, Option } from "effect";
import { chatMessage } from "#circleChat/testFixtures";
import {
  AMBIENT_JEV_STATE_EARLIER_MESSAGES,
  AMBIENT_JEV_STATE_INSTRUCTIONS,
  AMBIENT_JEV_STATE_MESSAGE_MAX_CHARS,
} from "./questions.ts";
import { ambientJevState } from "./state.ts";

const said = (
  id: string,
  authorName: string,
  overrides: Partial<ChatMessage> = {},
): StructuringMessage => ({
  message: chatMessage({ id, text: `${authorName} says ${id}`, ...overrides }),
  filing: "machine",
  postId: "post-1",
  authorName,
  member: Option.none(),
});

const context = (messages: ReadonlyArray<StructuringMessage>) => ({
  title: "Deploys",
  decided: Option.some("Deploys go out on Tuesdays"),
  messages,
});

const STEER = "Answer deploy questions here without waiting";

describe("ambientJevState", () => {
  it("splits earlier context from the latest activity and marks what just arrived", () => {
    const state = ambientJevState({
      context: context([
        said("m1", "Wren"),
        said("m2", "Oskar"),
        said("m3", "Wren", { replyToId: "m1" }),
        said("m4", "Reintersect"),
        said("m5", "Oskar", { reactions: [{ emoji: "👀", actorIds: ["a", "b"] }] }),
      ]),
      fresh: HashSet.make("m3", "m5"),
      instructions: [],
    });

    expect(state).toEqual({
      instructions: [],
      conversation: { title: "Deploys", decided: "Deploys go out on Tuesdays" },
      earlier: [
        { position: 1, author: "Wren", text: "Wren says m1", reply_to: null, reactions: [] },
        { position: 2, author: "Oskar", text: "Oskar says m2", reply_to: null, reactions: [] },
      ],
      latest: [
        {
          position: 3,
          author: "Wren",
          text: "Wren says m3",
          reply_to: 1,
          reactions: [],
          new: true,
        },
        {
          position: 4,
          author: "Reintersect",
          text: "Reintersect says m4",
          reply_to: null,
          reactions: [],
          new: false,
        },
        {
          position: 5,
          author: "Oskar",
          text: "Oskar says m5",
          reply_to: null,
          reactions: ["👀"],
          new: true,
        },
      ],
    });
  });

  it("carries the circle's instructions as plain lines, newest first kept", () => {
    const steered = ambientJevState({
      context: context([said("m1", "Wren")]),
      fresh: HashSet.make("m1"),
      instructions: [STEER],
    });
    const many = Array.makeBy(
      AMBIENT_JEV_STATE_INSTRUCTIONS + 2,
      (index) => `Instruction ${index}`,
    );
    const crowded = ambientJevState({
      context: context([said("m1", "Wren")]),
      fresh: HashSet.make("m1"),
      instructions: [STEER, ...many],
    });

    expect(steered.instructions).toEqual([STEER]);
    expect(crowded.instructions).toEqual(Array.takeRight(many, AMBIENT_JEV_STATE_INSTRUCTIONS));
  });

  it("bounds the earlier context and clips long messages", () => {
    const history = Array.makeBy(AMBIENT_JEV_STATE_EARLIER_MESSAGES + 5, (index) =>
      said(`old-${index}`, "Wren"),
    );
    const long = said("long", "Oskar", {
      text: "x".repeat(AMBIENT_JEV_STATE_MESSAGE_MAX_CHARS * 2),
    });
    const state = ambientJevState({
      context: context([...history, long]),
      fresh: HashSet.make("long"),
      instructions: [],
    });

    expect(state.earlier).toHaveLength(AMBIENT_JEV_STATE_EARLIER_MESSAGES);
    expect(state.latest[0]?.text).toHaveLength(AMBIENT_JEV_STATE_MESSAGE_MAX_CHARS);
    expect(state.latest[0]?.text.endsWith("…")).toBe(true);
  });
});
