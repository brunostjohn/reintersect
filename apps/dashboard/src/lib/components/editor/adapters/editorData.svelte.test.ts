import type {
  CitationDataAdapter,
  CustomEmojiDataAdapter,
  MentionDataAdapter,
  PollActionsAdapter,
  PollDataAdapter,
  ReferenceDataAdapter,
} from "@reintersect/tiptap-svelte";
import { m } from "@reintersect/copy/messages";
import {
  agentConversationPath,
  callRecapPath,
  chatMessagePath,
  circlePath,
  conversationPath,
  dmCallRecapPath,
  formatAgentMessagePermalinkHash,
  formatMessagePermalinkHash,
  personPath,
  replyPath,
  storyPath,
} from "@reintersect/effect/schema";
import { textDocument } from "@reintersect/tiptap/isomorphic";
import { quoteSourceHash } from "@reintersect/tiptap/isomorphic/quote/attrs";
import { screenStudioMediaUrl } from "@reintersect/tiptap-svelte/embedPoster";
import { faviconSrc, linkImageUrl } from "@reintersect/tiptap-svelte/webImages";
import { beforeEach, describe, expect, it, type Mock, vi } from "vitest";
import { postCountsFixture } from "$lib/story/turnStateFixtures";
import { provideZeroEditorData } from "./editorData";

interface FakeQuery {
  readonly name: string;
  readonly args: unknown;
}

const mocks = vi.hoisted(() => ({
  stale: false,
  viewerMemberId: "member-self",
  views: new Map<string, (args: unknown) => unknown>(),
  reads: [] as Array<{ read: () => FakeQuery | undefined; options: unknown }>,
  prefetches: [] as Array<() => { queries: FakeQuery | undefined; ttl: string }>,
  mutations: [] as Array<{ definition: () => Record<string, unknown>; mutate: Mock }>,
  pendingFilters: [] as Array<{ predicate: (mutation: unknown) => boolean }>,
  adapters: {} as {
    mention?: MentionDataAdapter;
    emoji?: CustomEmojiDataAdapter;
    citation?: CitationDataAdapter;
    reference?: ReferenceDataAdapter;
    poll?: PollDataAdapter;
    pollActions?: PollActionsAdapter;
  },
}));

