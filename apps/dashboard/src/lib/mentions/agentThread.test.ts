import type { ConversationEventReply } from "$lib/components/teams/postView/types";
import {
  documentNode,
  paragraphNode,
  quoteNode,
  reintersectMentionNode,
  textNode,
} from "@reintersect/tiptap/isomorphic";
import { describe, expect, it } from "vitest";
import { isAgentThread } from "./agentThread";

type RootReply = Pick<ConversationEventReply, "author" | "content">;

const anchor = { exact: "Ship it", prefix: "", suffix: "", start: 0 };
const source = { kind: "post", id: "post-1" } as const;

const rootReply = (kind: "member" | "agent", content = documentNode([paragraphNode()])) =>
  ({ author: { id: `${kind}-1`, kind }, content }) as unknown as RootReply;

describe("isAgentThread", () => {
  it("is true when the agent wrote the root reply", () => {
    expect(isAgentThread(rootReply("agent"))).toBe(true);
  });

  it("is true when a member's root reply mentions the agent", () => {
    const content = documentNode([
      paragraphNode([reintersectMentionNode(), textNode(" what did we decide?")]),
    ]);

    expect(isAgentThread(rootReply("member", content))).toBe(true);
  });

  it("is false when a member's root reply has no mention", () => {
    const content = documentNode([paragraphNode([textNode("what did we decide?")])]);

    expect(isAgentThread(rootReply("member", content))).toBe(false);
  });

  it("is true when the mention sits inside a list", () => {
    const content = documentNode([
      {
        type: "bulletList",
        content: [
          {
            type: "listItem",
            content: [paragraphNode([textNode("ask "), reintersectMentionNode()])],
          },
        ],
      },
    ]);

    expect(isAgentThread(rootReply("member", content))).toBe(true);
  });

  it("is false when the only mention is inside quoted content", () => {
    const content = documentNode([
      quoteNode({ source, anchor, content: [paragraphNode([reintersectMentionNode()])] }),
      paragraphNode([textNode("agreed")]),
    ]);

    expect(isAgentThread(rootReply("member", content))).toBe(false);
  });
});
