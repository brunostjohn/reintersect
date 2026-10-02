import type { WebReferenceDetails, WebReferenceTarget } from "@reintersect/effect/schema";
import type { UIDataTypes, UIMessagePart, UITools } from "ai";
import { describe, expect, it } from "@effect/vitest";
import { PrismaClientService, PrismaService } from "@reintersect/database";
import { transcriptRows } from "@reintersect/database/agentTranscript";
import {
  insertTranscriptRows,
  transcriptMessageData,
} from "@reintersect/database/agentTranscript/prisma";
import { FABIA_MEMBER_ID } from "@reintersect/database/seedIds";
import { createUlid } from "@reintersect/database/ulid";
import {
  ExternalReferenceNotFound,
  snapshotOfReferenceDetails,
  webRef,
} from "@reintersect/effect/schema";
import {
  ConnectorResources,
  WebPages,
  webReferenceDetailsOfPage,
} from "@reintersect/effect/services";
import { BRUNO_MEMBER_ID, createAllDbsLayer, REINTERSECT_ORG_ID } from "@reintersect/zero/test";
import { Effect, Layer, Option } from "effect";
import { BindAgentMessageReferences } from "#jobs/bindAgentMessageReferences";
import { AgentReferenceSchedulerLive } from "#services/agentReferenceScheduler";
import { AgentReferenceScheduler } from "#services/agentReferenceScheduling";
import { SearchSyncSchedulerLive } from "#services/searchSyncScheduler";
import { BackgroundJobsTest, BackgroundJobsTestLayer } from "#testFixtures/backgroundJobs";

const CONVERSATION_ID = "bind-agent-refs-conversation";

const MESSAGE_ID = "bind-agent-refs-message";

const REPLY_EVENT = { id: "bind-agent-refs-event", sortPath: createUlid(0) };

const FORTUNE_URL = "https://fortune.com/2026/06/01/anthropic-files-ipo/";

const EXAMPLE_URL = "https://example.com/post";

const REUTERS_URL = "https://www.reuters.com/technology/ai";

const GONE_URL = "https://gone.example.com/missing";

interface ResolveCall {
  readonly identifier: string;
  readonly trigger: string | undefined;
  readonly memberId: string | undefined;
}

const resolveCalls: ResolveCall[] = [];

const ConnectorResourcesStub = Layer.effect(
  ConnectorResources,
  Effect.gen(function* () {
    const db = yield* PrismaService;
    const pages = yield* WebPages;

    return ConnectorResources.make({
      resolveExternalReference: ({ requestedBy, target, trigger }) =>
        Effect.gen(function* () {
          const web = target as WebReferenceTarget;

          resolveCalls.push({
            identifier: web.identifier,
            trigger,
            memberId: requestedBy?.memberId,
          });

          if (web.url === GONE_URL)
            return yield* new ExternalReferenceNotFound({ message: "Gone" });

          const page = yield* pages
            .read(web.identifier)
            .pipe(Effect.flatMap(Effect.orDie), Effect.orDie);

          return { details: webReferenceDetailsOfPage(page, null), target: web };
        }) as never,
      writeConnectorResourceSnapshot: ({ details, organizationId }) =>
        Effect.gen(function* () {
          const snapshot = snapshotOfReferenceDetails(details);
          const externalRef = webRef((details as WebReferenceDetails).identifier);
          const webPageId = details.provider === "web" ? details.webPageId : null;
          const write = { ...snapshot, webPageId, syncedAt: null };

          yield* db.connectorResource.upsert({
            where: { organizationId_externalRef: { organizationId, externalRef } },
            create: { organizationId, provider: "Web", externalRef, ...write },
            update: write,
          });

          return { externalRef };
        }).pipe(Effect.orDie) as never,
    });
  }),
);

const DbLayer = createAllDbsLayer({ seed: true });

const testLayer = Layer.mergeAll(
  ConnectorResourcesStub.pipe(Layer.provideMerge(WebPages.Default), Layer.provideMerge(DbLayer)),
  AgentReferenceSchedulerLive.pipe(Layer.provideMerge(BackgroundJobsTestLayer)),
  SearchSyncSchedulerLive.pipe(Layer.provide(BackgroundJobsTestLayer)),
);

