import type { JSONContent } from "@tiptap/core";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { type DecisionConversation, prepareDecisionConversation } from "@reintersect/decisions";
import {
  DecisionSourceMaterial,
  PosthogService,
  SourceMaterialUnavailable,
} from "@reintersect/effect/services";
import { Cause, Effect, Layer, Logger, Option, Tracer } from "effect";
import { vi } from "vitest";
import { createDecisionResourcesInTransaction } from "#decisions/decisionResources";
import { gatherDecisionConversation } from "#decisions/gather";
import { MemoryFeatureGateOverride } from "#memory/flag";
import { CONNECT_SHARED_POST_WHERE } from "#services/connectedCircles";
import { appActorRow, memberActorRow } from "#testFixtures/actors";

const document = (content: JSONContent[]): JSONContent => ({
  type: "doc",
  content: [{ type: "paragraph", content }],
});

const memoryLayer = Layer.mergeAll(
  Layer.succeed(AgentMemory, {
    retrieve: () => Effect.succeed([]),
  } as never),
  Layer.succeed(PosthogService, { isFeatureEnabled: () => Effect.succeed(false) } as never),
  Layer.succeed(
    DecisionSourceMaterial,
    DecisionSourceMaterial.make({ read: () => Effect.die("Unexpected material read") }),
  ),
);

const noResources = {
  postResource: { findMany: () => Effect.succeed([]) },
  call: { findMany: () => Effect.succeed([]) },
};

const connectedHost = {
  teamConnectionPeer: {
    findMany: () =>
      Effect.succeed([
        { id: "peer-host", teamId: "team-1", connection: { peers: [{ id: "peer-slack" }] } },
      ]),
  },
};

