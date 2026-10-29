import type { HomeBriefModelOutput } from "#home/briefPrompt";
import type { BriefEvent, HomeBriefConversationContext } from "#home/types";
import { describe, expect, it } from "@effect/vitest";
import { m } from "@reintersect/copy/messages";
import {
  BRUNO_MEMBER_ID,
  BRUNO_USER_ID,
  FABIA_MEMBER_ID,
  type Prisma,
  PrismaService,
  REINTERSECT_ORG_ID,
} from "@reintersect/database";
import {
  foldAssistantTranscript,
  summarizeTranscript,
} from "@reintersect/database/agentTranscript";
import { createUlid } from "@reintersect/database/ulid";
import { CircleChatFlag } from "@reintersect/zero/mutations";
import { createAllDbsLayer } from "@reintersect/zero/test";
import { Effect, Layer, Option, Ref } from "effect";
import { seedChatCircle, seedChatConversation } from "#ai/tools/circleChat/testFixtures";
import { loadHomeBriefEvents } from "#home/briefEvents";
import { HomeBriefModel, HomeBriefModelError } from "#home/briefModel";
import { HOME_BRIEF_PROMPT_VERSION, homeBriefPrompt } from "#home/briefPrompt";
import { citedSentences, generateHomeBrief } from "#home/generateBrief";

const WINDOW_END = new Date("2031-01-11T08:00:00.000Z");

const WINDOW_START = new Date("2031-01-10T18:00:00.000Z");

const RAN_AT = new Date("2031-01-11T02:00:00.000Z");

const PROMPT_EVENT_ID = createUlid(RAN_AT.getTime() - 60_000);

const REPLY_EVENT_ID = createUlid(RAN_AT.getTime() - 30_000);

const DOC = { type: "doc", content: [{ type: "paragraph" }] };

const DECLARED = "Shipped the limiter behind a flag";

const UNREADABLE = "Rotated the signing keys";

const REMOVED_SUMMARY = "Drafted an older plan";

const PULL_REQUEST = { number: "12", repository: "reintersect/api" };

const FlagOn = Layer.succeed(
  CircleChatFlag,
  CircleChatFlag.of({ isEnabled: () => Effect.succeed(true) }),
);

const seedWindow = Effect.gen(function* () {
  const db = yield* PrismaService;

  const conversation = yield* db.memberAgentConversation.create({
    data: {
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Rate limits",
      conversationType: "claudeCode",
      lastRespondedAt: RAN_AT,
    },
    select: { id: true },
  });
  const prompt = yield* db.memberAgentConversationUserMessage.create({
    data: { conversationId: conversation.id, authorId: BRUNO_MEMBER_ID, content: DOC },
    select: { id: true },
  });
  const reply = yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      conversationId: conversation.id,
      message: { id: "assistant-1", role: "assistant", parts: [] },
    },
    select: { id: true },
  });

  yield* db.memberAgentConversationEvent.createMany({
    data: [
      {
        id: PROMPT_EVENT_ID,
        conversationId: conversation.id,
        sortPath: PROMPT_EVENT_ID,
        userMessageId: prompt.id,
      },
      {
        id: REPLY_EVENT_ID,
        conversationId: conversation.id,
        sortPath: REPLY_EVENT_ID,
        assistantMessageId: reply.id,
      },
    ],
  });
  yield* db.memberBrief.create({
    data: {
      id: "brief-1",
      memberId: BRUNO_MEMBER_ID,
      windowStartedAt: WINDOW_START,
      windowEndedAt: WINDOW_END,
    },
  });

  return conversation.id;
});

const declareOutcome = (conversationId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberAgentConversationAssistantMessage.updateMany({
      where: { conversationId },
      data: {
        transcriptSummary: {
          ...summarizeTranscript({ fold: foldAssistantTranscript([]) }),
          outcome: { anchor: 0, kind: "complete", sentence: DECLARED },
        },
      },
    }),
  );

const removeListedSummary = (conversationId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberAgentConversationSummary.create({
      data: {
        memberAgentConversationId: conversationId,
        summary: REMOVED_SUMMARY,
        deletedAt: RAN_AT,
      },
      select: { id: true },
    }),
  );

const openPullRequest = (conversationId: string) =>
  Effect.flatMap(PrismaService, (db) =>
    db.memberAgentConversationCodingSandbox.create({
      data: {
        conversationId,
        vercelSandboxName: "home-brief-test",
        lastTurnAt: RAN_AT,
        expiresAt: WINDOW_END,
        repositories: {
          create: {
            githubInstallationId: "installation-1",
            githubRepositoryId: "repository-1",
            owner: "reintersect",
            name: "api",
            localPath: "/workspace/api",
            defaultBranch: "main",
            baseSha: "base",
            pullRequestNumber: 12,
            pullRequestState: "open",
          },
        },
      },
      select: { id: true },
    }),
  );