vi.mock("@reintersect/zero", () => {
  const named = (name: string) => (args: unknown) => ({ name, args });

  return {
    mutators: {
      poll: {
        setResponse: { mutatorName: "poll.setResponse" },
        setDeadline: { mutatorName: "poll.setDeadline" },
        close: { mutatorName: "poll.close" },
        reopen: { mutatorName: "poll.reopen" },
      },
    },
    queries: {
      ai: { conversation: named("ai.conversation") },
      callRecap: { transcriptSegment: named("callRecap.transcriptSegment") },
      calls: {
        reference: named("calls.reference"),
        mirrorReference: named("calls.mirrorReference"),
        dmReference: named("calls.dmReference"),
      },
      circles: { byId: named("circles.byId"), findBySlug: named("circles.findBySlug") },
      connect: { externalPerson: named("connect.externalPerson") },
      citations: {
        citedSource: named("citations.citedSource"),
        citedMessage: named("citations.citedMessage"),
        citedAgentMessage: named("citations.citedAgentMessage"),
      },
      connectorResources: { byRef: named("connectorResources.byRef") },
      decisions: { byId: named("decisions.byId") },
      memories: { entityFacts: named("memories.entityFacts") },
      orgs: { orgMembers: named("orgs.orgMembers") },
      people: {
        person: named("people.person"),
        sharedCircles: named("people.sharedCircles"),
        messageWithPeople: named("people.messageWithPeople"),
      },
      polls: { byId: named("polls.byId") },
      posts: { reference: named("posts.reference") },
      stories: {
        reference: named("stories.reference"),
        waitingPeople: named("stories.waitingPeople"),
      },
    },
  };
});
vi.mock("@reintersect/zero/helpers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/zero/helpers")>()),
  uniqueMemoryTexts: (rows: unknown) => rows,
}));
vi.mock("./integrationEditorData", () => ({ provideZeroIntegrationEditorData: () => undefined }));
vi.mock("@reintersect/zero-svelte", () => ({
  useZero: () => ({
    get context() {
      return { memberId: mocks.viewerMemberId, orgId: "workspace-1" };
    },
  }),
  usePrefetch: (options: () => { queries: FakeQuery | undefined; ttl: string }) => {
    mocks.prefetches.push(options);
  },
  useZeroQuery: (read: () => FakeQuery | undefined, options?: unknown) => {
    mocks.reads.push({ read, options });

    return {
      get current() {
        const query = read();

        return query ? mocks.views.get(query.name)?.(query.args) : undefined;
      },
      details: { type: "complete" },
      get stale() {
        return mocks.stale;
      },
    };
  },
}));
vi.mock("@reintersect/tiptap-svelte/adapters", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/tiptap-svelte/adapters")>()),
  setMentionDataAdapter: (adapter: MentionDataAdapter) => {
    mocks.adapters.mention = adapter;
  },
  setCustomEmojiDataAdapter: (adapter: CustomEmojiDataAdapter) => {
    mocks.adapters.emoji = adapter;
  },
  setCitationDataAdapter: (adapter: CitationDataAdapter) => {
    mocks.adapters.citation = adapter;
  },
  setReferenceDataAdapter: (adapter: ReferenceDataAdapter) => {
    mocks.adapters.reference = adapter;
  },
  setPollDataAdapter: (adapter: PollDataAdapter) => {
    mocks.adapters.poll = adapter;
  },
  setPollActionsAdapter: (adapter: PollActionsAdapter) => {
    mocks.adapters.pollActions = adapter;
  },
}));
vi.mock("$lib/components/zero", () => ({
  useZeroMutation: (definition: () => Record<string, unknown>) => {
    const mutate = vi.fn(() => Promise.resolve());
    mocks.mutations.push({ definition, mutate });

    return { mutate };
  },
}));
vi.mock("@tanstack/svelte-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/svelte-query")>()),
  useIsMutating: (filters: { predicate: (mutation: unknown) => boolean }) => {
    mocks.pendingFilters.push(filters);

    return { current: 0 };
  },
}));
vi.mock("$lib/utils", () => ({
  toolkitLogoUrl: (slug?: string) => (slug ? `https://toolkits.test/${slug}` : undefined),
  wrapApollo: (key?: string | null) => (key ? `https://apollo.test/${key}` : undefined),
}));

const ADA_USER = { name: "Ada Lovelace", image: "avatars/ada.png", imageTransformedAt: null };
const ADA_ACTOR = {
  id: "member-ada",
  kind: "member",
  member: { id: "member-ada", userId: "user-ada", user: ADA_USER },
};
const TEAM = { id: "team-1", name: "Engineering", emoji: "🧭", slug: "eng" };
const CITED_MESSAGE = {
  id: "reply-1",
  authorId: "member-ada",
  author: ADA_ACTOR,
  content: { type: "doc" },
  createdAt: 5,
  editedAt: null,
};

const provided = () => {
  provideZeroEditorData();

  const { mention, emoji, citation, reference, poll, pollActions } = mocks.adapters;
  if (!(mention && emoji && citation && reference && poll && pollActions)) {
    throw new Error("adapters not provided");
  }

  return { mention, emoji, citation, reference, poll, pollActions };
};

beforeEach(() => {
  mocks.stale = false;
  mocks.viewerMemberId = "member-self";
  mocks.views.clear();
  mocks.reads.length = 0;
  mocks.prefetches.length = 0;
  mocks.mutations.length = 0;
  mocks.pendingFilters.length = 0;
  mocks.adapters = {};
});