const text = (value: string) => ({ type: "text" as const, text: value });

const searchPart = {
  type: "tool-ExecuteConnectorTools",
  toolCallId: "call-search",
  state: "output-available",
  input: { tools: [{ tool_slug: "COMPOSIO_SEARCH_WEB", arguments: { query: "anthropic" } }] },
  output: {
    successful: true,
    error: null,
    data: {
      results: [
        {
          tool_slug: "COMPOSIO_SEARCH_WEB",
          index: 0,
          error: null,
          response: {
            successful: true,
            data: {
              citations: [
                { url: FORTUNE_URL, title: "Anthropic files for IPO", publishedDate: "2026-06-01" },
                { url: REUTERS_URL, title: "Reuters AI" },
              ],
            },
          },
        },
      ],
    },
  },
} satisfies UIMessagePart<UIDataTypes, UITools>;

const seedMessage = Effect.fn("test.seedMessage")(function* (
  parts: ReadonlyArray<UIMessagePart<UIDataTypes, UITools>>,
) {
  const db = yield* PrismaService;
  const client = yield* PrismaClientService;

  const message = { id: MESSAGE_ID, parts };
  const rows = transcriptRows({
    conversationId: CONVERSATION_ID,
    parentEvent: REPLY_EVENT,
    message,
    settled: true,
  });

  yield* db.memberAgentConversation.upsert({
    where: { id: CONVERSATION_ID },
    create: {
      id: CONVERSATION_ID,
      memberId: BRUNO_MEMBER_ID,
      organizationId: REINTERSECT_ORG_ID,
      title: "Research",
    },
    update: {},
  });
  yield* db.memberAgentConversationAssistantMessage.deleteMany({ where: { id: MESSAGE_ID } });
  yield* db.memberAgentConversationAssistantMessage.create({
    data: {
      id: MESSAGE_ID,
      conversationId: CONVERSATION_ID,
      triggeredById: FABIA_MEMBER_ID,
      ...transcriptMessageData({ message, rows, seededAt: new Date(0) }),
    },
  });
  yield* db.memberAgentConversationEvent.create({
    data: { ...REPLY_EVENT, conversationId: CONVERSATION_ID, assistantMessageId: MESSAGE_ID },
  });
  yield* Effect.promise(() => insertTranscriptRows({ tx: client, rows: [rows] }));
});

const runJob = BindAgentMessageReferences.run(
  { conversationId: CONVERSATION_ID, assistantMessageId: MESSAGE_ID },
  Option.none(),
);

const occurrences = Effect.gen(function* () {
  const db = yield* PrismaService;

  return yield* db.referenceOccurrence.findMany({
    where: { sourceKind: "agent_message", sourceId: MESSAGE_ID },
    select: {
      externalRef: true,
      form: true,
      position: true,
      authorMemberId: true,
      agentConversationId: true,
      provider: true,
    },
    orderBy: { position: "asc" },
  });
});