const seedUnreadableRun = Effect.flatMap(PrismaService, (db) =>
  db.memberAgentConversation.create({
    data: {
      memberId: FABIA_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Key rotation",
      conversationType: "codex",
      lastRespondedAt: RAN_AT,
      summaries: { create: { summary: UNREADABLE } },
    },
    select: { id: true },
  }),
);

const AGENT_SOURCES = {
  participantIds: [BRUNO_MEMBER_ID],
  messageCount: 2,
  messageIds: [PROMPT_EVENT_ID, REPLY_EVENT_ID],
  agentKind: "claudeCode",
};

const loadBrief = Effect.flatMap(PrismaService, (db) =>
  db.memberBrief.findUniqueOrThrow({ where: { id: "brief-1" } }),
);

const modelLayer = (
  calls: Ref.Ref<number>,
  answer: (
    events: ReadonlyArray<BriefEvent>,
    context: ReadonlyArray<HomeBriefConversationContext>,
  ) => Effect.Effect<HomeBriefModelOutput, HomeBriefModelError>,
) =>
  Layer.succeed(
    HomeBriefModel,
    new HomeBriefModel({
      model: "stub/model",
      write: ({ memberId, events, context }) =>
        Ref.update(calls, (count) => count + 1).pipe(
          Effect.zipRight(answer(events, context)),
          Effect.map((output) => ({ output, costUsd: Option.some(0.0004) })),
          Effect.mapError(() => new HomeBriefModelError({ memberId })),
        ),
    }),
  );

const generate = generateHomeBrief({
  memberId: BRUNO_MEMBER_ID,
  windowEndedAt: WINDOW_END.getTime(),
});

describe("citedSentences", () => {
  it("keeps sentences that cite the prompt's handles and drops the rest", () => {
    const sentences = citedSentences(
      {
        sentences: [
          {
            section: "agents",
            text: "Reintersect finished the plan.",
            eventIds: ["e1"],
            sure: true,
          },
          { section: "moved", text: "Made up.", eventIds: ["e2"], sure: true },
          { section: "agents", text: "Cited by its real id.", eventIds: ["run-1"], sure: true },
        ],
      },
      [
        {
          _tag: "agentRun",
          id: "run-1",
          conversationId: "chat-1",
          title: "Plan",
          circleId: null,
          circleName: null,
          agentKind: "reintersect",
          outcome: "finished",
          outcomeLine: null,
          at: 1,
          participantIds: ["theo"],
          messageCount: 2,
          messageIds: ["e-prompt", "e-reply"],
        },
      ],
    );

    expect(sentences).toStrictEqual([
      {
        id: "run-1-0",
        section: "agents",
        text: "Reintersect finished the plan.",
        sure: true,
        citations: [
          { kind: "agentChat", id: "chat-1", messageId: null, circleId: null, focus: null },
        ],
        participantIds: ["theo"],
        messageCount: 2,
        messageIds: ["e-prompt", "e-reply"],
        agentKind: "reintersect",
      },
    ]);
  });

  it("keeps a sentence to one kind of source, so its ids open with one query", () => {
    const [sentence] = citedSentences(
      {
        sentences: [
          { section: "moved", text: "Two things moved.", eventIds: ["e1", "e2"], sure: true },
        ],
      },
      [
        {
          _tag: "decided",
          id: "d-1",
          postId: "post-1",
          title: "Pricing",
          circleId: "c-1",
          circleName: "Product",
          actorName: "Kai",
          messageId: null,
          at: 2,
          participantIds: ["kai"],
          messageCount: 3,
          messageIds: ["m-1", "m-2", "m-3"],
          agentKind: null,
        },
        {
          _tag: "agentRun",
          id: "run-1",
          conversationId: "chat-1",
          title: "Plan",
          circleId: null,
          circleName: null,
          agentKind: "codex",
          outcome: "finished",
          outcomeLine: null,
          at: 1,
          participantIds: ["theo"],
          messageCount: 2,
          messageIds: ["e-prompt", "e-reply"],
        },
      ],
    );

    expect(sentence?.citations.map(({ kind }) => kind)).toStrictEqual(["conversation"]);
    expect(sentence).toMatchObject({
      participantIds: ["kai"],
      messageCount: 3,
      messageIds: ["m-1", "m-2", "m-3"],
      agentKind: null,
    });
  });

  it("cites a story's status change as the story, apart from other kinds of source", () => {
    const [sentence] = citedSentences(
      {
        sentences: [
          { section: "moved", text: "Billing is done.", eventIds: ["e1", "e2"], sure: true },
        ],
      },
      [
        {
          _tag: "story",
          id: "story-change-1",
          storyId: "story-1",
          title: "Billing migration",
          circleId: "c-1",
          circleName: "Billing",
          at: 3,
          phase: "done",
          fromPhase: "doing",
          why: null,
          actorName: null,
          waitingOn: [],
          whereStands: null,
          participantIds: ["ada"],
          messageCount: 0,
          messageIds: [],
          agentKind: null,
        },
        {
          _tag: "decided",
          id: "d-1",
          postId: "post-1",
          title: "Pricing",
          circleId: "c-1",
          circleName: "Billing",
          actorName: "Kai",
          messageId: null,
          at: 2,
          participantIds: ["kai"],
          messageCount: 3,
          messageIds: ["m-1", "m-2", "m-3"],
          agentKind: null,
        },
      ],
    );

    expect(sentence).toStrictEqual({
      id: "story-change-1-0",
      section: "moved",
      text: "Billing is done.",
      sure: true,
      citations: [{ kind: "story", id: "story-1", messageId: null, circleId: "c-1" }],
      participantIds: ["ada"],
      messageCount: 0,
      messageIds: [],
      agentKind: null,
    });
  });
});