describe("Zero mention data", () => {
  it("reads the viewer from the Zero session", () => {
    expect(provided().mention.selfMemberId).toBe("member-self");
  });

  it("reads a person through people.person and resolves their avatar and profile", () => {
    mocks.views.set("people.person", () => ({
      id: "member-ada",
      role: "member",
      subtitle: "Analytical engines",
      timeZone: "Europe/London",
      user: ADA_USER,
    }));

    const person = provided().mention.usePerson(() => ({ id: "member-ada" }));
    const reads = mocks.reads.map(({ read }) => read());

    expect(reads).toContainEqual({ name: "people.person", args: { memberId: "member-ada" } });
    expect(reads.at(-1), "a found member needs no external lookup").toBeUndefined();
    expect(person.status).toBe("complete");
    expect(person.current).toEqual({
      name: "Ada Lovelace",
      imageUrl: "https://apollo.test/avatars/ada.png",
      imageSrcset: undefined,
      href: personPath({ personId: "member-ada" }),
      role: "member",
      subtitle: "Analytical engines",
      timeZone: "Europe/London",
    });
  });

  it("falls back to a connected circle's external person when no member matches", () => {
    mocks.views.set("connect.externalPerson", () => ({
      id: "actor-dana",
      kind: "external",
      displayName: "Dana Okafor",
      avatarUrl: "https://avatars.slack-edge.com/dana.png",
      externalWorkspaceName: "Rocicorp",
      sourcePeer: { kind: "slack", displayName: "Rocicorp" },
    }));

    const person = provided().mention.usePerson(() => ({ id: "actor-dana" }));

    expect(mocks.reads.at(-1)?.read()).toEqual({
      name: "connect.externalPerson",
      args: { actorId: "actor-dana" },
    });
    expect(person.status).toBe("complete");
    expect(person.current).toMatchObject({ name: "Dana Okafor", href: undefined, role: null });
  });

  it("links a post mention through its circle and normalises the author", () => {
    mocks.views.set("posts.reference", () => ({
      id: "post-1",
      title: null,
      content: null,
      createdAt: 1,
      ...postCountsFixture({ id: "post-1", commentCount: 3 }),
      team: TEAM,
      author: ADA_ACTOR,
    }));

    const post = provided().mention.usePost(() => ({ id: "post-1" }));

    expect(post.current?.href).toBe(conversationPath({ postId: "post-1", teamSlug: "eng" }));
    expect(post.current?.replyCount).toBe(3);
    expect(post.current?.circle).toEqual({
      id: "team-1",
      name: "Engineering",
      emoji: "🧭",
      href: circlePath({ teamSlug: "eng" }),
    });
    expect(post.current?.author).toMatchObject({
      id: "member-ada",
      kind: "member",
      name: "Ada Lovelace",
      imageUrl: "https://apollo.test/avatars/ada.png",
      href: personPath({ personId: "member-ada" }),
    });
    expect(post.current?.replyCount).toBe(3);
  });
});

describe("Zero custom emoji data", () => {
  it("keeps adder details behind hover intent with a bounded ttl", () => {
    mocks.views.set("people.person", () => ({ id: "member-ada", user: ADA_USER }));

    const target = $state<{ current?: { memberId: string } }>({});
    const adder = provided().emoji.useAdder(() => target.current);

    expect(adder.current).toBeUndefined();
    expect(mocks.reads.at(-1)?.options).toEqual({ ttl: "30s" });

    target.current = { memberId: "member-ada" };

    expect(adder.current).toEqual({
      id: "member-ada",
      user: {
        name: "Ada Lovelace",
        imageUrl: "https://apollo.test/avatars/ada.png",
        imageSrcset: undefined,
      },
    });
  });
});

