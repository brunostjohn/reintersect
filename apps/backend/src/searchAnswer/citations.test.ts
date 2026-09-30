import type { FoundPerson } from "@reintersect/agent-memory";
import type { CallHit } from "@reintersect/effect/services";
import type { SearchAnswerCitation } from "#schema/index";
import { describe, expect, it } from "@effect/vitest";
import { appUrl } from "@reintersect/effect/utils";
import { HashMap, Option } from "effect";
import { searchAnswerCitations, searchAnswerSources } from "#searchAnswer/citations";

const CONVERSATION_DATE = 1_780_000_000;
const MEMORY_DATE = 1_789_776_000;
const PERSON_FACT_DATE = 1_789_862_400;

const memoryCandidate: SearchAnswerCitation = {
  kind: "memory",
  memoryId: "mem_1",
  memoryKind: "knowledge",
  text: "Bruno owns billing.",
  recordedOn: 1_780_000_000_000,
  sourceLabel: null,
  permalink: null,
};

const flagCandidate: SearchAnswerCitation = {
  kind: "memory",
  memoryId: "mem_2",
  memoryKind: "work_state",
  text: "The rewrite ships behind a flag.",
  recordedOn: 1_780_000_000_000,
  sourceLabel: null,
  permalink: null,
};

const conversationCandidate: SearchAnswerCitation = {
  kind: "conversation",
  conversationId: "post_1",
  title: "Billing rewrite",
  snippet: "We agreed to ship in October.",
  permalink: "https://example.com/circles/eng/post_1",
  date: CONVERSATION_DATE,
};

const candidates: HashMap.HashMap<string, SearchAnswerCitation> = HashMap.make(
  ["m:mem_1", memoryCandidate],
  ["m:mem_2", flagCandidate],
  ["c:post_1", conversationCandidate],
);

const decision = {
  decisionId: "decision_1",
  postId: "post_9",
  teamSlug: "engineering",
  title: "Billing moves to the platform circle",
};

const conversation = {
  authorMemberId: "member_1",
  conversationId: "conv_1",
  date: CONVERSATION_DATE,
  kind: "agent" as const,
  messageId: "agent_message_1",
  parentReplyId: null,
  role: "person" as const,
  score: 0.5,
  snippet: "We agreed to ship in October.",
  title: "Billing rewrite",
};

const callTurn: CallHit = {
  callId: "call_1",
  date: CONVERSATION_DATE * 1000,
  documentId: "callturn_call_1_4",
  kind: "turn",
  messageId: null,
  postId: "post_7",
  score: 0.5,
  segmentSeq: 4,
  snippet: "We agreed to ship in October.",
  speakerName: "Ada Lovelace",
  summaryKind: null,
  teamSlug: "engineering",
  title: "Launch sync",
};

const memories = [
  {
    createdAt: new Date("2026-09-19T00:00:00.000Z"),
    id: "mem_1",
    kind: "knowledge" as const,
    sources: [
      { kind: "post" as const, label: "Post", permalink: null },
      {
        kind: "conversation" as const,
        label: "Conversation: Billing handover",
        permalink: "https://example.com/chat/conv_1",
      },
    ],
    text: "Bruno owns billing.",
  },
];

const link = {
  connectorResourceId: "resource_1",
  siteName: "Svelte",
  snippet: "Runes are symbols that influence the compiler.",
  title: "Introducing runes",
  url: "https://svelte.dev/blog/runes",
  webPageId: "page_1",
};

const scope = { kind: "workspace" as const, organizationId: "org_1" };

const personFact = {
  aboutMemberId: "member_2",
  createdAt: new Date("2026-09-20T00:00:00.000Z"),
  dueAt: null,
  entities: ["Austin Powers"],
  hop: 0 as const,
  id: "mem_person_1",
  kind: "work_state" as const,
  salience: "useful" as const,
  score: 0.4,
  scope,
  sources: [{ kind: "post" as const, label: "Decision map", permalink: null }],
  tag: null,
  text: "Austin shipped the decision map.",
  validUntil: null,
};

