import type { CircleAgentThreadReply } from "./contextTypes";
import { describe, expect, it } from "@effect/vitest";
import { Array, Option } from "effect";
import { CIRCLE_AGENT_THREAD_BRIEF_MAX_CHARS, circleAgentThreadBrief } from "./threadBrief";

const reply = (
  index: number,
  overrides: Partial<CircleAgentThreadReply> = {},
): CircleAgentThreadReply => ({
  authorName: "Theo",
  authorKind: "member",
  header: `### Theo (member) at ${new Date(Date.UTC(2026, 8, 29, 9, index)).toISOString()} (reply-${index})`,
  text: `Reply ${index}`,
  truncated: false,
  createdAt: new Date(Date.UTC(2026, 8, 29, 9, index)),
  isSource: false,
  reactions: [],
  ...overrides,
});

describe("circleAgentThreadBrief", () => {
  it("writes the thread oldest first with authors and times", () => {
    const brief = circleAgentThreadBrief({
      thread: Option.some({
        omittedCount: 0,
        replies: [reply(0), reply(1, { authorName: "Reintersect", authorKind: "agent" })],
      }),
      brief: "unused",
    });

    expect(brief).toBe(
      "Theo at 2026-09-29T09:00:00.000Z:\nReply 0\n\nReintersect (you) at 2026-09-29T09:01:00.000Z:\nReply 1",
    );
  });

  it("keeps the newest replies within the cap and counts what it left out", () => {
    const replies = Array.makeBy(40, (index) => reply(index, { text: "x".repeat(1000) }));
    const brief = circleAgentThreadBrief({
      thread: Option.some({ omittedCount: 5, replies }),
      brief: "unused",
    });

    expect(brief.length).toBeLessThanOrEqual(CIRCLE_AGENT_THREAD_BRIEF_MAX_CHARS + 40);
    expect(brief).toMatch(/^\[\d+ earlier replies not shown\]/);
    expect(brief).toContain("09:39:00.000Z");
    expect(brief).not.toContain("09:00:00.000Z");
  });

  it("falls back to the conversation brief outside a thread", () => {
    expect(circleAgentThreadBrief({ thread: Option.none(), brief: "BRIEF" })).toBe("BRIEF");
  });
});