describe("BindAgentMessageReferences", () => {
  it.effect("seeds pages and records cite and search source occurrences in order", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      resolveCalls.length = 0;
      yield* seedMessage([
        searchPart,
        text(
          `Anthropic filed. <Cite url="${FORTUNE_URL}" /> See <Cite url="${EXAMPLE_URL}" />.` +
            ` Also <Cite url="https://app.reintersect.com/circles/all-hands" />` +
            ` <Cite url="https://cdn.example.com/chart.png" /> <Cite url="${GONE_URL}" />`,
        ),
      ]);
      yield* runJob;

      expect(yield* occurrences).toStrictEqual([
        {
          externalRef: webRef(FORTUNE_URL),
          form: "cite",
          position: 0,
          authorMemberId: FABIA_MEMBER_ID,
          agentConversationId: CONVERSATION_ID,
          provider: "Web",
        },
        {
          externalRef: webRef(EXAMPLE_URL),
          form: "cite",
          position: 1,
          authorMemberId: FABIA_MEMBER_ID,
          agentConversationId: CONVERSATION_ID,
          provider: "Web",
        },
        {
          externalRef: webRef(REUTERS_URL),
          form: "search_source",
          position: 2,
          authorMemberId: FABIA_MEMBER_ID,
          agentConversationId: CONVERSATION_ID,
          provider: "Web",
        },
      ]);

      const fortune = yield* db.webPage.findUniqueOrThrow({
        where: { normalizedUrl: FORTUNE_URL },
      });
      const resource = yield* db.connectorResource.findUniqueOrThrow({
        where: {
          organizationId_externalRef: {
            organizationId: REINTERSECT_ORG_ID,
            externalRef: webRef(FORTUNE_URL),
          },
        },
      });

      expect(fortune.seedTitle).toBe("Anthropic files for IPO");
      expect(fortune.seedPublishedAt?.toISOString()).toBe("2026-06-01T00:00:00.000Z");
      expect(resource.title).toBe("Anthropic files for IPO");
      expect(resource.webPageId).toBe(fortune.id);
      expect(resolveCalls.map(({ identifier }) => identifier)).toEqual(
        expect.arrayContaining([FORTUNE_URL, EXAMPLE_URL, REUTERS_URL, GONE_URL]),
      );
      expect(resolveCalls).toHaveLength(4);
      expect(new Set(resolveCalls.map(({ trigger }) => trigger))).toEqual(new Set(["agent"]));
      expect(new Set(resolveCalls.map(({ memberId }) => memberId))).toEqual(
        new Set([FABIA_MEMBER_ID]),
      );
      expect(
        yield* db.webPage.count({ where: { normalizedUrl: { contains: "reintersect" } } }),
      ).toBe(0);
      expect(yield* db.webPage.count({ where: { normalizedUrl: { endsWith: ".png" } } })).toBe(0);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("replaces the occurrence set when the message is bound again", () =>
    Effect.gen(function* () {
      yield* seedMessage([text(`First <Cite url="${FORTUNE_URL}" />`)]);
      yield* runJob;
      yield* seedMessage([text(`Now <Cite url="${EXAMPLE_URL}" />`)]);
      yield* runJob;

      expect(yield* occurrences).toStrictEqual([
        {
          externalRef: webRef(EXAMPLE_URL),
          form: "cite",
          position: 0,
          authorMemberId: FABIA_MEMBER_ID,
          agentConversationId: CONVERSATION_ID,
          provider: "Web",
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("clears occurrences for a message that cites nothing", () =>
    Effect.gen(function* () {
      yield* seedMessage([text(`First <Cite url="${FORTUNE_URL}" />`)]);
      yield* runJob;
      yield* seedMessage([text("Nothing to cite.")]);
      yield* runJob;

      expect(yield* occurrences).toStrictEqual([]);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("keeps the occurrences of a message whose transcript lost an item detail", () =>
    Effect.gen(function* () {
      const db = yield* PrismaService;

      yield* seedMessage([searchPart, text(`First <Cite url="${FORTUNE_URL}" />`)]);
      yield* runJob;

      const bound = yield* occurrences;

      yield* db.memberAgentConversationAssistantItemDetail.deleteMany({
        where: { conversationId: CONVERSATION_ID },
      });
      yield* runJob;

      expect(bound).not.toStrictEqual([]);
      expect(yield* occurrences).toStrictEqual(bound);
    }).pipe(Effect.provide(testLayer)),
  );

  it.effect("schedules one binding per assistant message", () =>
    Effect.gen(function* () {
      const scheduler = yield* AgentReferenceScheduler;
      const backgroundJobs = yield* BackgroundJobsTest;

      yield* scheduler.scheduleBinding({
        conversationId: CONVERSATION_ID,
        assistantMessageId: MESSAGE_ID,
      });

      expect(yield* backgroundJobs.getScheduledJobs).toEqual([
        {
          jobId: "bind-agent-message-references",
          payload: { conversationId: CONVERSATION_ID, assistantMessageId: MESSAGE_ID },
          idempotencyKey: undefined,
          options: {
            attempts: 3,
            backoff: { type: "exponential", delay: 5000, jitter: 0.2 },
            deduplication: { id: `bind-agent-refs:${MESSAGE_ID}` },
          },
        },
      ]);
    }).pipe(Effect.provide(testLayer)),
  );
});
