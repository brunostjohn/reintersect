import type { ChatMessage, StatusOutput } from "@reintersect/chat-structuring/contract";
import { describe, expect, it } from "@effect/vitest";
import { DEFAULT_STATUS_SET } from "@reintersect/chat-structuring/status";
import { Array } from "effect";
import { statusProblems } from "#circleChat/cards/gates";
import { derivedAsks, writtenMessage } from "#circleChat/load/cards";

const say = (
  id: string,
  authorId: string,
  text: string,
  extra: Partial<ChatMessage> = {},
): ChatMessage => ({
  id,
  authorId,
  authorKind: "member",
  createdAt: `2026-10-22T09:0${id.slice(1)}:00.000Z`,
  text,
  mentions: [],
  references: [],
  attachments: [],
  reactions: [],
  source: "native",
  ...extra,
});

const STUCK = say("m1", "kai", "the deploy queue is stuck again");

const DESCRIBED = say("m2", "ada", "this one", {
  replyToId: "m1",
  attachments: [
    {
      kind: "image",
      name: "queue.png",
      caption: "A queue dashboard",
      text: "can you restart it?",
    },
  ],
  blocks: [{ kind: "reference", title: "Can you restart the queue?" }],
});

describe("derivedAsks", () => {
  it("hears what people wrote, not what their attachments and blocks say", () => {
    expect(derivedAsks([STUCK, DESCRIBED]).waitingOn).toEqual([]);
    expect(derivedAsks([STUCK, { ...DESCRIBED, text: "can you restart it?" }]).waitingOn).toEqual([
      "kai",
    ]);
  });

  it("acts over each message as it was written, in order", () => {
    const { acted } = derivedAsks([STUCK, DESCRIBED]);

    expect(acted.map(({ message }) => message.id)).toEqual(["m1", "m2"]);
    expect(acted[1]?.message.attachments).toEqual([{ kind: "image", name: "queue.png" }]);
    expect(acted[1]?.message).not.toHaveProperty("blocks");
  });
});

const FIXED_WITH_SCREENSHOT = [
  say("f1", "rafe", "images are blurry until you open them"),
  say("f2", "rafe", "thumbnail fix is live, images are sharp now", {
    attachments: [
      {
        kind: "image",
        name: "signin.png",
        caption: "A sign-in page",
        text: "Forgot password? Can you sign in again?",
      },
    ],
  }),
  say("f3", "tove", "oh nice"),
];

const DONE: StatusOutput = {
  statusId: "done",
  waitingOn: [],
  waitingOnRoom: false,
  evidenceMessageIds: ["f2", "f3"],
  confidence: 0.9,
};

describe("status output checks over written messages", () => {
  it("accepts a typed finish whose screenshot asks a question", () => {
    const check = (messages: ReadonlyArray<ChatMessage>) =>
      statusProblems({ statusSet: DEFAULT_STATUS_SET, messages })(DONE);

    expect(check(Array.map(FIXED_WITH_SCREENSHOT, writtenMessage))).toEqual([]);
    expect(check(FIXED_WITH_SCREENSHOT)).not.toEqual([]);
  });
});
