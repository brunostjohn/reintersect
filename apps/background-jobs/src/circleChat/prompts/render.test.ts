import type { ChatAttachment, ChatMessage } from "@reintersect/chat-structuring/contract";
import { describe, expect, it } from "@effect/vitest";
import { Option } from "effect";
import { messageLine } from "#circleChat/prompts/render";

const message = (attachments: ReadonlyArray<ChatAttachment>): ChatMessage => ({
  id: "m1",
  authorId: "ada",
  authorKind: "member",
  createdAt: "2026-10-22T09:00:00.000Z",
  text: "look",
  mentions: [],
  references: [],
  attachments,
  reactions: [{ emoji: "👀", actorIds: ["kai"] }],
  source: "native",
});

const line = (attachments: ReadonlyArray<ChatAttachment>) =>
  messageLine({
    people: { ada: "Ada" },
    alias: "M1",
    message: message(attachments),
    messageAliases: new Map(),
    label: Option.none(),
  });

describe("messageLine attachments", () => {
  it("keeps the bare kind for attachments nothing is known about yet", () => {
    expect(
      line([
        { kind: "image", name: "a.png" },
        { kind: "image", name: "b.png" },
      ]),
    ).toBe("M1 2026-10-22 09:00 Ada: look [2 images] (reactions: 👀 1)");
  });

  it("writes a known description once, in place of the bare kind", () => {
    expect(
      line([
        { kind: "image", name: "a.png", caption: "A queue dashboard", text: "12 stuck" },
        { kind: "image", name: "b.png" },
      ]),
    ).toBe(
      'M1 2026-10-22 09:00 Ada: look\n[image] A queue dashboard; text: "12 stuck" [image] (reactions: 👀 1)',
    );
  });
});
