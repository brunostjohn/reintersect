import type { BriefCard } from "./briefSections";
import { appUrl, SYSTEM_METADATA_SENTINEL } from "@reintersect/effect/utils";
import { Array, Option } from "effect";
import { describe, expect, it } from "vitest";
import { EXECUTE_BRIEF_MAX_CHARS, EXECUTE_BRIEF_MAX_REPLIES } from "./budget";
import { type BriefReply, briefText, composeBrief, personLabel, replySection } from "./text";

const AS_OF = new Date("2026-08-28T10:00:00.000Z");

const replyAt = (index: number) => new Date(`2026-08-2${index % 8}T09:00:00.000Z`);

const reply = (index: number, body = `Reply body ${index}`): BriefReply => ({
  id: `reply-${index}`,
  parentId: index === 1 ? null : "reply-1",
  author: "Bob Smith",
  createdAt: replyAt(index),
  header: `### Bob Smith (member) at ${replyAt(index).toISOString()} (reply-${index})`,
  body,
});

const post = {
  id: "post-1",
  title: "Launch plan",
  body: "Ship the onboarding rewrite by Friday.",
  author: "Grace Hopper",
  createdAt: new Date("2026-08-20T09:00:00.000Z"),
  fromChat: false,
  circle: { id: "team-1", name: "Design", slug: "design" },
};

const options = {
  requester: "Ada Lovelace",
  asOf: AS_OF,
  post,
  card: Option.none<BriefCard>(),
  opening: Option.none<BriefReply>(),
  replies: { rows: [reply(1), reply(2)], total: 2 },
  focus: Option.none<BriefReply>(),
  streamWindow: [],
  decision: Option.some({
    title: "Rewrite onboarding",
    summary: "We rewrite it.",
    recordedAt: new Date("2026-08-27T09:00:00.000Z"),
  }),
  note: Option.some("Focus on the Linear tickets."),
};

describe("composeBrief", () => {
  it("lays out the request, conversation, replies, decision, note, and continuation", () => {
    const brief = composeBrief(options);

    expect(brief).toContain(`${appUrl}/circles/design/conversation/post-1`);
    expect(brief).toContain(`${appUrl}/circles/design`);
    expect(brief.startsWith("Execute requested by Ada Lovelace at 2026-08-28T10:00:00.000Z.")).toBe(
      true,
    );
    expect(brief).toContain('<Mention type="conversation" id="post-1" label="Launch plan" />');
    expect(brief).toContain('<Mention type="circle" id="team-1" label="Design" />');
    expect(brief).toContain(
      "## Conversation\n\nLaunch plan\n\nShip the onboarding rewrite by Friday.",
    );
    expect(brief).toContain("## Replies (2 of 2 as of the request)");
    expect(brief).toContain(
      "### Bob Smith (member) at 2026-08-21T09:00:00.000Z (reply-1)\nReply body 1",
    );
    expect(brief).toContain(
      "### Bob Smith (member) at 2026-08-22T09:00:00.000Z (reply-2) (in the thread under reply-1)",
    );
    expect(brief).toContain(
      "## Decision (recorded 2026-08-27T09:00:00.000Z; context only)\n\nRewrite onboarding\n\nWe rewrite it.",
    );
    expect(brief).toContain("## Note from Ada Lovelace\n\nFocus on the Linear tickets.");
    expect(
      brief.endsWith(
        '## Continue\n\nReadConversation conversationId="post-1" requires a position: start with { kind: "start" } or { kind: "latest" }, then pass its previous or next position to continue. The default window is 20 messages; limit accepts up to 50.',
      ),
    ).toBe(true);
  });

  it("orders the sections stably", () => {
    const brief = composeBrief(options);
    const positions = [
      "## Conversation",
      "## Replies",
      "## Decision",
      "## Note",
      "## Continue",
    ].map((heading) => brief.indexOf(heading));

    expect(positions).toStrictEqual([...positions].sort((a, b) => a - b));
  });

  it("omits the decision and note sections when absent", () => {
    const brief = composeBrief({ ...options, decision: Option.none(), note: Option.none() });

    expect(brief).not.toContain("## Decision");
    expect(brief).not.toContain("## Note");
  });

  it("says so when there were no replies", () => {
    const brief = composeBrief({ ...options, replies: { rows: [], total: 0 } });

    expect(brief).toContain("## Replies\n\nNo replies as of the request.");
  });

  it("keeps the newest replies up to the cap and points back at the earlier ones", () => {
    const rows = Array.makeBy(EXECUTE_BRIEF_MAX_REPLIES + 1, (index) => reply(index + 1));
    const brief = composeBrief({ ...options, replies: { rows, total: 150 } });

    expect(brief).toContain(`## Replies (${EXECUTE_BRIEF_MAX_REPLIES} of 150 as of the request)`);
    expect(brief).toContain(
      '[50 earlier replies not shown; read them with ReadConversation conversationId="post-1" position={ kind: "before", messageId: "reply-2" }.]',
    );
    expect(brief).not.toContain("(reply-1)");
    expect(brief).toContain(`(reply-${EXECUTE_BRIEF_MAX_REPLIES + 1})`);
  });

  it("keeps the newest replies that fit the character budget", () => {
    const huge = "x".repeat(EXECUTE_BRIEF_MAX_CHARS);
    const brief = composeBrief({
      ...options,
      replies: { rows: [reply(1), reply(2, huge), reply(3)], total: 3 },
    });

    expect(brief).toContain("## Replies (1 of 3 as of the request)");
    expect(brief).toContain('position={ kind: "before", messageId: "reply-3" }');
    expect(brief).toContain("(reply-3)");
    expect(brief.length).toBeLessThan(EXECUTE_BRIEF_MAX_CHARS);
  });

  it("truncates an oversized body at a paragraph and says so", () => {
    const body = Array.makeBy(400, (index) => `Paragraph ${index} ${"y".repeat(60)}`).join("\n\n");
    const brief = composeBrief({ ...options, post: { ...post, body } });

    expect(brief).toContain("[… body truncated; read it in full with ReadConversation]");
    expect(brief).not.toContain("Paragraph 399");
  });
});