describe("Zero citation data", () => {
  it("links a cited reply through its circle and shapes the message", () => {
    mocks.views.set("citations.citedMessage", () => ({
      ...CITED_MESSAGE,
      postId: "post-1",
      teamId: "team-1",
      team: TEAM,
      repliesToId: "reply-root",
    }));

    const source = provided().citation.useCitationSource(() => ({
      kind: "reply",
      ref: "reply-1",
    }));

    expect(source.current?.href).toBe(
      replyPath({
        parentReplyId: "reply-root",
        postId: "post-1",
        replyId: "reply-1",
        teamSlug: "eng",
      }),
    );
    expect(source.current?.message).toMatchObject({
      authorId: "member-ada",
      author: { id: "member-ada", kind: "member", name: "Ada Lovelace" },
      createdAt: 5,
    });
    expect(source.current).toMatchObject({ postId: "post-1", teamId: "team-1" });
    expect(mocks.reads.map(({ read }) => read()?.name)).toEqual([
      undefined,
      "citations.citedMessage",
      undefined,
      undefined,
      undefined,
    ]);
  });

  it("reads a cited DM through the pair and links it to the other person's DM", () => {
    mocks.views.set("people.messageWithPeople", () => ({
      id: "dm-1",
      fromMemberId: "member-ada",
      toMemberId: "member-self",
      fromMember: { id: "member-ada", userId: "user-ada", user: ADA_USER },
      content: { type: "doc" },
      createdAt: 7,
      editedAt: null,
    }));

    const source = provided().citation.useCitationSource(() => ({
      kind: "dm_message",
      ref: "dm-1",
    }));

    expect(source.current?.href).toBe(
      `${personPath({ personId: "member-ada" })}${formatMessagePermalinkHash("dm-1")}`,
    );
    expect(source.current?.message).toMatchObject({
      authorId: "member-ada",
      author: { id: "member-ada", kind: "member", name: "Ada Lovelace" },
      createdAt: 7,
    });
    expect(mocks.reads.map(({ read }) => read()?.name)).toEqual([
      undefined,
      undefined,
      undefined,
      "people.messageWithPeople",
      undefined,
    ]);
  });

  it("links a DM the reader sent to the person who received it", () => {
    mocks.views.set("people.messageWithPeople", () => ({
      id: "dm-2",
      fromMemberId: "member-self",
      toMemberId: "member-ada",
      fromMember: null,
      content: { type: "doc" },
      createdAt: 8,
      editedAt: null,
    }));

    const source = provided().citation.useCitationSource(() => ({
      kind: "dm_message",
      ref: "dm-2",
    }));

    expect(source.current?.href).toBe(
      `${personPath({ personId: "member-ada" })}${formatMessagePermalinkHash("dm-2")}`,
    );
  });

  it("reads a cited agent answer through its chat and links to the answer in the chat", () => {
    mocks.views.set("citations.citedAgentMessage", () => ({
      id: "answer-1",
      conversationId: "chat-1",
      transcriptSummary: { lastText: "Annual plans start in March." },
      createdAt: 9,
      conversation: { id: "chat-1", conversationType: "reintersect" },
    }));

    const source = provided().citation.useCitationSource(() => ({
      kind: "agent_message",
      ref: "answer-1",
    }));

    expect(source.current?.href).toBe(
      `${agentConversationPath({ conversationId: "chat-1" })}${formatAgentMessagePermalinkHash("answer-1")}`,
    );
    expect(source.current?.message).toMatchObject({
      authorId: null,
      author: { kind: "agent", name: m.common_labels_reintersect() },
      content: textDocument("Annual plans start in March."),
      createdAt: 9,
    });
    expect(mocks.reads.map(({ read }) => read()?.name)).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      "citations.citedAgentMessage",
    ]);
  });

  it("shows an agent answer with no text as empty, never someone else's words", () => {
    mocks.views.set("citations.citedAgentMessage", () => ({
      id: "answer-2",
      conversationId: "chat-1",
      transcriptSummary: null,
      createdAt: 9,
      conversation: { id: "chat-1", conversationType: "codex" },
    }));

    const source = provided().citation.useCitationSource(() => ({
      kind: "agent_message",
      ref: "answer-2",
    }));

    expect(source.current?.message?.content).toBeNull();
    expect(source.current?.message?.author?.name).toBe("Codex");
  });

  it("links an unfiled chat message to its place in the circle chat", () => {
    mocks.views.set("citations.citedMessage", () => ({
      ...CITED_MESSAGE,
      postId: null,
      teamId: "team-1",
      team: TEAM,
      repliesToId: null,
      streamEntry: { id: "entry-1" },
    }));

    const source = provided().citation.useCitationSource(() => ({
      kind: "reply",
      ref: "reply-1",
    }));

    expect(source.current?.href).toBe(chatMessagePath({ messageId: "reply-1", teamSlug: "eng" }));
    expect(source.current?.message).toMatchObject({ authorId: "member-ada", createdAt: 5 });
    expect(source.current?.postId).toBeUndefined();
    expect(source.current?.teamId).toBe("team-1");
  });

  it("links a filed chat message to the chat, not the conversation thread", () => {
    mocks.views.set("citations.citedMessage", () => ({
      ...CITED_MESSAGE,
      postId: "post-1",
      teamId: "team-1",
      team: TEAM,
      repliesToId: null,
      streamEntry: { id: "entry-1" },
    }));

    const source = provided().citation.useCitationSource(() => ({
      kind: "reply",
      ref: "reply-1",
    }));

    expect(source.current?.href).toBe(chatMessagePath({ messageId: "reply-1", teamSlug: "eng" }));
    expect(source.current?.postId).toBeUndefined();
  });

  it("hides the prior source and destination while the target query swaps", () => {
    mocks.views.set("citations.citedSource", () => ({
      id: "post-1",
      teamId: "team-1",
      team: TEAM,
    }));
    mocks.stale = true;

    const source = provided().citation.useCitationSource(() => ({ kind: "post", ref: "post-1" }));

    expect(source.current).toBeUndefined();
    expect(source.status).toBe("loading");
  });

  it("warms cited sources with a bounded ttl", () => {
    provided().citation.useCitationSourcePrefetch?.(() => ({ kind: "reply", ref: "reply-1" }));

    expect(mocks.prefetches.map((read) => read())).toEqual([
      { queries: undefined, ttl: "30s" },
      { queries: { name: "citations.citedMessage", args: { ref: "reply-1" } }, ttl: "30s" },
      { queries: undefined, ttl: "30s" },
      { queries: undefined, ttl: "30s" },
      { queries: undefined, ttl: "30s" },
    ]);
  });

  it("attributes a resolution note to the member who requested the run", () => {
    mocks.views.set("citations.citedSource", () => ({
      id: "post-1",
      teamId: "team-1",
      decisions: {
        sourceRun: {
          requestedByMemberId: "member-ada",
          requestedByMember: { id: "member-ada", userId: "user-ada", user: ADA_USER },
          resolutionNote: { type: "doc" },
          createdAt: 9,
        },
      },
    }));

    const source = provided().citation.useCitationSource(() => ({
      kind: "resolution_note",
      ref: "decision-1",
    }));

    expect(source.current?.href).toBeUndefined();
    expect(source.current?.message).toMatchObject({
      authorId: "member-ada",
      author: { kind: "member", name: "Ada Lovelace" },
      editedAt: null,
    });
  });
});