const personRelation = (object: string, memoryId: string) => ({
  memoryId,
  object,
  relation: "works_on",
  scope,
  subject: "Austin Powers",
});

const person: FoundPerson = {
  facts: [personFact],
  member: true,
  memberId: "member_2",
  name: "Austin Powers",
  relations: [
    personRelation("Decisions", "mem_rel_1"),
    personRelation("notifications", "mem_rel_2"),
    personRelation("Zero", "mem_rel_3"),
    personRelation("the decision map", "mem_rel_4"),
  ],
};

describe("searchAnswerCitations", () => {
  it("maps an l: key back to its link citation", () => {
    const linkCandidate: SearchAnswerCitation = {
      kind: "link",
      connectorResourceId: "resource_1",
      webPageId: "page_1",
      url: "https://svelte.dev/blog/runes",
      title: "Introducing runes",
      siteName: "Svelte",
    };

    const { answer, citations } = searchAnswerCitations({
      answer: "Runes replace stores [l:resource_1] [m:mem_1].",
      candidates: HashMap.set(candidates, "l:resource_1", linkCandidate),
    });

    expect(answer).toBe("Runes replace stores.");
    expect(citations).toStrictEqual([linkCandidate, memoryCandidate]);
  });

  it("strips the markers and keeps every cited candidate once, in order", () => {
    const { answer, citations } = searchAnswerCitations({
      answer:
        "Bruno owns billing [c:post_1] [c:post_1] and the rewrite ships behind a flag [m:mem_2] [m:mem_missing].",
      candidates,
    });

    expect(answer).toBe("Bruno owns billing and the rewrite ships behind a flag.");
    expect(citations).toStrictEqual([conversationCandidate, flagCandidate]);
  });
});