describe("decision conversation gathering", () => {
  it.effect("adds unique plain-text names and retains ambiguity beside a known participant", () => {
    const author = memberActorRow({ id: "mira", user: { name: "Mira Holt" } });
    const fabia = memberActorRow({ id: "fabia-jones", user: { name: "Fabia Jones" } });
    const roster = [
      author.member,
      fabia.member,
      memberActorRow({ id: "fabia-smith", user: { name: "Fabia Smith" } }).member,
      memberActorRow({ id: "tim", user: { name: "Tim Harper" } }).member,
      memberActorRow({ id: "timothy", user: { name: "Timothy Chen" } }).member,
    ];
    const layer = Layer.merge(
      memoryLayer,
      Layer.succeed(PrismaService, {
        member: {
          findFirst: () => Effect.succeed(null),
          findMany: ({ where }: { where: { deactivated?: boolean } }) =>
            Effect.succeed(where.deactivated === false ? roster : []),
        },
        ...noResources,
      } as never),
    );
    const post = {
      id: "post-1",
      team: { orgId: "organization-1" },
      author,
      createdAt: new Date("2026-09-30T17:00:00.000Z"),
      reactions: [],
      title: document([{ type: "text", text: "Seedling trays" }]),
      content: document([{ type: "text", text: "Tim, move the trays. Fabia, order the labels." }]),
    } as never;
    const comments = [
      {
        id: "reply-1",
        author: fabia,
        createdAt: new Date("2026-09-30T17:05:00.000Z"),
        repliesToId: null,
        reactions: [],
        content: document([{ type: "text", text: "Use the sheltered bench." }]),
      },
    ] as never;

    return Effect.gen(function* () {
      const gathered = yield* gatherDecisionConversation({
        post,
        comments,
        anchorReplyId: Option.none(),
        resolutionNote: Option.none(),
        requestedByMemberId: "mira",
        referenceTime: "2026-09-30T18:00:00.000Z",
        timezone: "UTC",
      });

      expect(gathered.members.map(({ memberId }) => memberId)).toEqual([
        "mira",
        "fabia-jones",
        "tim",
      ]);
      expect(gathered.ambiguousMemberNames).toEqual(["Fabia"]);
      expect(gathered.memberNameMatches).toEqual([{ name: "Tim", memberId: "tim" }]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("keeps recalled memory outside the root author's content and quote index", () => {
    const author = memberActorRow({ id: "author-1", user: { name: "Mira Holt" } });
    const retrieve = vi.fn((_options: Parameters<AgentMemory["retrieve"]>[0]) =>
      Effect.succeed([{ id: "memory-1" }]),
    );
    const layer = Layer.mergeAll(
      memoryLayer,
      Layer.succeed(AgentMemory, { retrieve } as never),
      Layer.succeed(PrismaService, {
        member: {
          findMany: () => Effect.succeed([author.member]),
          findFirst: () => Effect.succeed(author.member),
        },
        agentMemory: {
          findMany: () =>
            Effect.succeed([
              {
                id: "memory-1",
                kind: "decision",
                text: "The previous storage plan used red tubs.",
                provenance: [
                  { sourceKind: "post", observedAt: new Date("2026-08-12T18:00:00.000Z") },
                ],
              },
            ]),
        },
        team: { count: () => Effect.succeed(0) },
        teamConnectionPeer: { findMany: () => Effect.succeed([]) },
        ...noResources,
      } as never),
    );
    const post = {
      id: "post-1",
      teamId: "team-1",
      team: { orgId: "organization-1" },
      author,
      createdAt: new Date("2026-09-30T17:00:00.000Z"),
      reactions: [],
      title: document([{ type: "text", text: "Storage plan" }]),
      content: document([{ type: "text", text: "Use sealed blue bins." }]),
    } as never;
    const comments = [
      {
        id: "anchor-1",
        author,
        createdAt: new Date("2026-09-30T17:05:00.000Z"),
        repliesToId: null,
        reactions: [],
        content: document([{ type: "text", text: "Approved Harbor for damaged parts." }]),
      },
      {
        id: "later-1",
        author,
        createdAt: new Date("2026-09-30T17:06:00.000Z"),
        repliesToId: null,
        reactions: [],
        content: document([{ type: "text", text: "The unrelated shelf needs cleaning." }]),
      },
    ] as never;

    return Effect.gen(function* () {
      const gathered = yield* gatherDecisionConversation({
        post,
        comments,
        anchorReplyId: Option.some("anchor-1"),
        resolutionNote: Option.some({
          messageId: "note-1",
          createdAt: "2026-09-30T18:00:00.000Z",
          document: document([
            { type: "text", text: "Harbor means sealed blue bins for November." },
          ]),
        }),
        requestedByMemberId: "author-1",
        referenceTime: "2026-09-30T18:00:00.000Z",
        timezone: "UTC",
      });
      const prepared = yield* prepareDecisionConversation(gathered);

      expect(gathered.memoryContext).toContain("The previous storage plan used red tubs.");
      expect(gathered.memoryContext).toContain("2026-08-12");
      expect(retrieve).toHaveBeenCalledWith(
        expect.objectContaining({
          query: expect.stringContaining("Approved Harbor for damaged parts."),
        }),
      );
      const query = retrieve.mock.calls[0]?.[0]?.query;

      expect(query).toContain("Storage plan");
      expect(query).toContain("Use sealed blue bins.");
      expect(query).toContain("Harbor means sealed blue bins for November.");
      expect(query).not.toContain("unrelated shelf");
      expect(gathered.messages[0]?.content).toEqual([
        { type: "text", text: "Use sealed blue bins.\n" },
      ]);
      expect(Option.getOrThrow(prepared.index.messages.get("post-1")).text).not.toContain(
        "red tubs",
      );
    }).pipe(Effect.locally(MemoryFeatureGateOverride, true), Effect.provide(layer));
  });

  it.effect("adds local image and file readings as non-citable message context", () => {
    const findFiles = vi.fn(() =>
      Effect.succeed([
        {
          id: "image-1",
          fileName: "status.png",
          mimeType: "image/png",
          fileSize: 40,
          uploadLocation: "Post",
          locationId: "post-1",
          derivative: {
            caption: "A status dashboard with an amber release gate.",
            ocrText: "Release gate: amber",
            extractedText: "",
            summaryShort: "",
            summaryText: "",
            derivationRevision: 1,
          },
          videoAsset: null,
        },
        {
          id: "file-1",
          fileName: "timing.txt",
          mimeType: "text/plain",
          fileSize: 30,
          uploadLocation: "Comment",
          locationId: "reply-1",
          derivative: {
            caption: "",
            ocrText: "",
            extractedText: "Pilot p95 was 180 ms.",
            summaryShort: "",
            summaryText: "",
            derivationRevision: 1,
          },
          videoAsset: null,
        },
        {
          id: "video-1",
          fileName: "demo.mp4",
          mimeType: "video/mp4",
          fileSize: 100,
          uploadLocation: "Post",
          locationId: "post-1",
          derivative: null,
          videoAsset: null,
        },
      ]),
    );
    const layer = Layer.merge(
      Layer.succeed(PrismaService, {
        member: { findMany: () => Effect.succeed([]), findFirst: () => Effect.succeed(null) },
        team: { findFirst: () => Effect.succeed(null) },
        fileUpload: { findMany: findFiles },
        ...noResources,
      } as never),
      memoryLayer,
    );
    const post = {
      id: "post-1",
      teamId: "team-1",
      team: { orgId: "organization-1" },
      author: memberActorRow({ id: "author-1", user: { name: "Post Author" } }),
      createdAt: new Date("2026-08-14T17:00:00.000Z"),
      reactions: [],
      title: document([{ type: "text", text: "Release gate" }]),
      content: document([
        { type: "text", text: "Use the attached status." },
        { type: "image", attrs: { id: "image-1" } },
        { type: "video", attrs: { id: "video-1" } },
      ]),
    } as never;
    const comments = [
      {
        id: "reply-1",
        author: memberActorRow({ id: "author-1", user: { name: "Post Author" } }),
        createdAt: new Date("2026-08-14T17:15:00.000Z"),
        repliesToId: null,
        reactions: [],
        content: document([
          { type: "text", text: "The timing report supports a pilot." },
          { type: "file", attrs: { id: "file-1" } },
        ]),
      },
    ] as never;

    return Effect.gen(function* () {
      const gathered = yield* gatherDecisionConversation({
        post,
        comments,
        anchorReplyId: Option.none(),
        resolutionNote: Option.none(),
        requestedByMemberId: "author-1",
        referenceTime: "2026-08-14T18:00:00.000Z",
        timezone: "UTC",
      });

      expect(gathered.messages[0]?.attachmentContext).toContain("Release gate: amber");
      expect(gathered.messages[1]?.attachmentContext).toContain("Pilot p95 was 180 ms.");
      expect(JSON.stringify(gathered)).not.toContain("video-1");
      expect(gathered.messages[0]?.content).toEqual([
        { type: "text", text: "Use the attached status.\n" },
      ]);
      expect(findFiles).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            status: "Uploaded",
            member: { organizationId: "organization-1" },
          }),
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  it.effect("resolves organization members including deactivated members", () => {
    const findMany = vi.fn(() =>
      Effect.succeed([
        {
          id: "member-in-organization",
          deactivated: true,
          user: { name: "Canonical Name", email: "canonical@example.com" },
        },
      ]),
    );
    const layer = Layer.merge(
      Layer.succeed(PrismaService, {
        member: { findMany, findFirst: () => Effect.succeed(null) },
        team: { findFirst: () => Effect.succeed(null) },
        ...noResources,
      } as never),
      memoryLayer,
    );
    const post = {
      id: "post-1",
      team: { orgId: "organization-1" },
      author: memberActorRow({ id: "author-1", user: { name: "Post Author" } }),
      createdAt: new Date("2026-08-14T17:00:00.000Z"),
      reactions: [],
      title: document([
        {
          type: "mention",
          attrs: {
            id: "member-in-organization",
            itemType: "person",
            text: "Spoofed Name",
          },
        },
        { type: "text", text: " and " },
        {
          type: "mention",
          attrs: {
            id: "member-outside-organization",
            itemType: "person",
            text: "Outside Member",
          },
        },
      ]),
      content: document([{ type: "text", text: "Decision discussion" }]),
    } as never;

    return Effect.gen(function* () {
      const conversation = yield* gatherDecisionConversation({
        post,
        comments: [],
        anchorReplyId: Option.none(),
        resolutionNote: Option.none(),
        requestedByMemberId: "member-in-organization",
        referenceTime: "2026-08-14T18:00:00.000Z",
        timezone: "UTC",
      });

      expect(findMany).toHaveBeenCalledWith({
        where: {
          id: {
            in: ["member-in-organization", "member-outside-organization"],
          },
          organizationId: "organization-1",
        },
        include: { user: true },
      });
      expect(conversation.members).toEqual([
        { memberId: "author-1", displayName: "Post Author", firstName: "Post Author" },
        {
          memberId: "member-in-organization",
          displayName: "Canonical Name",
          firstName: "Canonical Name",
        },
      ]);
      expect(conversation.resolution?.resolverMemberId).toBe("member-in-organization");
      expect(JSON.stringify(conversation)).not.toContain("member-outside-organization");
      expect(JSON.stringify(conversation)).not.toContain("Spoofed Name");
    }).pipe(Effect.provide(layer));
  });

  it.effect("preserves only authorized circle and post mentions as typed references", () => {
    const longCircleName = "L".repeat(501);
    const longCircleDescription = "D".repeat(1001);
    const longPostContext = "P".repeat(201);
    const circles = vi.fn(() =>
      Effect.succeed([
        {
          id: "circle-1",
          name: longCircleName,
          emoji: "🚀",
          description: longCircleDescription,
        },
      ]),
    );
    const posts = vi.fn(() =>
      Effect.succeed([
        {
          id: "circle-1",
          title: document([{ type: "text", text: "Canonical rollout plan" }]),
          aiGeneratedSummary: "Older generated summary",
          currentDecision: {
            titleText: "Approve the rollout plan",
            summaryText: "The rollout now proceeds after the readiness review.",
          },
          team: { name: longPostContext, emoji: "🚀" },
        },
        {
          id: "post-invalid-title",
          title: { type: "unsupported-title-node" },
          aiGeneratedSummary: null,
          currentDecision: null,
          team: { name: "Fallback circle", emoji: null },
        },
      ]),
    );
    const layer = Layer.merge(
      Layer.succeed(PrismaService, {
        member: {
          findMany: vi.fn(() => Effect.succeed([])),
          findFirst: () => Effect.succeed(null),
        },
        team: { findMany: circles, findFirst: () => Effect.succeed(null) },
        ...noResources,
        teamMessageBoardPost: { findMany: posts },
      } as never),
      memoryLayer,
    );
    const post = {
      id: "post-1",
      team: { orgId: "organization-1" },
      author: memberActorRow({ id: "author-1", user: { name: "Post Author" } }),
      createdAt: new Date("2026-08-14T17:00:00.000Z"),
      reactions: [],
      title: document([
        { type: "text", text: "Plan in " },
        {
          type: "mention",
          attrs: { id: "circle-1", itemType: "circle", text: "Old launch label" },
        },
        { type: "text", text: " and " },
        {
          type: "mention",
          attrs: { id: "circle-outside", itemType: "circle", text: "Outside" },
        },
      ]),
      content: document([
        { type: "text", text: "Read " },
        {
          type: "mention",
          attrs: {
            id: "circle-1",
            itemType: "post",
            text: "Rollout plan",
            emoji: "old",
            contextLabel: "Old circle",
          },
        },
        { type: "text", text: ", then revisit " },
        {
          type: "mention",
          attrs: { id: "circle-1", itemType: "post", text: "Rollout plan" },
        },
        { type: "text", text: ", plus " },
        {
          type: "mention",
          attrs: {
            id: "post-invalid-title",
            itemType: "post",
            text: "Stored fallback title",
          },
        },
      ]),
    } as never;

    return Effect.gen(function* () {
      const conversation = yield* gatherDecisionConversation({
        post,
        comments: [],
        anchorReplyId: Option.none(),
        resolutionNote: Option.none(),
        requestedByMemberId: "author-1",
        referenceTime: "2026-08-14T18:00:00.000Z",
        timezone: "UTC",
      });

      expect(conversation.references).toEqual([
        {
          referenceId: "circle-1",
          kind: "circle",
          label: "L".repeat(500),
          emoji: "🚀",
          contextLabel: null,
          description: "D".repeat(1000),
        },
        {
          referenceId: "circle-1",
          kind: "post",
          label: "Canonical rollout plan",
          emoji: "🚀",
          contextLabel: "P".repeat(200),
          context: {
            type: "decision",
            title: "Approve the rollout plan",
            summary: "The rollout now proceeds after the readiness review.",
          },
        },
        {
          referenceId: "post-invalid-title",
          kind: "post",
          label: "Stored fallback title",
          emoji: null,
          contextLabel: "Fallback circle",
          context: null,
        },
      ]);
      expect(conversation.title).toEqual([
        { type: "text", text: "Plan in " },
        { type: "reference", kind: "circle", referenceId: "circle-1" },
        { type: "text", text: " and @Outside\n" },
      ]);
      expect(conversation.messages[0]?.content).toEqual([
        { type: "text", text: "Read " },
        { type: "reference", kind: "post", referenceId: "circle-1" },
        { type: "text", text: ", then revisit " },
        { type: "reference", kind: "post", referenceId: "circle-1" },
        { type: "text", text: ", plus " },
        { type: "reference", kind: "post", referenceId: "post-invalid-title" },
        { type: "text", text: "\n" },
      ]);
      expect(circles).toHaveBeenCalledWith({
        where: {
          id: { in: ["circle-1", "circle-outside"] },
          orgId: "organization-1",
          teamMembers: { some: { memberId: "author-1", disabled: false } },
        },
        select: { id: true, name: true, emoji: true, description: true },
      });
      expect(posts).toHaveBeenCalledWith({
        where: {
          id: { in: ["circle-1", "post-invalid-title"] },
          team: {
            orgId: "organization-1",
            teamMembers: { some: { memberId: "author-1", disabled: false } },
          },
        },
        select: {
          id: true,
          title: true,
          aiGeneratedSummary: true,
          currentDecision: { select: { titleText: true, summaryText: true, crossable: true } },
          team: { select: { name: true, emoji: true } },
        },
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("resolves a mentioned post only when the connection carries it", () => {
    const postRows = [
      {
        id: "post-carried",
        title: document([{ type: "text", text: "Carried rollout plan" }]),
        aiGeneratedSummary: null,
        currentDecision: {
          titleText: "Old pricing call",
          summaryText: "Composed before the connection with workspace memory.",
          crossable: false,
        },
        team: { name: "Launch", emoji: "🚀" },
      },
      {
        id: "post-before",
        title: document([{ type: "text", text: "Pre-connection margin talk" }]),
        aiGeneratedSummary: null,
        currentDecision: null,
        team: { name: "Launch", emoji: "🚀" },
      },
    ];
    const posts = vi.fn((query: { readonly where: { readonly connectReplica?: unknown } }) =>
      Effect.succeed(
        query.where.connectReplica === undefined ? postRows : [{ id: "post-carried" }],
      ),
    );
    const layer = Layer.merge(
      Layer.succeed(PrismaService, {
        member: {
          findMany: vi.fn(() => Effect.succeed([])),
          findFirst: () => Effect.succeed(null),
        },
        team: { findMany: () => Effect.succeed([]), findFirst: () => Effect.succeed(null) },
        ...noResources,
        ...connectedHost,
        teamMessageBoardPost: { findMany: posts },
      } as never),
      memoryLayer,
    );
    const post = {
      id: "post-1",
      teamId: "team-1",
      team: { orgId: "organization-1" },
      author: memberActorRow({ id: "author-1", user: { name: "Post Author" } }),
      createdAt: new Date("2026-08-14T17:00:00.000Z"),
      reactions: [],
      title: document([{ type: "text", text: "Plan" }]),
      content: document([
        { type: "mention", attrs: { id: "post-carried", itemType: "post", text: "Rollout" } },
        { type: "text", text: " and " },
        { type: "mention", attrs: { id: "post-before", itemType: "post", text: "Margins" } },
      ]),
    } as never;

    return Effect.gen(function* () {
      const conversation = yield* gatherDecisionConversation({
        post,
        comments: [],
        anchorReplyId: Option.none(),
        resolutionNote: Option.none(),
        requestedByMemberId: "author-1",
        referenceTime: "2026-08-14T18:00:00.000Z",
        timezone: "UTC",
        connectedCircle: true,
      });
      const encoded = JSON.stringify(conversation);

      expect(conversation.references).toEqual([
        {
          referenceId: "post-carried",
          kind: "post",
          label: "Carried rollout plan",
          emoji: "🚀",
          contextLabel: "Launch",
          context: null,
        },
      ]);
      expect(encoded).not.toContain("Pre-connection margin talk");
      expect(encoded).not.toContain("workspace memory");
    }).pipe(Effect.provide(layer));
  });

  it.effect("resolves only this connected circle's shared posts, without summaries", () => {
    const circles = vi.fn(() =>
      Effect.succeed([
        { id: "team-1", name: "Launch", emoji: "🚀", description: "Private notes on the circle" },
      ]),
    );
    const posts = vi.fn(() =>
      Effect.succeed([
        {
          id: "post-same",
          title: document([{ type: "text", text: "Shared rollout plan" }]),
          aiGeneratedSummary: "Summary that also read internal replies",
          currentDecision: {
            titleText: "Ship on Thursday",
            summaryText: "Thursday it is.",
            crossable: true,
          },
          team: { name: "Launch", emoji: "🚀" },
        },
      ]),
    );
    const layer = Layer.merge(
      Layer.succeed(PrismaService, {
        member: {
          findMany: vi.fn(() => Effect.succeed([])),
          findFirst: () => Effect.succeed(null),
        },
        team: { findMany: circles, findFirst: () => Effect.succeed(null) },
        ...noResources,
        ...connectedHost,
        teamMessageBoardPost: { findMany: posts },
      } as never),
      memoryLayer,
    );
    const post = {
      id: "post-1",
      teamId: "team-1",
      team: { orgId: "organization-1" },
      author: memberActorRow({ id: "author-1", user: { name: "Post Author" } }),
      createdAt: new Date("2026-08-14T17:00:00.000Z"),
      reactions: [],
      title: document([
        { type: "text", text: "Plan in " },
        { type: "mention", attrs: { id: "team-1", itemType: "circle", text: "Launch" } },
        { type: "text", text: " and " },
        { type: "mention", attrs: { id: "circle-other", itemType: "circle", text: "Pricing" } },
      ]),
      content: document([
        { type: "text", text: "Read " },
        { type: "mention", attrs: { id: "post-same", itemType: "post", text: "Rollout" } },
        { type: "text", text: " and " },
        {
          type: "mention",
          attrs: { id: "post-other", itemType: "post", text: "Q3 pricing strategy" },
        },
      ]),
    } as never;

    return Effect.gen(function* () {
      const conversation = yield* gatherDecisionConversation({
        post,
        comments: [],
        anchorReplyId: Option.none(),
        resolutionNote: Option.none(),
        requestedByMemberId: "author-1",
        referenceTime: "2026-08-14T18:00:00.000Z",
        timezone: "UTC",
        connectedCircle: true,
      });

      expect(conversation.references).toEqual([
        {
          referenceId: "team-1",
          kind: "circle",
          label: "Launch",
          emoji: "🚀",
          contextLabel: null,
          description: null,
        },
        {
          referenceId: "post-same",
          kind: "post",
          label: "Shared rollout plan",
          emoji: "🚀",
          contextLabel: "Launch",
          context: { type: "decision", title: "Ship on Thursday", summary: "Thursday it is." },
        },
      ]);
      expect(conversation.title).toEqual([
        { type: "text", text: "Plan in " },
        { type: "reference", kind: "circle", referenceId: "team-1" },
        { type: "text", text: " and a circle\n" },
      ]);
      expect(conversation.messages[0]?.content).toEqual([
        { type: "text", text: "Read " },
        { type: "reference", kind: "post", referenceId: "post-same" },
        { type: "text", text: " and a conversation\n" },
      ]);
      expect(JSON.stringify(conversation)).not.toContain("Q3 pricing strategy");
      expect(JSON.stringify(conversation)).not.toContain("Pricing");
      expect(JSON.stringify(conversation)).not.toContain("internal replies");
      expect(circles).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ id: { in: ["team-1"] } }) }),
      );
      expect(posts).toHaveBeenCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({ teamId: "team-1", ...CONNECT_SHARED_POST_WHERE }),
        }),
      );
    }).pipe(Effect.provide(layer));
  });

  const resolutionPost = {
    id: "post-1",
    team: { orgId: "organization-1" },
    author: memberActorRow({ id: "author-1", user: { name: "Post Author" } }),
    createdAt: new Date("2026-08-14T17:00:00.000Z"),
    reactions: [],
    title: document([{ type: "text", text: "Decision" }]),
    content: document([{ type: "text", text: "Decision discussion" }]),
  };

  interface ResolutionGatherOptions {
    requestedByMemberId: string;
    anchorReplyId?: Option.Option<string>;
    resolutionNote?: Option.Option<{
      readonly messageId: string;
      readonly createdAt: string;
      readonly document: JSONContent;
    }>;
    comments?: readonly unknown[];
    fetchedMembers?: readonly unknown[];
    customEmojiRows?: readonly unknown[];
    post?: unknown;
  }

  const gatherWithResolution = (options: ResolutionGatherOptions) =>
    gatherDecisionConversation({
      post: (options.post ?? resolutionPost) as never,
      comments: (options.comments ?? []) as never,
      anchorReplyId: options.anchorReplyId ?? Option.none(),
      resolutionNote: options.resolutionNote ?? Option.none(),
      requestedByMemberId: options.requestedByMemberId,
      referenceTime: "2026-08-14T18:00:00.000Z",
      timezone: "UTC",
    }).pipe(
      Effect.provide(
        Layer.merge(
          Layer.succeed(PrismaService, {
            member: {
              findMany: vi.fn(() => Effect.succeed(options.fetchedMembers ?? [])),
              findFirst: () => Effect.succeed(null),
            },
            team: { findFirst: () => Effect.succeed(null) },
            customEmoji: {
              findMany: vi.fn(() => Effect.succeed(options.customEmojiRows ?? [])),
            },
            ...noResources,
          } as never),
          memoryLayer,
        ),
      ),
    );

  it.effect("uses profile names when the canonical user name is blank", () =>
    Effect.gen(function* () {
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: "author-1",
        post: {
          ...resolutionPost,
          author: memberActorRow({
            id: "author-1",
            user: { name: " ", firstName: "Austin", lastName: "Powers" },
          }),
        },
      });

      expect(conversation.members).toEqual([
        { memberId: "author-1", displayName: "Austin Powers", firstName: "Austin" },
      ]);
    }),
  );

  it.effect("records a participating resolver and resolve mode without an anchor", () =>
    Effect.gen(function* () {
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: "author-1",
      });

      expect(conversation.members).toEqual([
        { memberId: "author-1", displayName: "Post Author", firstName: "Post Author" },
      ]);
      expect(conversation.resolution).toEqual({ resolverMemberId: "author-1", mode: "resolve" });
    }),
  );

  it.effect("marks reply_and_resolve when the run is anchored to a closing reply", () =>
    Effect.gen(function* () {
      const comments = [
        {
          id: "reply-1",
          author: memberActorRow({ id: "author-1", user: { name: "Post Author" } }),
          repliesToId: null,
          createdAt: new Date("2026-08-14T17:30:00.000Z"),
          reactions: [],
          content: document([{ type: "text", text: "Sounds good, let's do it" }]),
        },
      ];
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: "author-1",
        anchorReplyId: Option.some("reply-1"),
        comments,
      });

      expect(conversation.resolution).toEqual({
        resolverMemberId: "author-1",
        mode: "reply_and_resolve",
      });
    }),
  );

  it.effect("keeps emoji-only replies as written content", () =>
    Effect.gen(function* () {
      const reply = (id: string, content: JSONContent) => ({
        id,
        author: memberActorRow({ id: "author-1", user: { name: "Post Author" } }),
        repliesToId: null,
        createdAt: new Date("2026-08-14T17:30:00.000Z"),
        reactions: [],
        content: document([content]),
      });
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: "author-1",
        comments: [
          reply("reply-standard", { type: "emoji", attrs: { name: "thumbsup" } }),
          reply("reply-custom", {
            type: "customEmoji",
            attrs: { id: "emoji-1", name: "ship_it" },
          }),
        ],
      });

      expect(conversation.messages.slice(1).map((message) => message.content)).toEqual([
        [{ type: "text", text: "👍\n" }],
        [{ type: "text", text: ":ship_it:\n" }],
      ]);
      expect(JSON.stringify(conversation)).not.toContain("(no written content)");
    }),
  );

  it.effect("attaches reactions, adds reactors to the members and builds the emoji legend", () => {
    const memberFindMany = vi.fn(() =>
      Effect.succeed([
        { id: "reactor-1", user: { name: "Reacting Member", email: "reactor@example.com" } },
      ]),
    );
    const customEmojiFindMany = vi.fn(() =>
      Effect.succeed([
        {
          id: "emoji-ship",
          name: "ship_it",
          activeName: "ship_it",
          meaning: "approved, ready to ship",
          caption: null,
          deletedAt: null,
        },
      ]),
    );
    const reaction = (emoji: string, memberId: string, minute: number) => ({
      emoji,
      createdAt: new Date(Date.UTC(2026, 7, 14, 17, minute)),
      createdByTeamMember: { memberId },
    });
    const layer = Layer.merge(
      Layer.succeed(PrismaService, {
        member: { findMany: memberFindMany, findFirst: () => Effect.succeed(null) },
        team: { findFirst: () => Effect.succeed(null) },
        customEmoji: { findMany: customEmojiFindMany },
        ...noResources,
      } as never),
      memoryLayer,
    );

    return Effect.gen(function* () {
      const conversation = yield* gatherDecisionConversation({
        post: {
          ...resolutionPost,
          reactions: [reaction("custom:emoji-ship", "reactor-1", 5), reaction("👍", "author-1", 6)],
        } as never,
        comments: [
          {
            id: "reply-1",
            author: resolutionPost.author,
            repliesToId: null,
            createdAt: new Date("2026-08-14T17:30:00.000Z"),
            reactions: [reaction("👍", "reactor-1", 35)],
            content: document([{ type: "text", text: "Ready when you are" }]),
          },
          {
            id: "reply-2",
            author: resolutionPost.author,
            repliesToId: null,
            createdAt: new Date("2026-08-14T17:40:00.000Z"),
            reactions: [],
            content: document([{ type: "text", text: "Following up" }]),
          },
        ] as never,
        anchorReplyId: Option.none(),
        resolutionNote: Option.none(),
        requestedByMemberId: "author-1",
        referenceTime: "2026-08-14T18:00:00.000Z",
        timezone: "UTC",
      });

      expect(memberFindMany).toHaveBeenCalledWith({
        where: {
          id: { in: expect.arrayContaining(["author-1", "reactor-1"]) },
          organizationId: "organization-1",
        },
        include: { user: true },
      });
      expect(conversation.members).toContainEqual({
        memberId: "reactor-1",
        displayName: "Reacting Member",
        firstName: "Reacting Member",
      });
      expect(conversation.messages.map((message) => message.reactions)).toEqual([
        [
          { emoji: ":ship_it:", count: 1, memberIds: ["reactor-1"] },
          { emoji: "👍", count: 1, memberIds: ["author-1"] },
        ],
        [{ emoji: "👍", count: 1, memberIds: ["reactor-1"] }],
        undefined,
      ]);
      expect(conversation.messages[2]).not.toHaveProperty("reactions");
      expect(conversation.customEmoji).toEqual([
        { name: ":ship_it:", meaning: "approved, ready to ship", removed: false },
      ]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("omits reactions and the emoji legend when the thread has neither", () =>
    Effect.gen(function* () {
      const conversation = yield* gatherWithResolution({ requestedByMemberId: "author-1" });

      expect(conversation.messages[0]).not.toHaveProperty("reactions");
      expect(conversation).not.toHaveProperty("customEmoji");
    }),
  );

  it.effect("captures a rich resolution note as a citable Decision message", () =>
    Effect.gen(function* () {
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: "author-1",
        resolutionNote: Option.some({
          messageId: "decision-1",
          createdAt: "2026-08-14T17:45:00.000Z",
          document: document([
            { type: "text", text: "Ship this with " },
            {
              type: "mention",
              attrs: { id: "owner-1", itemType: "person", text: "Spoofed owner" },
            },
          ]),
        }),
        fetchedMembers: [
          { id: "owner-1", user: { name: "Canonical Owner", email: "owner@example.com" } },
        ],
      });

      expect(conversation.resolution).toEqual({ resolverMemberId: "author-1", mode: "resolve" });
      expect(conversation.messages.at(-1)).toMatchObject({
        messageId: "decision-1",
        kind: "resolution_note",
        authorMemberId: "author-1",
        parentMessageId: "post-1",
        createdAt: "2026-08-14T17:45:00.000Z",
        content: expect.arrayContaining([
          { type: "text", text: "Ship this with " },
          { type: "personMention", memberId: "owner-1" },
        ]),
      });
      expect(conversation.members).toContainEqual({
        memberId: "owner-1",
        displayName: "Canonical Owner",
        firstName: "Canonical Owner",
      });
      expect(JSON.stringify(conversation)).not.toContain("Spoofed owner");
    }),
  );

  it.effect("dies when the resolver does not belong to the organization", () =>
    Effect.gen(function* () {
      const cause = yield* gatherWithResolution({
        requestedByMemberId: "outsider-1",
        resolutionNote: Option.some({
          messageId: "decision-1",
          createdAt: "2026-08-14T17:45:00.000Z",
          document: document([{ type: "text", text: "Ship it" }]),
        }),
      }).pipe(Effect.sandbox, Effect.flip);

      expect(Cause.pretty(cause)).toContain(
        "Decision resolver is not a member of the post organization",
      );
    }),
  );
  it.effect("adds a non-participating organization resolver to the members", () =>
    Effect.gen(function* () {
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: "lurker-1",
        fetchedMembers: [
          { id: "lurker-1", user: { name: "Lurking Resolver", email: "lurker@example.com" } },
        ],
      });

      expect(conversation.members).toEqual([
        { memberId: "author-1", displayName: "Post Author", firstName: "Post Author" },
        { memberId: "lurker-1", displayName: "Lurking Resolver", firstName: "Lurking Resolver" },
      ]);
      expect(conversation.resolution).toEqual({ resolverMemberId: "lurker-1", mode: "resolve" });
    }),
  );

  it.effect("adds one synthetic app member per app actor without a missing-name warning", () => {
    const messages: Array<string> = [];
    const captureLogger = Logger.make(({ message }) => {
      messages.push(String(message));
    });
    const appAuthor = appActorRow({ id: "actor-app-1", streamName: "GitHub" });
    const replier = memberActorRow({
      id: "member-1",
      user: { name: "Ada Lovelace", firstName: "Ada" },
    });
    const comments = [
      {
        id: "reply-app",
        author: appAuthor,
        repliesToId: null,
        createdAt: new Date("2026-08-14T17:10:00.000Z"),
        reactions: [],
        content: document([{ type: "text", text: "CI passed" }]),
      },
      {
        id: "reply-member",
        author: replier,
        repliesToId: null,
        createdAt: new Date("2026-08-14T17:20:00.000Z"),
        reactions: [],
        content: document([{ type: "text", text: "Merging it" }]),
      },
    ];

    return Effect.gen(function* () {
      const conversation = yield* gatherWithResolution({
        requestedByMemberId: "member-1",
        post: { ...resolutionPost, author: appAuthor },
        comments,
      });

      expect(conversation.members).toContainEqual({
        memberId: "actor-app-1",
        displayName: "GitHub",
        kind: "app",
      });
      expect(
        conversation.members.filter((member) => member.memberId === "actor-app-1"),
      ).toHaveLength(1);
      expect(conversation.members).toContainEqual({
        memberId: "member-1",
        displayName: "Ada Lovelace",
        firstName: "Ada",
      });
      expect(conversation.messages.map((message) => message.authorMemberId)).toEqual([
        "actor-app-1",
        "actor-app-1",
        "member-1",
      ]);
      expect(conversation.resolution?.resolverMemberId).toBe("member-1");
      expect(messages.some((message) => message.includes("missing a name"))).toBe(false);
    }).pipe(Effect.provide(Logger.replace(Logger.defaultLogger, captureLogger)));
  });

  it.effect("dies when the resolver is an app actor", () =>
    Effect.gen(function* () {
      const cause = yield* gatherWithResolution({
        requestedByMemberId: "actor-app-1",
        post: { ...resolutionPost, author: appActorRow({ id: "actor-app-1" }) },
      }).pipe(Effect.sandbox, Effect.flip);

      expect(Cause.pretty(cause)).toContain(
        "Decision resolver is not a member of the post organization",
      );
    }),
  );

  it.effect("reports the domain error before decoding an oversized conversation", () =>
    Effect.gen(function* () {
      const error = yield* gatherWithResolution({
        requestedByMemberId: "author-1",
        post: {
          ...resolutionPost,
          content: document([{ type: "text", text: "x".repeat(300_001) }]),
        },
      }).pipe(Effect.flip);

      expect(error).toMatchObject({
        _tag: "DecisionConversationTooLargeError",
        conversationId: "post-1",
      });
    }),
  );
});