describe("Zero reference data", () => {
  it("scopes connector records to the Zero workspace and reads them by lookup", () => {
    const { reference } = provided();
    const lookup = {
      provider: "Linear",
      externalRef: "linear:REI-1",
      url: "https://x.test",
    } as const;

    reference.useConnectorResource(() => lookup);

    expect(reference.scope).toBe("workspace-1");
    expect(mocks.reads.at(-1)?.read()).toEqual({ name: "connectorResources.byRef", args: lookup });
    expect(mocks.reads.at(-1)?.options).toEqual({ ttl: "1m" });
  });

  it("serves web images through the session-backed link routes", () => {
    expect(provided().reference.imageUrls).toEqual({
      linkImage: linkImageUrl,
      favicon: faviconSrc,
    });
  });

  it("serves Screen Studio embeds through the session-backed embed routes", () => {
    expect(provided().reference.embedMedia).toEqual({ screenStudio: screenStudioMediaUrl });
  });
});

describe("Zero story, person and circle reference data", () => {
  const STORY_ROW = {
    id: "story-1",
    emoji: "🚀",
    title: "Pricing launch",
    titleSource: "machine",
    phase: "waiting",
    phaseSource: "person",
    whereStands: "Seat pricing is agreed.",
    lastActivityAt: 7,
    waitingOnMemberIds: ["member-ada"],
    waitingOnPersonIds: ["person-dana", "person-sam"],
    waitingOnProbablePersonIds: ["person-sam"],
    waitingOnLabel: null,
    dismissedAt: 9,
    archivedAt: null,
    mergedIntoStoryId: null,
    audienceTeam: TEAM,
  };

  it("reads the viewer from the Zero session", () => {
    expect(provided().reference.selfMemberId).toBe("member-self");
  });

  it("reads a story reference and links the story page, marked as opened from a reference", () => {
    mocks.views.set("stories.reference", () => STORY_ROW);

    const story = provided().reference.useReintersectStory?.(() => ({ storyId: "story-1" }));

    expect(mocks.reads.at(-1)?.read()).toEqual({
      name: "stories.reference",
      args: { storyId: "story-1" },
    });
    expect(story?.current).toEqual({
      id: "story-1",
      emoji: "🚀",
      title: "Pricing launch",
      phase: "waiting",
      phaseSetByPerson: true,
      whereStands: "Seat pricing is agreed.",
      lastActivityAt: 7,
      waitingOnMemberIds: ["member-ada"],
      waitingOnPersonIds: ["person-dana", "person-sam"],
      waitingOnProbablePersonIds: ["person-sam"],
      waitingOnLabel: null,
      dismissed: true,
      archived: false,
      mergedIntoStoryId: null,
      href: `${storyPath({ storyId: "story-1" })}?from=reference`,
    });
  });

  it("reads the outside people a story waits on by id, keeping only their names", () => {
    mocks.views.set("stories.waitingPeople", () => [
      { id: "person-dana", name: "Dana Whitfield", kind: "external", member: undefined },
    ]);

    const people = provided().reference.useReintersectStoryWaitingPeople?.(() => ({
      personIds: ["person-dana", "person-sam"],
    }));

    expect(mocks.reads.at(-1)?.read()).toEqual({
      name: "stories.waitingPeople",
      args: { personIds: ["person-dana", "person-sam"] },
    });
    expect(people?.current).toEqual([{ id: "person-dana", name: "Dana Whitfield" }]);
  });

  it("reads a person with their display name, first name and avatar", () => {
    mocks.views.set("people.person", () => ({
      id: "member-ada",
      subtitle: "Analytical engines",
      user: { ...ADA_USER, firstName: "Ada", lastName: "Lovelace" },
    }));

    const person = provided().reference.useReintersectPerson?.(() => ({ memberId: "member-ada" }));

    expect(mocks.reads.at(-1)?.read()).toEqual({
      name: "people.person",
      args: { memberId: "member-ada" },
    });
    expect(person?.current).toEqual({
      id: "member-ada",
      name: "Ada Lovelace",
      shortName: "Ada",
      subtitle: "Analytical engines",
      imageUrl: "https://apollo.test/avatars/ada.png",
      imageSrcset: undefined,
      href: personPath({ personId: "member-ada" }),
    });
  });

  it("falls back to the first word of the name when a person has no first name", () => {
    mocks.views.set("people.person", () => ({ id: "member-ada", subtitle: null, user: ADA_USER }));

    const person = provided().reference.useReintersectPerson?.(() => ({ memberId: "member-ada" }));

    expect(person?.current?.shortName).toBe("Ada");
  });

  it("reads a circle by its slug", () => {
    mocks.views.set("circles.findBySlug", () => ({
      ...TEAM,
      description: "Where the platform team plans.",
      visibility: "private",
      external: true,
    }));

    const circle = provided().reference.useReintersectCircle?.(() => ({ circleSlug: "eng" }));

    expect(mocks.reads.at(-1)?.read()).toEqual({
      name: "circles.findBySlug",
      args: { teamSlug: "eng" },
    });
    expect(circle?.current).toEqual({
      id: "team-1",
      slug: "eng",
      name: "Engineering",
      emoji: "🧭",
      description: "Where the platform team plans.",
      visibility: "private",
      external: true,
      href: circlePath({ teamSlug: "eng" }),
    });
  });
});