const STORY_ID = "home-brief-story";

const STORY_WHY = "The last invoices moved to the new system.";

const seedStoryChange = (data: Partial<Prisma.StoryUncheckedCreateInput> = {}) =>
  Effect.flatMap(PrismaService, (db) =>
    db.story.create({
      data: {
        id: STORY_ID,
        organizationId: REINTERSECT_ORG_ID,
        audienceKind: "workspace",
        createdByKind: "agent",
        title: "Billing migration",
        phase: "done",
        whereStands: "Every workspace bills on the new system.",
        ...data,
        phaseChanges: {
          create: {
            phase: "done",
            fromPhase: "doing",
            source: "machine",
            why: STORY_WHY,
            at: RAN_AT,
          },
        },
      },
      select: { id: true },
    }),
  );

describe("generateHomeBrief with stories", () => {
  it.effect(
    "cites a readable story's status change as the story and keeps its id out of the prompt",
    () =>
      Effect.gen(function* () {
        const calls = yield* Ref.make(0);

        yield* seedWindow;
        yield* seedStoryChange();
        yield* generate.pipe(
          Effect.provide(
            Layer.merge(
              FlagOn,
              modelLayer(calls, (events) => {
                const prompt = homeBriefPrompt(events);

                expect(events).toMatchObject([
                  { _tag: "agentRun" },
                  { _tag: "story", storyId: STORY_ID, phase: "done", why: STORY_WHY },
                ]);
                expect(prompt).toContain(STORY_WHY);
                expect(prompt).not.toContain(STORY_ID);

                return Effect.succeed({
                  sentences: [
                    {
                      section: "moved",
                      text: "The billing migration story is done.",
                      eventIds: ["e2"],
                      sure: true,
                    },
                  ],
                });
              }),
            ),
          ),
        );

        const brief = yield* loadBrief;

        expect(brief.sentences).toMatchObject([
          {
            section: "moved",
            text: "The billing migration story is done.",
            citations: [{ kind: "story", id: STORY_ID, messageId: null, circleId: null }],
            messageCount: 0,
            messageIds: [],
          },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "tells the model nothing about a story the member can't open",
    () =>
      Effect.gen(function* () {
        const calls = yield* Ref.make(0);
        const seen = yield* Ref.make<ReadonlyArray<BriefEvent>>([]);

        yield* seedWindow;
        yield* seedStoryChange({ audienceKind: "member", audienceMemberId: FABIA_MEMBER_ID });
        yield* generate.pipe(
          Effect.provide(
            Layer.merge(
              FlagOn,
              modelLayer(calls, (given) => Effect.as(Ref.set(seen, given), { sentences: [] })),
            ),
          ),
        );

        const events = yield* Ref.get(seen);

        expect(events.map(({ _tag }) => _tag)).toStrictEqual(["agentRun"]);
        expect(homeBriefPrompt(events)).not.toContain(STORY_WHY);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "writes a template line for the story when the model fails",
    () =>
      Effect.gen(function* () {
        const calls = yield* Ref.make(0);

        yield* seedWindow;
        yield* seedStoryChange();
        yield* generate.pipe(
          Effect.provide(
            Layer.merge(
              FlagOn,
              modelLayer(calls, () =>
                Effect.fail(new HomeBriefModelError({ memberId: BRUNO_MEMBER_ID })),
              ),
            ),
          ),
        );

        const brief = yield* loadBrief;

        expect(brief.fallback).toBe(true);
        expect(brief.sentences).toMatchObject([
          { section: "agents" },
          {
            section: "moved",
            text: m.activity_brief_story_moved({
              title: "Billing migration",
              status: m.circle_chat_status_phase({ phase: "done" }),
            }),
            citations: [{ kind: "story", id: STORY_ID }],
          },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

describe("loadHomeBriefEvents", () => {
  it.effect(
    "never recaps a conversation going quiet",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;

        const teamId = yield* seedChatCircle({ slug: "brief-quiet" });
        const agreedThenQuiet = `${teamId}-agreed`;
        const onlyQuiet = `${teamId}-quiet`;
        yield* seedChatConversation({ teamId, id: agreedThenQuiet, title: "Pricing", minute: 0 });
        yield* seedChatConversation({ teamId, id: onlyQuiet, title: "Offsite", minute: 1 });
        yield* db.conversationStatusChange.createMany({
          data: [
            { postId: agreedThenQuiet, toPhase: "agreed", minutes: 0 },
            { postId: agreedThenQuiet, toPhase: "quiet", minutes: 30 },
            { postId: onlyQuiet, toPhase: "quiet", minutes: 30 },
          ].map(({ postId, toPhase, minutes }) => ({
            teamId,
            postId,
            toPhase: toPhase as "agreed" | "quiet",
            source: "machine" as const,
            evidenceAt: new Date(RAN_AT.getTime() + minutes * 60_000),
            createdAt: new Date(RAN_AT.getTime() + minutes * 60_000),
          })),
        });

        const events = yield* loadHomeBriefEvents({
          reader: { memberId: BRUNO_MEMBER_ID, orgId: REINTERSECT_ORG_ID, userId: BRUNO_USER_ID },
          startedAt: WINDOW_START,
          endedAt: WINDOW_END,
        });
        const conversations = events.filter(
          (event) => "postId" in event && [agreedThenQuiet, onlyQuiet].includes(event.postId),
        );

        expect(conversations).toEqual([
          expect.objectContaining({ _tag: "agreed", postId: agreedThenQuiet }),
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});

describe("generateHomeBrief", () => {
  it.effect(
    "passes conversation outcome evidence to the writer and persists its grounded sentence",
    () =>
      Effect.gen(function* () {
        const db = yield* PrismaService;
        const calls = yield* Ref.make(0);

        yield* seedWindow;
        const teamId = yield* seedChatCircle({ slug: "brief-outcome" });
        const postId = `${teamId}-post`;
        yield* seedChatConversation({ teamId, id: postId, title: "Design outreach", minute: 0 });
        yield* db.conversationCard.update({
          where: { id: postId },
          data: {
            phase: "agreed",
            whereStands: "Outreach is proposed, not arranged.",
            updatedAt: RAN_AT,
          },
        });
        yield* db.teamMessageBoardPostComment.create({
          data: {
            postId,
            teamId,
            authorId: BRUNO_MEMBER_ID,
            content: {
              type: "doc",
              content: [
                {
                  type: "paragraph",
                  content: [{ type: "text", text: "We should speak to the designer." }],
                },
              ],
            },
            createdAt: RAN_AT,
          },
        });
        yield* db.conversationStatusChange.create({
          data: {
            teamId,
            postId,
            toPhase: "agreed",
            source: "machine",
            evidenceAt: RAN_AT,
            createdAt: RAN_AT,
          },
        });
        yield* generate.pipe(
          Effect.provide(
            Layer.merge(
              FlagOn,
              modelLayer(calls, (events, context) => {
                expect(context).toMatchObject([
                  {
                    postId,
                    state: { phase: "agreed", whereStands: "Outreach is proposed, not arranged." },
                    messages: [{ text: "We should speak to the designer." }],
                  },
                ]);
                const prompt = homeBriefPrompt(events, context);
                expect(prompt).toContain("Outreach is proposed, not arranged.");
                expect(prompt).not.toContain(postId);

                return Effect.succeed({
                  sentences: [
                    {
                      section: "agreed",
                      text: "Outreach to the designer is proposed, not arranged.",
                      eventIds: ["e2"],
                      sure: true,
                    },
                  ],
                });
              }),
            ),
          ),
        );

        const brief = yield* loadBrief;

        expect(brief.sentences).toMatchObject([
          {
            text: "Outreach to the designer is proposed, not arranged.",
            sure: true,
            citations: [{ id: postId }],
          },
        ]);
        expect(brief.fallback).toBe(false);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "writes the model's cited sentences and records cost",
    () =>
      Effect.gen(function* () {
        const calls = yield* Ref.make(0);
        const conversationId = yield* seedWindow;

        yield* generate.pipe(
          Effect.provide(
            Layer.merge(
              FlagOn,
              modelLayer(calls, () =>
                Effect.succeed({
                  sentences: [
                    {
                      section: "agents",
                      text: "Reintersect finished “Rate limits”.",
                      eventIds: ["e1"],
                      sure: true,
                    },
                  ],
                }),
              ),
            ),
          ),
        );

        const brief = yield* loadBrief;

        expect(yield* Ref.get(calls)).toBe(1);
        expect(brief).toMatchObject({
          status: "ready",
          fallback: false,
          model: "stub/model",
          promptVersion: HOME_BRIEF_PROMPT_VERSION,
          costUsd: 0.0004,
        });
        expect(brief.sentences).toMatchObject([
          {
            section: "agents",
            citations: [{ kind: "agentChat", id: conversationId }],
            ...AGENT_SOURCES,
          },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "tells the model what a readable run did and nothing about a run the member can't read",
    () =>
      Effect.gen(function* () {
        const calls = yield* Ref.make(0);
        const seen = yield* Ref.make<ReadonlyArray<BriefEvent>>([]);

        const conversationId = yield* seedWindow;
        const unreadable = yield* seedUnreadableRun;

        yield* declareOutcome(conversationId);
        yield* removeListedSummary(conversationId);
        yield* generate.pipe(
          Effect.provide(
            Layer.merge(
              FlagOn,
              modelLayer(calls, (given) => Effect.as(Ref.set(seen, given), { sentences: [] })),
            ),
          ),
        );

        const events = yield* Ref.get(seen);
        const prompt = homeBriefPrompt(events);

        expect(events).toMatchObject([
          { _tag: "agentRun", conversationId, outcome: "finished", outcomeLine: `${DECLARED}.` },
        ]);
        expect(prompt).toContain(`${DECLARED}.`);
        expect(prompt).not.toContain(REMOVED_SUMMARY);
        expect(prompt).not.toContain(UNREADABLE);
        expect(prompt).not.toContain(unreadable.id);
        expect(prompt).not.toContain(conversationId);
        expect(prompt).not.toContain(BRUNO_MEMBER_ID);
        expect(prompt).not.toContain(REPLY_EVENT_ID);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "falls back to template sentences that say what the run did when the model fails",
    () =>
      Effect.gen(function* () {
        const calls = yield* Ref.make(0);
        const conversationId = yield* seedWindow;

        yield* openPullRequest(conversationId);
        yield* generate.pipe(
          Effect.provide(
            Layer.merge(
              FlagOn,
              modelLayer(calls, () =>
                Effect.fail(new HomeBriefModelError({ memberId: BRUNO_MEMBER_ID })),
              ),
            ),
          ),
        );

        const brief = yield* loadBrief;

        expect(brief).toMatchObject({
          status: "ready",
          fallback: true,
          model: null,
          promptVersion: null,
        });
        expect(brief.sentences).toHaveLength(1);
        expect(brief.sentences).toMatchObject([
          {
            section: "agents",
            text: expect.stringContaining(`${m.agents_all_outcome_pr_open(PULL_REQUEST)}.`),
            ...AGENT_SOURCES,
          },
        ]);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "never calls the model twice for the same away window",
    () =>
      Effect.gen(function* () {
        const calls = yield* Ref.make(0);
        const layer = Layer.merge(
          FlagOn,
          modelLayer(calls, () => Effect.succeed({ sentences: [] })),
        );

        yield* seedWindow;
        yield* generate.pipe(Effect.provide(layer));
        yield* generate.pipe(Effect.provide(layer));

        expect(yield* Ref.get(calls)).toBe(1);
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );

  it.effect(
    "leaves the brief alone when the flag is off",
    () =>
      Effect.gen(function* () {
        const calls = yield* Ref.make(0);

        yield* seedWindow;
        yield* generate.pipe(
          Effect.provide(modelLayer(calls, () => Effect.succeed({ sentences: [] }))),
        );

        expect(yield* Ref.get(calls)).toBe(0);
        expect((yield* loadBrief).status).toBe("pending");
      }).pipe(Effect.provide(createAllDbsLayer({ seed: true }))),
    { timeout: 60_000 },
  );
});