describe("searchAnswerSources", () => {
  it("offers every found link as an l: line and cites it back as a link", () => {
    const sources = searchAnswerSources({
      calls: [],
      conversations: [],
      decisions: HashMap.empty(),
      links: [link, { ...link, connectorResourceId: "resource_2", snippet: "" }],
      memories: [],
      people: [],
      targets: HashMap.empty(),
    });

    expect(sources.links).toStrictEqual([
      {
        id: "resource_1",
        siteName: "Svelte",
        snippet: "Runes are symbols that influence the compiler.",
        title: "Introducing runes",
      },
      { id: "resource_2", siteName: "Svelte", snippet: "", title: "Introducing runes" },
    ]);
    expect(HashMap.get(sources.candidates, "l:resource_1")).toStrictEqual(
      Option.some({
        kind: "link",
        connectorResourceId: "resource_1",
        webPageId: "page_1",
        url: "https://svelte.dev/blog/runes",
        title: "Introducing runes",
        siteName: "Svelte",
        snippet: "Runes are symbols that influence the compiler.",
      }),
    );
    expect(HashMap.get(sources.candidates, "l:resource_2")).toStrictEqual(
      Option.some({
        kind: "link",
        connectorResourceId: "resource_2",
        webPageId: "page_1",
        url: "https://svelte.dev/blog/runes",
        title: "Introducing runes",
        siteName: "Svelte",
      }),
    );
  });

  it("pairs every retrieved source with its prompt line and its citation", () => {
    const sources = searchAnswerSources({
      calls: [],
      conversations: [conversation],
      decisions: HashMap.empty(),
      links: [],
      memories,
      people: [],
      targets: HashMap.empty(),
    });

    expect(sources.facts).toStrictEqual([
      { date: MEMORY_DATE, id: "mem_1", text: "Bruno owns billing." },
    ]);
    expect(sources.passages).toStrictEqual([
      {
        date: CONVERSATION_DATE,
        id: "conv_1",
        snippet: "We agreed to ship in October.",
        title: "Billing rewrite",
      },
    ]);
    expect(HashMap.get(sources.candidates, "m:mem_1")).toStrictEqual(
      Option.some({
        kind: "memory",
        memoryId: "mem_1",
        memoryKind: "knowledge",
        text: "Bruno owns billing.",
        recordedOn: new Date("2026-09-19T00:00:00.000Z").getTime(),
        sourceLabel: "Conversation: Billing handover",
        sourceKind: "conversation",
        permalink: "https://example.com/chat/conv_1",
      }),
    );
    expect(HashMap.get(sources.candidates, "c:conv_1")).toStrictEqual(
      Option.some({
        kind: "conversation",
        conversationId: "conv_1",
        conversationKind: "agent",
        title: "Billing rewrite",
        snippet: "We agreed to ship in October.",
        permalink: `${appUrl}/agents/conv_1`,
        date: CONVERSATION_DATE * 1000,
      }),
    );
  });

  it("cites the decision a fact carries instead of its other sources", () => {
    const sources = searchAnswerSources({
      calls: [],
      conversations: [],
      decisions: HashMap.make(["mem_1", decision]),
      links: [],
      memories,
      people: [],
      targets: HashMap.empty(),
    });

    expect(sources.facts).toStrictEqual([
      { date: MEMORY_DATE, id: "mem_1", text: "Bruno owns billing." },
    ]);
    expect(HashMap.get(sources.candidates, "m:mem_1")).toStrictEqual(
      Option.some({
        kind: "decision",
        decisionId: "decision_1",
        postId: "post_9",
        teamSlug: "engineering",
        title: "Billing moves to the platform circle",
        permalink: `${appUrl}/circles/engineering/conversation/post_9`,
      }),
    );
  });

  it("keeps the memory a chip when the decision belongs to another fact", () => {
    const sources = searchAnswerSources({
      calls: [],
      conversations: [],
      decisions: HashMap.make(["mem_other", decision]),
      links: [],
      memories,
      people: [],
      targets: HashMap.empty(),
    });

    expect(Option.getOrThrow(HashMap.get(sources.candidates, "m:mem_1")).kind).toBe("memory");
  });

  it("leaves out a post whose circle slug could not be resolved", () => {
    const sources = searchAnswerSources({
      calls: [],
      conversations: [{ ...conversation, conversationId: "post_1", kind: "post" }],
      decisions: HashMap.empty(),
      links: [],
      memories: [],
      people: [],
      targets: HashMap.empty(),
    });

    expect(HashMap.size(sources.candidates)).toBe(0);
    expect(sources.passages).toStrictEqual([]);
  });

  it("links a post through the circle slug the team lookup resolved", () => {
    const sources = searchAnswerSources({
      calls: [],
      conversations: [{ ...conversation, conversationId: "post_1", kind: "post" }],
      decisions: HashMap.empty(),
      links: [],
      memories: [],
      people: [],
      targets: HashMap.make(["post_1", { postId: "post_1", teamSlug: "engineering" }]),
    });

    expect(HashMap.size(sources.candidates)).toBe(1);
    expect(sources.passages).toHaveLength(1);
  });

  it("cites a call passage with the recap link down to the transcript segment", () => {
    const sources = searchAnswerSources({
      calls: [callTurn],
      conversations: [],
      decisions: HashMap.empty(),
      links: [],
      memories: [],
      people: [],
      targets: HashMap.empty(),
    });

    expect(sources.passages).toStrictEqual([
      {
        date: CONVERSATION_DATE,
        id: "call_1",
        snippet: "We agreed to ship in October.",
        title: "Launch sync",
      },
    ]);
    expect(HashMap.get(sources.candidates, "c:call_1")).toStrictEqual(
      Option.some({
        kind: "conversation",
        conversationId: "call_1",
        conversationKind: "call",
        title: "Launch sync",
        snippet: "We agreed to ship in October.",
        permalink: `${appUrl}/circles/engineering/conversation/post_7/call/call_1/summary?source=citation&pane=transcript&segment=4`,
        date: CONVERSATION_DATE * 1000,
      }),
    );
  });

  it("cites a call summary item at the segment it cites and a chat message in the chat", () => {
    const recap = `${appUrl}/circles/engineering/conversation/post_7/call/call_1/summary`;
    const permalinkOf = (hit: CallHit) =>
      Option.map(
        HashMap.get(
          searchAnswerSources({
            calls: [hit],
            conversations: [],
            decisions: HashMap.empty(),
            links: [],
            memories: [],
            people: [],
            targets: HashMap.empty(),
          }).candidates,
          "c:call_1",
        ),
        (candidate) => ("permalink" in candidate ? candidate.permalink : null),
      );

    expect(permalinkOf({ ...callTurn, kind: "summary", segmentSeq: 9 })).toStrictEqual(
      Option.some(`${recap}?source=citation&segment=9`),
    );
    expect(
      permalinkOf({ ...callTurn, kind: "chat", messageId: "chat_3", segmentSeq: null }),
    ).toStrictEqual(Option.some(`${recap}?source=citation&pane=chat&message=chat_3`));
  });

  it("names the call a memory came from as its source kind", () => {
    const recap = `${appUrl}/circles/engineering/conversation/post_7/call/call_1/summary?source=citation&segment=4`;
    const sources = searchAnswerSources({
      calls: [],
      conversations: [],
      decisions: HashMap.empty(),
      links: [],
      memories: [
        {
          ...memories[0],
          kind: "decision" as const,
          sources: [
            { kind: "call" as const, label: "Call · Launch sync · 3:12", permalink: recap },
          ],
        },
      ],
      people: [],
      targets: HashMap.empty(),
    });

    expect(HashMap.get(sources.candidates, "m:mem_1")).toStrictEqual(
      Option.some({
        kind: "memory",
        memoryId: "mem_1",
        memoryKind: "decision",
        text: "Bruno owns billing.",
        recordedOn: new Date("2026-09-19T00:00:00.000Z").getTime(),
        sourceLabel: "Call · Launch sync · 3:12",
        sourceKind: "call",
        permalink: recap,
      }),
    );
  });

  it("makes a found person's fact a citable fact and keeps their first relations", () => {
    const sources = searchAnswerSources({
      calls: [],
      conversations: [],
      decisions: HashMap.empty(),
      links: [],
      memories,
      people: [person],
      targets: HashMap.empty(),
    });

    expect(sources.facts).toStrictEqual([
      { date: MEMORY_DATE, id: "mem_1", text: "Bruno owns billing." },
      { date: PERSON_FACT_DATE, id: "mem_person_1", text: "Austin shipped the decision map." },
    ]);
    expect(sources.people).toStrictEqual([
      {
        name: "Austin Powers",
        relations: [
          { object: "Decisions", relation: "works_on" },
          { object: "notifications", relation: "works_on" },
          { object: "Zero", relation: "works_on" },
        ],
      },
    ]);
    expect(Option.getOrThrow(HashMap.get(sources.candidates, "m:mem_person_1")).kind).toBe(
      "memory",
    );
  });

  it("keeps a person out of the prompt when no relation says what they work on", () => {
    const sources = searchAnswerSources({
      calls: [],
      conversations: [],
      decisions: HashMap.empty(),
      links: [],
      memories: [],
      people: [{ ...person, relations: [] }],
      targets: HashMap.empty(),
    });

    expect(sources.people).toStrictEqual([]);
    expect(sources.facts).toHaveLength(1);
  });

  it("never repeats a fact the person retrieval and the memory retrieval both found", () => {
    const sources = searchAnswerSources({
      calls: [],
      conversations: [],
      decisions: HashMap.empty(),
      links: [],
      memories: [{ ...personFact, sources: [] }],
      people: [person],
      targets: HashMap.empty(),
    });

    expect(sources.facts).toHaveLength(1);
  });
});