describe("Zero call data", () => {
  const CALL_ROW = {
    id: "call-1",
    postId: "post-1",
    teamId: "team-1",
    status: "ended",
    title: "Pricing review",
    startedAt: 1,
    scheduledFor: null,
    durationSeconds: 60,
    summary: { headline: "Ships Thursday" },
    liveHeadline: null,
    transcriptVersion: 3,
    summaryTranscriptVersion: 2,
    post: { title: null },
    team: TEAM,
  };

  it("reads a call reference and links the recap at its anchor", () => {
    mocks.views.set("calls.reference", () => CALL_ROW);

    const call = provided().reference.useReintersectCall?.(() => ({
      callId: "call-1",
      anchor: { kind: "segment", seq: 12 },
    }));

    expect(mocks.reads.at(-1)?.read()).toEqual({
      name: "calls.reference",
      args: { callId: "call-1" },
    });
    expect(call?.current).toMatchObject({
      id: "call-1",
      postId: "post-1",
      teamId: "team-1",
      status: "ended",
      title: "Pricing review",
      recapTranscriptVersion: 2,
      href: callRecapPath({ teamSlug: "eng", postId: "post-1", callId: "call-1", segment: 12 }),
      circle: { name: "Engineering", emoji: "🧭", href: circlePath({ teamSlug: "eng" }) },
    });
  });

  it("reads the anchored transcript moment only once asked", () => {
    mocks.views.set("callRecap.transcriptSegment", () => ({ seq: 12, startMs: 872_000 }));

    const target = $state<{
      current?: { callId: string; teamId: string; transcriptVersion: number; seq: number };
    }>({});
    const moment = provided().reference.useReintersectCallMoment?.(() => target.current);

    expect(mocks.reads.at(-1)?.read()).toBeUndefined();

    target.current = { callId: "call-1", teamId: "team-1", transcriptVersion: 2, seq: 12 };

    expect(mocks.reads.at(-1)?.read()).toEqual({
      name: "callRecap.transcriptSegment",
      args: { callId: "call-1", teamId: "team-1", transcriptVersion: 2, seq: 12 },
    });
    expect(moment?.current).toEqual({ startMs: 872_000 });
  });

  it("links a call quote to the recap transcript at the quoted turn", () => {
    mocks.views.set("calls.reference", () => CALL_ROW);

    const quote = provided().citation.useCallQuoteSource?.(() => ({
      kind: "call",
      id: "call-1",
      postId: "post-stale",
      fromSeq: 12,
      toSeq: 14,
      startMs: 872_000,
      spokenAt: 1,
    }));

    expect(quote?.current?.href).toBe(
      "/circles/eng/conversation/post-1/call/call-1/summary?source=citation&segment=12",
    );
    expect(mocks.reads.at(-1)?.read()).toBeUndefined();
  });

  const PAIR_QUOTE = {
    kind: "call",
    id: "call-pair",
    postId: null,
    fromSeq: 12,
    toSeq: 14,
    startMs: 872_000,
    spokenAt: 1,
  } as const;

  const PAIR_CALL_ROW = {
    id: "call-pair",
    teamId: null,
    postId: null,
    dmMemberAId: "member-ada",
    dmMemberBId: "member-self",
  };

  it("links a 1:1 call quote to the recap under the other person, for each reader", () => {
    mocks.views.set("calls.dmReference", () => PAIR_CALL_ROW);

    const forSelf = provided().citation.useCallQuoteSource?.(() => PAIR_QUOTE);

    expect(mocks.reads.at(-1)?.read()).toEqual({
      name: "calls.dmReference",
      args: { callId: "call-pair" },
    });
    expect(forSelf?.current?.href).toBe(
      dmCallRecapPath({
        personId: "member-ada",
        callId: "call-pair",
        segment: 12,
        source: "citation",
      }),
    );

    mocks.viewerMemberId = "member-ada";

    const forAda = provided().citation.useCallQuoteSource?.(() => PAIR_QUOTE);

    expect(forAda?.current?.href).toBe(
      "/people/member-self/call/call-pair/summary?source=citation&segment=12",
    );
  });

  it("leaves a 1:1 call quote without a link for a reader outside the pair", () => {
    const quote = provided().citation.useCallQuoteSource?.(() => PAIR_QUOTE);

    expect(quote?.current).toBeUndefined();
    expect(quote?.status).toBe("notFound");
  });

  it("reads a call summary quote's title and summary from the call reference", () => {
    mocks.views.set("calls.reference", () => ({ ...CALL_ROW, title: "  Pricing review  " }));

    const source = {
      kind: "callSummary",
      id: "call-1",
      postId: "post-1",
      teamSlug: "eng",
      target: { _tag: "overview" },
    } as const;
    const summary = provided().citation.useCallSummarySource?.(() => source);

    expect(mocks.reads.at(-1)?.read()).toEqual({
      name: "calls.reference",
      args: { callId: "call-1" },
    });
    expect(summary?.current).toEqual({
      title: "Pricing review",
      summary: { headline: "Ships Thursday" },
      href: quoteSourceHash(source),
    });
    expect(summary?.current?.href).toContain("/call/call-1/summary");
  });

  it("leaves an untitled call's summary quote without a title", () => {
    mocks.views.set("calls.reference", () => ({ ...CALL_ROW, title: " " }));

    const summary = provided().citation.useCallSummarySource?.(() => ({
      kind: "callSummary",
      id: "call-1",
      postId: "post-1",
      teamSlug: "eng",
      target: { _tag: "overview" },
    }));

    expect(summary?.current?.title).toBeUndefined();
  });
});

