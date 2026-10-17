/// <reference types="jest" />

// biome-ignore-all lint/correctness/noUndeclaredVariables: the jest object is injected by the jest-expo runtime (typed via the reference above)

import type { PostReplyHintCitation } from "@reintersect/effect/schema";
import { hintSource } from "./hintSources";

const memory = (permalink: string | null, sourceLabel: string | null = null) =>
  ({
    kind: "memory",
    memoryId: "memory-1",
    memoryKind: "fact",
    text: "Launch moved to Friday",
    recordedOn: 0,
    sourceLabel,
    permalink,
  }) satisfies PostReplyHintCitation;

describe("hintSource", () => {
  it("shows a Decision with its title and link", () => {
    expect(
      hintSource({
        kind: "decision",
        decisionId: "decision-1",
        postId: "post-1",
        teamSlug: "launch",
        title: "Ship on Friday",
        permalink: "/circles/launch/conversation/post-1#decision",
      }),
    ).toStrictEqual({
      key: "decision:decision-1",
      citation: "decision",
      kind: "decision",
      label: "Ship on Friday",
      href: "/circles/launch/conversation/post-1#decision",
    });
  });

  it("tells call recaps from conversations by the permalink", () => {
    expect(hintSource(memory("/circles/launch/conversation/p/call/c/summary?segment=3")).kind).toBe(
      "call",
    );
    expect(
      hintSource(
        memory("https://app.reintersect.com/circles/launch/conversation/p/call/c/summary/"),
      ).kind,
    ).toBe("call");
    expect(hintSource(memory("/circles/launch/conversation/p#reply-1")).kind).toBe("conversation");
    expect(hintSource(memory(null)).kind).toBe("other");
  });

  it("labels a memory by its source, falling back to its text", () => {
    expect(hintSource(memory(null, "Standup, Monday")).label).toBe("Standup, Monday");
    expect(hintSource(memory(null)).label).toBe("Launch moved to Friday");
    expect(hintSource(memory(null)).key).toBe("memory:memory-1");
  });
});