describe("replySection", () => {
  it("marks a reply with no written content", () => {
    expect(replySection(reply(1, ""))).toBe(
      "### Bob Smith (member) at 2026-08-21T09:00:00.000Z (reply-1)\n(no written content)",
    );
  });
});

describe("briefText", () => {
  it("strips the system metadata sentinel wherever it appears", () => {
    expect(briefText(`a${SYSTEM_METADATA_SENTINEL}b${SYSTEM_METADATA_SENTINEL}`)).toBe("ab");
  });
});

describe("personLabel", () => {
  it("bounds and escapes a profile name", () => {
    expect(personLabel({ firstName: "Ada <b>", lastName: "Lovelace" })).toBe(
      "Ada &lt;b&gt; Lovelace",
    );
  });

  it("falls back to Teammate for a nameless or missing profile", () => {
    expect(personLabel({ firstName: null, lastName: " " })).toBe("Teammate");
    expect(personLabel(undefined)).toBe("Teammate");
  });
});

describe("composeBrief with a focus reply", () => {
  it("names the reply the run is about and keeps it in the thread", () => {
    const brief = composeBrief({ ...options, focus: Option.some(reply(2)) });

    expect(brief).toContain(
      "## Focus\n\nAda Lovelace pointed you at reply reply-2 by Bob Smith at 2026-08-22T09:00:00.000Z.",
    );
    expect(brief).toContain("### Bob Smith (member) at 2026-08-22T09:00:00.000Z (reply-2)");
    expect(brief.match(/\(reply-2\)/gu)).toHaveLength(1);
  });

  it("says nothing about a focus when there is none", () => {
    expect(composeBrief(options)).not.toContain("## Focus");
  });

  it("keeps a focus reply that falls past the reply cap", () => {
    const rows = Array.makeBy(EXECUTE_BRIEF_MAX_REPLIES + 40, (index) => reply(index + 1));
    const beyondCap = rows[EXECUTE_BRIEF_MAX_REPLIES + 10];

    if (beyondCap === undefined) throw new Error("fixture too small");

    const brief = composeBrief({
      ...options,
      replies: { rows, total: rows.length },
      focus: Option.some(beyondCap),
    });

    expect(brief).toContain(`(${beyondCap.id})`);
  });

  it("keeps the focus reply when the budget only has room for it", () => {
    const rows = Array.makeBy(40, (index) => reply(index + 1, "x".repeat(2000)));
    const last = rows[rows.length - 1];

    if (last === undefined) throw new Error("fixture too small");

    const brief = composeBrief({
      ...options,
      replies: { rows, total: rows.length },
      focus: Option.some(last),
    });

    expect(brief).toContain(`(${last.id})`);
    expect(brief.length).toBeLessThanOrEqual(EXECUTE_BRIEF_MAX_CHARS);
  });

  it("orders the focus reply among the others by when it was posted", () => {
    const brief = composeBrief({ ...options, focus: Option.some(reply(1)) });

    expect(brief.indexOf("(reply-1)")).toBeLessThan(brief.indexOf("(reply-2)"));
  });
});