describe("Zero poll data", () => {
  it("shapes votes and leaves an unloaded voter's name undefined", () => {
    mocks.views.set("polls.byId", () => ({
      question: "When?",
      options: [{ id: "a", label: "Monday", position: 0 }],
      allowMultiple: false,
      closesAt: null,
      closedAt: null,
      firstVotedAt: 1,
      createdByMemberId: "member-ada",
      votes: [
        { memberId: "member-ada", optionId: "a", member: { user: ADA_USER } },
        { memberId: "member-grace", optionId: "a", member: null },
      ],
    }));

    const { poll } = provided();
    const query = poll.usePoll(() => ({ pollId: "poll-1" }));

    expect(poll.selfMemberId).toBe("member-self");
    expect(mocks.reads.at(-1)?.read()).toEqual({ name: "polls.byId", args: { pollId: "poll-1" } });
    expect(query.current?.options).toEqual([{ id: "a", label: "Monday" }]);
    expect(query.current?.votes).toEqual([
      {
        memberId: "member-ada",
        optionId: "a",
        name: "Ada Lovelace",
        imageUrl: "https://apollo.test/avatars/ada.png",
      },
      { memberId: "member-grace", optionId: "a", name: undefined, imageUrl: undefined },
    ]);
  });

  it("writes through the poll mutators and counts only this poll's pending writes", () => {
    const onResponseStart = vi.fn();
    const actions = provided().pollActions.usePollActions(() => "poll-1", {
      onResponseStart,
      onResponseFailure: vi.fn(),
      onDeadlineSaved: vi.fn(),
    });
    const [response, deadline, close, reopen] = mocks.mutations;
    const pending = mocks.pendingFilters.at(-1);

    actions.respond(["a"]);
    actions.setDeadline(5);
    actions.close();
    actions.reopen(null);

    expect(response?.definition().onMutate).toBe(onResponseStart);
    expect(response?.mutate).toHaveBeenCalledWith({ pollId: "poll-1", optionIds: ["a"] });
    expect(deadline?.mutate).toHaveBeenCalledWith({ pollId: "poll-1", closesAt: 5 });
    expect(close?.mutate).toHaveBeenCalledWith({ pollId: "poll-1" });
    expect(reopen?.mutate).toHaveBeenCalledWith({ pollId: "poll-1", closesAt: null });
    expect(actions.pending).toBe(false);
    expect(
      pending?.predicate({
        state: { variables: { mutatorName: "poll.setResponse", args: { pollId: "poll-1" } } },
      }),
    ).toBe(true);
    expect(
      pending?.predicate({
        state: { variables: { mutatorName: "poll.setResponse", args: { pollId: "poll-2" } } },
      }),
    ).toBe(false);
    expect(
      pending?.predicate({
        state: { variables: { mutatorName: "post.update", args: { pollId: "poll-1" } } },
      }),
    ).toBe(false);
  });
});