describe("decision resource gathering", () => {
  const resourcePost = {
    id: "post-1",
    team: { orgId: "organization-1" },
    author: memberActorRow({
      id: "author-1",
      user: { name: "Post Author" },
    }),
    reactions: [],
    createdAt: new Date("2026-08-14T17:00:00.000Z"),
    title: document([{ type: "text", text: "Decision" }]),
    content: document([{ type: "text", text: "Decision discussion" }]),
  };
  const resourceAt = (conversation: DecisionConversation, index: number) => {
    const reference = conversation.references?.[index];
    if (reference?.kind !== "resource") throw new Error(`No resource reference at ${index}`);

    return reference;
  };
  const issueUrl = "https://linear.app/acme/issue/REI-482/retry-the-sync";
  const issueRef = "linear:issue:REI-482";
  const prUrl = "https://github.com/acme/app/pull/12";
  const prRef = "github:pr:acme/app#12";
  const chip = (title: string | null = "Retry the sync") => ({
    type: "externalReference",
    attrs: { provider: "linear", identifier: "REI-482", url: issueUrl, title },
  });
  const row = (overrides: Record<string, unknown> = {}) => ({
    externalRef: issueRef,
    provider: "Linear",
    url: issueUrl,
    title: "REI-482 live title",
    state: "In Progress",
    syncedAt: new Date("2026-09-20T00:00:00.000Z"),
    goneAt: null,
    ...overrides,
  });
  const part = (partId: string, text: string) => ({
    partId,
    kind: "comment" as const,
    author: "Dana",
    bot: false,
    url: `${issueUrl}#${partId}`,
    text,
    createdAt: "2026-09-21T09:00:00.000Z",
  });
  const materialFor = (reads: Record<string, unknown>) =>
    Layer.succeed(
      DecisionSourceMaterial,
      DecisionSourceMaterial.make({
        read: ({ target }) => {
          const answer = reads[target.provider];

          return answer instanceof Error ? Effect.die(answer) : Effect.succeed(answer as never);
        },
      }),
    );
  const gatherWithResources = (options: {
    readonly content: JSONContent;
    readonly comments?: readonly unknown[];
    readonly postRows?: readonly unknown[];
    readonly connectorRows?: readonly unknown[];
    readonly callRows?: readonly unknown[];
    readonly callSegments?: readonly unknown[];
    readonly connectedCircle?: boolean;
    readonly material: Layer.Layer<DecisionSourceMaterial>;
  }) => {
    const postResource = vi.fn(() => Effect.succeed(options.postRows ?? []));
    const connectorResource = vi.fn(() => Effect.succeed(options.connectorRows ?? []));

    return gatherDecisionConversation({
      post: { ...resourcePost, teamId: "team-1", content: options.content } as never,
      comments: (options.comments ?? []) as never,
      anchorReplyId: Option.none(),
      resolutionNote: Option.none(),
      requestedByMemberId: "author-1",
      referenceTime: "2026-08-14T18:00:00.000Z",
      timezone: "UTC",
      connectedCircle: options.connectedCircle ?? false,
    }).pipe(
      Effect.map((conversation) => ({ conversation, postResource, connectorResource })),
      Effect.provide(
        Layer.mergeAll(
          Layer.succeed(PrismaService, {
            member: {
              findMany: vi.fn(() => Effect.succeed([])),
              findFirst: () => Effect.succeed(options.callRows ? resourcePost.author.member : null),
            },
            call: { findMany: () => Effect.succeed(options.callRows ?? []) },
            callTranscriptSegment: { findMany: () => Effect.succeed(options.callSegments ?? []) },
            team: { findFirst: () => Effect.succeed(null), count: () => Effect.succeed(0) },
            postResource: { findMany: postResource },
            connectorResource: { findMany: connectorResource },
            teamConnectionPeer: { findMany: () => Effect.succeed([]) },
          } as never),
          Layer.succeed(AgentMemory, {
            retrieve: () => Effect.succeed([]),
          } as never),
          Layer.succeed(PosthogService, {
            isFeatureEnabled: () => Effect.succeed(false),
          } as never),
          options.material,
        ),
      ),
    );
  };

  it.effect("keeps native call evidence separate and fits it beside external material", () =>
    Effect.forEach([0, 270_000], (messageLength) =>
      Effect.gen(function* () {
        const callRows = Array.from({ length: 4 }, (_, index) => ({
          id: `call-${index}`,
          postId: "post-1",
          title: "Storage discussion",
          createdAt: new Date("2026-08-14T15:00:00.000Z"),
          startedAt: new Date("2026-08-14T16:00:00.000Z"),
          endedAt: new Date("2026-08-14T17:00:00.000Z"),
          timelineOriginMs: BigInt(Date.parse("2026-08-14T16:00:00.000Z")),
          transcriptVersion: 2,
          summaryTranscriptVersion: null,
          summary: null,
          processingStatus: "ready",
          processingFailure: null,
          degraded: false,
          degradedGapMinutes: null,
          team: { slug: "product" },
          _count: { offRecordPeriods: 0 },
        }));
        const callSegments = Array.from({ length: 4 }, (_, seq) => ({
          id: `segment-${seq}`,
          seq,
          participantId: "guest-1",
          startMs: seq * 10_000,
          endMs: seq * 10_000 + 1000,
          text: `${"Transcript detail. ".repeat(700)} Original ending ${seq}.`,
          participant: { kind: "guest", guestName: "Tess", member: null },
        }));
        const { conversation } = yield* gatherWithResources({
          content: document([
            { type: "text", text: `${"x".repeat(messageLength / 2)} Record the call. ` },
            chip(),
            { type: "text", text: ` ${"y".repeat(messageLength / 2)}` },
          ]),
          callRows,
          callSegments,
          material: materialFor({
            linear: { parts: [part("body", "External evidence. ".repeat(600))], omittedKinds: [] },
          }),
        });
        const calls = conversation.references?.filter(
          (reference) => reference.kind === "resource" && reference.provider === "reintersect",
        );
        const prepared = yield* prepareDecisionConversation(conversation);

        expect(JSON.stringify(conversation).length).toBeLessThanOrEqual(300_000);
        expect(conversation.callsOmitted).toBe(true);
        expect(calls).toHaveLength(3);
        expect(calls?.[0]?.parts.length).toBeGreaterThan(0);
        expect(conversation.members.map(({ memberId }) => memberId)).toEqual(["author-1"]);
        expect(Option.getOrThrow(prepared.index.messages.get("post-1")).text).not.toContain(
          "Transcript detail.",
        );
        for (const call of calls ?? []) {
          expect(call.identifier).toBe(`call:${call.callId}`);
          for (const captured of call.parts) {
            expect(captured.text).toBe(callSegments[captured.call.seq]?.text);
            expect(captured.truncated).toBe(false);
            expect(captured.url).toContain("transcriptVersion=2");
          }
        }
        if (messageLength > 0) {
          expect(calls?.every((call) => call.coverage === "partial")).toBe(true);
          expect(calls?.flatMap((call) => call.parts).some(({ call }) => call.seq === 3)).toBe(
            true,
          );
        }
      }),
    ),
  );

  it.effect("canonicalizes a Granola share link and note link to one linked resource", () =>
    Effect.gen(function* () {
      const noteId = "not_1d3tmYTlCICgjy";
      const noteUrl = `https://notes.granola.ai/d/${noteId}`;
      const noteRef = `granola:note:${noteId}`;
      const shareUrl = "https://notes.granola.ai/t/2a3b4c5d-6e7f-4a1b-9c2d-3e4f5a6b7c8d";
      const read = vi.fn(() =>
        Effect.succeed({
          canonicalLink: { provider: "Granola" as const, externalRef: noteRef, url: noteUrl },
          parts: [
            {
              ...part("summary", "Use the agreed rollout."),
              kind: "summary" as const,
              url: noteUrl,
            },
          ],
          omittedKinds: [],
        }),
      );
      const { conversation } = yield* gatherWithResources({
        content: document([
          {
            type: "text",
            text: "Shared note",
            marks: [{ type: "link", attrs: { href: shareUrl } }],
          },
          { type: "text", text: " and " },
          { type: "text", text: "Same note", marks: [{ type: "link", attrs: { href: noteUrl } }] },
        ]),
        postRows: [
          {
            externalRef: noteRef,
            provider: "Granola",
            boundBy: "post",
            dismissedAt: null,
            resource: row({
              externalRef: noteRef,
              provider: "Granola",
              url: noteUrl,
              title: "Rollout meeting",
            }),
          },
        ],
        material: Layer.succeed(DecisionSourceMaterial, DecisionSourceMaterial.make({ read })),
      });

      expect(read).toHaveBeenCalledTimes(2);
      expect(conversation.references).toHaveLength(1);
      expect(resourceAt(conversation, 0)).toMatchObject({
        referenceId: noteRef,
        identifier: noteId,
        url: noteUrl,
        provider: "granola",
        label: "Rollout meeting",
        linkedToPost: true,
        unavailableReason: null,
      });
      expect(
        conversation.messages[0]?.content.filter((segment) => segment.type === "reference"),
      ).toEqual([
        { type: "reference", kind: "resource", referenceId: noteRef },
        { type: "reference", kind: "resource", referenceId: noteRef },
      ]);
      yield* prepareDecisionConversation(conversation);
    }),
  );

  it.effect(
    "keeps a dismissed canonical Granola note excluded when discovered through a share link",
    () =>
      Effect.gen(function* () {
        const noteId = "not_1d3tmYTlCICgjy";
        const noteUrl = `https://notes.granola.ai/d/${noteId}`;
        const noteRef = `granola:note:${noteId}`;
        const shareUrl = "https://notes.granola.ai/t/2a3b4c5d-6e7f-4a1b-9c2d-3e4f5a6b7c8d";
        const { conversation } = yield* gatherWithResources({
          content: document([
            {
              type: "text",
              text: "Shared note",
              marks: [{ type: "link", attrs: { href: shareUrl } }],
            },
          ]),
          postRows: [
            {
              externalRef: noteRef,
              provider: "Granola",
              boundBy: "post",
              dismissedAt: new Date("2026-09-22T00:00:00.000Z"),
              resource: row({ externalRef: noteRef, provider: "Granola", url: noteUrl }),
            },
          ],
          material: materialFor({
            granola: {
              canonicalLink: { provider: "Granola", externalRef: noteRef, url: noteUrl },
              parts: [part("summary", "Use the agreed rollout.")],
              omittedKinds: [],
            },
          }),
        });

        expect(conversation.references).toEqual([]);
        expect(conversation.messages[0]?.content).toEqual([
          { type: "text", text: "Shared note\n" },
        ]);
        yield* prepareDecisionConversation(conversation);
      }),
  );

  it.effect("reads directly included web pages and preserves upstream truncation", () =>
    Effect.gen(function* () {
      const url = "https://example.com/plan";
      const { conversation } = yield* gatherWithResources({
        content: document([
          {
            type: "externalReference",
            attrs: { provider: "web", identifier: url, url, title: "Plan" },
          },
        ]),
        postRows: [
          {
            externalRef: `web:${url}`,
            provider: "Web",
            boundBy: "post",
            dismissedAt: null,
            resource: row({ externalRef: `web:${url}`, provider: "Web", url }),
          },
        ],
        material: materialFor({
          web: {
            parts: [
              {
                ...part("body:v2", "The page supports this decision."),
                kind: "body",
                url,
                truncated: true,
              },
            ],
            omittedKinds: [],
          },
        }),
      });

      expect(conversation.references).toMatchObject([
        {
          kind: "resource",
          provider: "web",
          objectKind: "page",
          referenceId: `web:${url}`,
          coverage: "partial",
          unavailableReason: null,
          parts: [{ partId: "body:v2", text: "The page supports this decision.", truncated: true }],
        },
      ]);
      expect(conversation.messages[0]?.content).toContainEqual({
        type: "reference",
        kind: "resource",
        referenceId: `web:${url}`,
      });
    }),
  );

  it.effect("keeps pending web pages visible as unread without quotable evidence", () =>
    Effect.gen(function* () {
      const url = "https://example.com/pending";
      const { conversation } = yield* gatherWithResources({
        content: document([
          {
            type: "text",
            text: "Supporting page",
            marks: [{ type: "link", attrs: { href: url } }],
          },
        ]),
        material: Layer.succeed(
          DecisionSourceMaterial,
          DecisionSourceMaterial.make({
            read: () => Effect.fail(new SourceMaterialUnavailable({ reason: "pending" })),
          }),
        ),
      });

      expect(conversation.references).toMatchObject([
        {
          provider: "web",
          referenceId: `web:${url}`,
          unavailableReason: "pending",
          parts: [],
        },
      ]);
    }),
  );

  it.effect("gathers and publishes ordinary links before resource binding completes", () =>
    Effect.gen(function* () {
      const { conversation } = yield* gatherWithResources({
        content: document([
          {
            type: "text",
            text: "The supporting issue",
            marks: [{ type: "link", attrs: { href: `${issueUrl}?view=activity` } }],
          },
          { type: "text", text: " also appears here: " },
          chip(),
        ]),
        material: materialFor({
          linear: {
            parts: [part("body", "The sync fails on page two.")],
            omittedKinds: ["comment"],
          },
        }),
      });
      const prepared = yield* prepareDecisionConversation(conversation);
      const identities = vi.fn(() => Effect.succeed({ count: 1 }));
      const resources = vi.fn(() => Effect.succeed({ count: 1 }));

      expect(conversation.references).toHaveLength(1);
      expect(conversation.messages[0]?.content).toContainEqual({
        type: "reference",
        kind: "resource",
        referenceId: issueRef,
      });
      expect(conversation.messages[0]?.content[0]).toEqual({
        type: "text",
        text: "The supporting issue ",
      });

      const count = yield* createDecisionResourcesInTransaction({
        decisionId: "decision-1",
        teamId: "team-1",
        conversation: prepared,
        document: document([]),
      }).pipe(
        Effect.provideService(PrismaService, {
          team: { findUniqueOrThrow: () => Effect.succeed({ orgId: "organization-1" }) },
          connectorResource: {
            createMany: identities,
            findMany: () => Effect.succeed([{ id: "resource-1", externalRef: issueRef }]),
          },
          teamMessageBoardPostDecisionResource: { createMany: resources },
        } as never),
      );

      expect(count).toBe(1);
      expect(identities).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            organizationId: "organization-1",
            provider: "Linear",
            externalRef: issueRef,
            url: issueUrl,
            description: "",
            goneAt: null,
          }),
        ],
        skipDuplicates: true,
      });
      expect(resources).toHaveBeenCalledWith({
        data: [
          {
            decisionId: "decision-1",
            organizationId: "organization-1",
            provider: "Linear",
            externalRef: issueRef,
            connectorResourceId: "resource-1",
            label: resourceAt(conversation, 0).label,
            url: issueUrl,
            citationCount: 0,
            rank: 1,
            coverage: "partial",
            unavailableReason: null,
          },
        ],
        skipDuplicates: true,
      });
      expect(identities.mock.invocationCallOrder[0]).toBeLessThan(
        resources.mock.invocationCallOrder[0] ?? 0,
      );
    }),
  );

  it.effect("reads no connector material or live title for a connected circle's decision", () =>
    Effect.gen(function* () {
      const url = "https://example.com/plan";
      const { conversation } = yield* gatherWithResources({
        content: document([
          { type: "text", text: "See " },
          chip(),
          { type: "text", text: " and " },
          { type: "text", text: "the plan", marks: [{ type: "link", attrs: { href: url } }] },
        ]),
        connectorRows: [row()],
        connectedCircle: true,
        material: materialFor({
          linear: new Error("Read Linear through this workspace's connector"),
          web: {
            parts: [{ ...part("body", "The page supports this decision."), kind: "body", url }],
            omittedKinds: [],
          },
        }),
      });

      const referenceFor = (referenceId: string) =>
        conversation.references?.find((reference) => reference.referenceId === referenceId);

      expect(referenceFor(issueRef)).toMatchObject({
        label: "Retry the sync",
        url: issueUrl,
        state: null,
        parts: [],
        unavailableReason: "unsupported",
      });
      expect(referenceFor(`web:${url}`)).toMatchObject({
        parts: [{ partId: "body", text: "The page supports this decision." }],
        unavailableReason: null,
      });
      expect(JSON.stringify(conversation)).not.toContain("REI-482 live title");
      expect(JSON.stringify(conversation)).not.toContain("In Progress");
    }),
  );

  it.effect("turns an inline chip into a resource reference with its material", () =>
    Effect.gen(function* () {
      const { conversation, connectorResource } = yield* gatherWithResources({
        content: document([
          { type: "text", text: "See " },
          chip(),
          { type: "text", text: " first." },
        ]),
        connectorRows: [row()],
        material: materialFor({
          linear: {
            parts: [
              part("body", "The sync fails on page two."),
              part("comment:c1", "Cursor expires."),
            ],
            omittedKinds: [],
          },
        }),
      });

      expect(conversation.messages[0]?.content).toEqual([
        { type: "text", text: "See " },
        { type: "reference", kind: "resource", referenceId: issueRef },
        { type: "text", text: " first.\n" },
      ]);
      expect(conversation.references).toEqual([
        {
          referenceId: issueRef,
          kind: "resource",
          label: "REI-482 live title",
          emoji: null,
          provider: "linear",
          identifier: "REI-482",
          url: issueUrl,
          contextLabel: "Linear issue",
          objectKind: "issue",
          state: "In Progress",
          linkedToPost: false,
          parts: [
            { ...part("body", "The sync fails on page two."), truncated: false },
            { ...part("comment:c1", "Cursor expires."), truncated: false },
          ],
          coverage: "complete",
          omittedKinds: [],
          capturedAt: "2026-08-14T18:00:00.000Z",
          unavailableReason: null,
        },
      ]);
      expect(connectorResource).toHaveBeenCalledWith({
        where: { organizationId: "organization-1", externalRef: { in: [issueRef] } },
        select: {
          externalRef: true,
          provider: true,
          url: true,
          title: true,
          state: true,
          syncedAt: true,
          goneAt: true,
        },
      });
    }),
  );

  it.effect(
    "includes linked post resources, skips related and dismissed rows, and dedupes chips",
    () =>
      Effect.gen(function* () {
        const { conversation } = yield* gatherWithResources({
          content: document([chip(), { type: "text", text: " and " }, chip("Other label")]),
          postRows: [
            {
              externalRef: issueRef,
              provider: "Linear",
              boundBy: "post",
              dismissedAt: null,
              resource: row(),
            },
            {
              externalRef: prRef,
              provider: "Github",
              boundBy: "write_back",
              dismissedAt: null,
              resource: row({
                externalRef: prRef,
                provider: "Github",
                url: prUrl,
                title: "Fix paging",
              }),
            },
            {
              externalRef: "github:issue:acme/app#7",
              provider: "Github",
              boundBy: "related",
              dismissedAt: null,
              resource: row({
                externalRef: "github:issue:acme/app#7",
                provider: "Github",
                url: "https://github.com/acme/app/issues/7",
              }),
            },
            {
              externalRef: "github:issue:acme/app#8",
              provider: "Github",
              boundBy: "post",
              dismissedAt: new Date("2026-09-22T00:00:00.000Z"),
              resource: row({
                externalRef: "github:issue:acme/app#8",
                provider: "Github",
                url: "https://github.com/acme/app/issues/8",
              }),
            },
          ],
          material: materialFor({
            linear: {
              parts: [part("body", "Linear body")],
              omittedKinds: [],
            },
            github: { parts: [], omittedKinds: [] },
          }),
        });

        expect(
          conversation.references?.map((reference) => [reference.referenceId, reference.kind]),
        ).toEqual([
          [issueRef, "resource"],
          [prRef, "resource"],
        ]);
        expect(conversation.references?.[0]).toMatchObject({
          linkedToPost: true,
          unavailableReason: null,
        });
        expect(conversation.references?.[1]).toMatchObject({
          label: "Fix paging",
          objectKind: "pull_request",
          contextLabel: "GitHub pull request",
          linkedToPost: true,
          parts: [],
          unavailableReason: "empty",
        });
        expect(conversation.messages[0]?.content).toEqual([
          { type: "reference", kind: "resource", referenceId: issueRef },
          { type: "text", text: " and " },
          { type: "reference", kind: "resource", referenceId: issueRef },
          { type: "text", text: "\n" },
        ]);
      }),
  );

  it.effect("caps short resource parts before decoding and records the cap on its trace", () =>
    Effect.gen(function* () {
      const native = yield* Effect.tracer;

      const span = vi.fn((...args: Parameters<Tracer.Tracer["span"]>) => native.span(...args));
      const tracer = Tracer.make({ span, context: (f, fiber) => native.context(f, fiber) });
      const { conversation } = yield* gatherWithResources({
        content: document([chip()]),
        material: materialFor({
          linear: {
            parts: Array.from({ length: 251 }, (_, index) =>
              part(`comment:${index}`, "A short comment."),
            ),
            omittedKinds: [],
          },
        }),
      }).pipe(Effect.withTracer(tracer));
      const resource = resourceAt(conversation, 0);
      const gatheredSpan = span.mock.results
        .filter((result) => result.type === "return")
        .map((result) => result.value)
        .find((value) => value.name === "decision.gatherResources.budget");

      expect(resource.parts).toHaveLength(250);
      expect(resource.coverage).toBe("partial");
      expect(resource.omittedKinds).toEqual(["comment"]);
      expect(resource.unavailableReason).toBeNull();
      expect(gatheredSpan?.attributes.get("decision.gather.resource_part_limit")).toBe(250);
      expect(gatheredSpan?.attributes.get("decision.gather.resource_part_limited_count")).toBe(1);
      expect(gatheredSpan?.attributes.get("decision.gather.resource_omitted_part_count")).toBe(1);
    }),
  );

  it.effect(
    "declares gone and oversized material honestly and keeps chip text for a dismissed resource",
    () =>
      Effect.gen(function* () {
        const { conversation } = yield* gatherWithResources({
          content: document([
            chip(),
            { type: "text", text: " " },
            {
              type: "externalReference",
              attrs: {
                provider: "github",
                identifier: "acme/app#12",
                url: prUrl,
                title: "Fix paging",
              },
            },
            { type: "text", text: " " },
            {
              type: "externalReference",
              attrs: {
                provider: "linear",
                identifier: "REI-9",
                url: "https://linear.app/acme/issue/REI-9",
                title: "Nope",
              },
            },
          ]),
          postRows: [
            {
              externalRef: "linear:issue:REI-9",
              provider: "Linear",
              boundBy: "post",
              dismissedAt: new Date("2026-09-22T00:00:00.000Z"),
              resource: row({
                externalRef: "linear:issue:REI-9",
                url: "https://linear.app/acme/issue/REI-9",
              }),
            },
          ],
          connectorRows: [row({ goneAt: new Date("2026-09-23T00:00:00.000Z") })],
          material: materialFor({
            github: {
              parts: [part("body", "b".repeat(50_000))],
              omittedKinds: ["comment"],
            },
          }),
        });

        expect(conversation.references?.[0]).toMatchObject({
          referenceId: issueRef,
          parts: [],
          unavailableReason: "gone",
          coverage: "complete",
        });
        expect(conversation.references?.[1]).toMatchObject({
          referenceId: prRef,
          coverage: "partial",
          omittedKinds: ["comment"],
          unavailableReason: null,
        });
        expect(resourceAt(conversation, 1).parts[0]?.text.length).toBe(40_000);
        expect(resourceAt(conversation, 1).parts[0]?.truncated).toBe(true);
        expect(conversation.references).toHaveLength(2);
        expect(JSON.stringify(conversation.messages[0]?.content)).toContain(
          "REI-9 · Nope (https://linear.app/acme/issue/REI-9)",
        );
      }),
  );

  it.effect("fits resource material into the room the conversation leaves instead of failing", () =>
    Effect.gen(function* () {
      const { conversation } = yield* gatherWithResources({
        content: document([
          { type: "text", text: `${"x".repeat(135_000)} ` },
          chip(),
          { type: "text", text: ` ${"y".repeat(135_000)}` },
        ]),
        material: materialFor({
          linear: {
            parts: [part("body", "b".repeat(39_000)), part("comment:1", "Latest decision.")],
            omittedKinds: [],
          },
        }),
      });
      const resource = resourceAt(conversation, 0);

      expect(JSON.stringify(conversation).length).toBeLessThanOrEqual(300_000);
      expect(resource.coverage).toBe("partial");
      expect(resource.omittedKinds).toEqual(["comment"]);
      expect(resource.parts.map((item) => [item.partId, item.truncated])).toEqual([["body", true]]);
    }),
  );

  it.effect("truncates resource text without splitting a surrogate pair", () =>
    Effect.gen(function* () {
      const { conversation } = yield* gatherWithResources({
        content: document([chip()]),
        material: materialFor({
          linear: { parts: [part("body", `a${"😀".repeat(30_000)}`)], omittedKinds: [] },
        }),
      });
      const text = resourceAt(conversation, 0).parts[0]?.text ?? "";

      expect(text).toHaveLength(39_999);
      expect(text.at(-1)).not.toMatch(/[\uD800-\uDBFF]/);
      expect(text.endsWith("😀")).toBe(true);
    }),
  );
});