describe("composeBrief for a conversation gathered from chat", () => {
  const chatPost = { ...post, body: "", fromChat: true };
  const card: BriefCard = {
    phase: "waiting",
    phaseChangedAt: new Date("2026-08-27T09:00:00.000Z"),
    status: "Waiting on design",
    whereStands: "The annual discount is still open",
    waitingOn: ["Fabia Becaus"],
    waitingWhy: "Fabia owns the discount call",
    agreedStatement: "Launch on Friday",
    openQuestionCount: 2,
  };

  it("explains the missing opening post and says where the conversation stands", () => {
    const brief = composeBrief({ ...options, post: chatPost, card: Option.some(card) });

    expect(brief).toContain("gathered this conversation from the circle chat");
    expect(brief).not.toContain("## Conversation\n\nLaunch plan\n\n(no written content)");
    expect(brief).toContain(
      [
        "## Where it stands",
        "",
        "Status: Waiting on design (phase waiting since 2026-08-27T09:00:00.000Z).",
        "The annual discount is still open",
        "Waiting on Fabia Becaus: Fabia owns the discount call",
        "Agreed: Launch on Friday",
        "Open questions: 2.",
      ].join("\n"),
    );
  });

  it("keeps the opening message ahead of the newest replies", () => {
    const rows = Array.makeBy(EXECUTE_BRIEF_MAX_REPLIES, (index) => reply(index + 2));
    const brief = composeBrief({
      ...options,
      post: chatPost,
      opening: Option.some(reply(1, "Opening question")),
      replies: { rows, total: EXECUTE_BRIEF_MAX_REPLIES + 5 },
    });

    expect(brief).toContain("### Bob Smith (member) at 2026-08-21T09:00:00.000Z (reply-1)");
    expect(brief.indexOf("(reply-1)")).toBeLessThan(brief.indexOf("[4 earlier replies not shown"));
    expect(brief.indexOf("[4 earlier replies not shown")).toBeLessThan(brief.indexOf("(reply-2)"));
  });

  it("does not repeat an opening message that is already among the newest replies", () => {
    const brief = composeBrief({ ...options, post: chatPost, opening: Option.some(reply(1)) });

    expect(brief.match(/\(reply-1\)/gu)).toHaveLength(1);
    expect(brief).toContain("## Replies (2 of 2 as of the request)");
  });

  it("shows the circle chat before the request, with what each message answers", () => {
    const brief = composeBrief({
      ...options,
      post: chatPost,
      streamWindow: [
        {
          id: "chat-1",
          author: "Fabia Becaus",
          createdAt: new Date("2026-08-26T09:00:00.000Z"),
          header: "### Fabia Becaus (member) at 2026-08-26T09:00:00.000Z (chat-1)",
          body: "Who reviews the copy?",
          conversationId: null,
          replyTo: Option.none(),
        },
        {
          id: "chat-2",
          author: "Bob Smith",
          createdAt: new Date("2026-08-26T09:01:00.000Z"),
          header:
            '### Bob Smith (member) at 2026-08-26T09:01:00.000Z (chat-2, in reply to Fabia Becaus: "Who reviews the copy?")',
          body: "I will",
          conversationId: "post-1",
          replyTo: Option.some({
            id: "chat-1",
            author: "Fabia Becaus",
            excerpt: "Who reviews the copy?",
          }),
        },
      ],
    });

    expect(brief).toContain("## Circle chat before the request");
    expect(brief).toContain(
      "### Fabia Becaus (member) at 2026-08-26T09:00:00.000Z (chat-1)\nWho reviews the copy?",
    );
    expect(brief).toContain(
      '### Bob Smith (member) at 2026-08-26T09:01:00.000Z (chat-2, in reply to Fabia Becaus: "Who reviews the copy?"), in conversation post-1\nI will',
    );
    expect(brief.indexOf("## Circle chat before the request")).toBeLessThan(
      brief.indexOf("## Replies ("),
    );
  });
});
