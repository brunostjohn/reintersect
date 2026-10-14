import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { MeilisearchService } from "@reintersect/effect/services";
import { AnalyticsTestLayer } from "@reintersect/effect/test";
import { Effect, Layer } from "effect";
import { vi } from "vitest";
import {
  NotificationRelevanceScheduling,
  notificationRelevanceKey,
  type ScheduleNotificationRelevanceOptions,
  scheduleNotificationRelevance,
  scheduleReplyRelevance,
  scoreRecipients,
} from "./relevance";

const memory = vi.hoisted(() => ({
  candidateTexts: [] as Array<string>,
  confirmedScopes: [] as Array<ReadonlyArray<unknown>>,
  written: {} as Record<string, ReadonlyArray<string>>,
}));
const publicCircles = vi.hoisted(() => ({
  requests: [] as Array<{ readonly organizationId: string; readonly exceptCircleId: string }>,
}));
const extras = vi.hoisted(() => ({ enabled: true }));

vi.mock("@reintersect/tiptap/server", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    conversationTitlePlainText: ({
      title,
      aiGeneratedTitle,
    }: {
      readonly title: { readonly text?: string };
      readonly aiGeneratedTitle: string | null;
    }) => EffectModule.succeed(title.text?.trim() || aiGeneratedTitle?.trim() || ""),
    convertToPlainText: (_kind: string, document: { readonly text?: string }) =>
      EffectModule.succeed(document.text ?? ""),
  };
});

vi.mock("#memory/extrasFlag", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    logMemoryExtrasOff: () => EffectModule.void,
    memoryExtrasEnabled: () => EffectModule.succeed(extras.enabled),
    memoryExtrasOn: () => EffectModule.succeed(extras.enabled),
  };
});

vi.mock("#memory/publicCircleScopes", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    publicCirclesWithMemory: (options: {
      readonly organizationId: string;
      readonly exceptCircleId: string;
    }) =>
      EffectModule.sync(() => {
        publicCircles.requests.push(options);

        return [{ kind: "circle", organizationId: options.organizationId, teamId: "design" }];
      }),
  };
});

vi.mock("@reintersect/agent-memory", async () => {
  const { Effect: EffectModule } = await import("effect");

  return {
    confirmQueryEntities: ({
      names,
      scopes,
    }: {
      readonly names: ReadonlyArray<string>;
      readonly scopes: ReadonlyArray<unknown>;
    }) =>
      EffectModule.sync(() => {
        memory.confirmedScopes.push(scopes);

        return names.flatMap((text) => memory.written[text] ?? []);
      }),
    queryEntityCandidates: (text: string) => {
      memory.candidateTexts.push(text);

      return [text];
    },
    scopeKey: ({ memberId }: { readonly memberId: string }) => `member:${memberId}`,
  };
});

const POST_ID = "post-relevance";
const POST_TITLE = "Zero sync rollout";
const POST_BODY = "The replica keeps evicting rows";
const POST_TEXT = `${POST_TITLE}\n\n${POST_BODY}`;

interface EntitySeed {
  readonly about?: ReadonlyArray<{ readonly memberId: string; readonly normalizedName: string }>;
  readonly owned?: ReadonlyArray<{ readonly scopeKey: string; readonly normalizedName: string }>;
  readonly remembered?: ReadonlyArray<string>;
  readonly rememberedByReply?: ReadonlyArray<{
    readonly normalizedName: string;
    readonly replyId: string;
  }>;
  readonly replyTexts?: ReadonlyArray<string>;
  readonly written?: Record<string, ReadonlyArray<string>>;
}

interface ProvenanceWhere {
  readonly memory?: {
    readonly provenance?: {
      readonly some?: {
        readonly postId?: string;
        readonly replyId?: { readonly in: ReadonlyArray<string> };
      };
    };
  };
}

const provenanceReplyIds = (where: ProvenanceWhere) =>
  where.memory?.provenance?.some?.replyId?.in ?? [];

const layerFor = (
  {
    about = [],
    owned = [],
    remembered = [],
    rememberedByReply = [],
    replyTexts = [],
    written = {},
  }: EntitySeed,
  post: unknown = {},
) => {
  memory.candidateTexts = [];
  memory.confirmedScopes = [];
  memory.written = written;
  publicCircles.requests = [];

  return Layer.mergeAll(
    Layer.succeed(MeilisearchService, {} as never),
    Layer.succeed(PrismaService, {
      teamMessageBoardPost: {
        findUnique: () =>
          Effect.succeed(
            post === null
              ? null
              : {
                  id: POST_ID,
                  content: { text: POST_BODY },
                  teamId: "circle",
                  title: { text: POST_TITLE },
                  aiGeneratedTitle: null,
                  team: { orgId: "org" },
                },
          ),
      },
      teamMessageBoardPostComment: {
        findMany: () => Effect.succeed(replyTexts.map((text) => ({ content: { text } }))),
      },
      agentMemoryEntity: {
        groupBy: ({ by, where }: { by: ReadonlyArray<string>; where: ProvenanceWhere }) => {
          if (by.includes("memberId")) return Effect.succeed(about);
          if (by.includes("scopeKey")) return Effect.succeed(owned);

          if (where.memory?.provenance?.some?.postId) {
            return Effect.succeed(remembered.map((normalizedName) => ({ normalizedName })));
          }

          const queriedReplyIds = provenanceReplyIds(where);

          return Effect.succeed(
            rememberedByReply
              .filter(({ replyId }) => queriedReplyIds.includes(replyId))
              .map(({ normalizedName }) => ({ normalizedName })),
          );
        },
      },
    } as never),
  );
};

describe("scoreRecipients", () => {
  it.effect("scores each recipient by the share of post entities they already work on", () =>
    Effect.gen(function* () {
      const scores = yield* scoreRecipients({
        postId: POST_ID,
        recipients: ["bruno", "fabia", "austin"],
        replyIds: [],
      });

      expect(scores).toStrictEqual([
        { memberId: "bruno", relevance: 0.5 },
        { memberId: "fabia", relevance: 0.25 },
        { memberId: "austin", relevance: 0 },
      ]);
    }).pipe(
      Effect.provide(
        layerFor({
          remembered: ["agent memory", "notifications"],
          written: { [POST_TEXT]: ["zero sync", "meilisearch"] },
          about: [{ memberId: "bruno", normalizedName: "agent memory" }],
          owned: [
            { scopeKey: "member:bruno", normalizedName: "zero sync" },
            { scopeKey: "member:fabia", normalizedName: "meilisearch" },
            { scopeKey: "member:austin", normalizedName: "billing" },
          ],
        }),
      ),
    ),
  );

  it.effect(
    "confirms names against this circle, the workspace and the workspace's public circles",
    () =>
      Effect.gen(function* () {
        yield* scoreRecipients({ postId: POST_ID, recipients: ["bruno"], replyIds: [] });

        expect(publicCircles.requests).toStrictEqual([
          { organizationId: "org", exceptCircleId: "circle" },
        ]);
        expect(memory.confirmedScopes).toStrictEqual([
          [
            { kind: "circle", organizationId: "org", teamId: "circle" },
            { kind: "workspace", organizationId: "org" },
            { kind: "circle", organizationId: "org", teamId: "design" },
          ],
        ]);
      }).pipe(
        Effect.provide(
          layerFor({
            written: { [POST_TEXT]: ["zero sync"] },
            owned: [{ scopeKey: "member:bruno", normalizedName: "zero sync" }],
          }),
        ),
      ),
  );

  it.effect(
    "reads public circles without asking whether the circle is connected, since it stores only a score",
    () =>
      Effect.gen(function* () {
        const scores = yield* scoreRecipients({
          postId: POST_ID,
          recipients: ["bruno"],
          replyIds: ["reply-1"],
        });

        expect(scores).toStrictEqual([{ memberId: "bruno", relevance: 1 }]);
        expect(Object.keys(scores[0] ?? {})).toStrictEqual(["memberId", "relevance"]);
        expect(memory.confirmedScopes.length).toBeGreaterThan(0);
        expect(
          memory.confirmedScopes.every((scopes) =>
            scopes.some((scope) => JSON.stringify(scope).includes('"teamId":"design"')),
          ),
        ).toBe(true);
      }).pipe(
        Effect.provide(
          layerFor({
            replyTexts: ["meilisearch keeps the index warm"],
            written: { "meilisearch keeps the index warm": ["meilisearch"] },
            owned: [{ scopeKey: "member:bruno", normalizedName: "meilisearch" }],
          }),
        ),
      ),
  );

  it.effect("counts an entity once when both sources name it", () =>
    Effect.gen(function* () {
      const scores = yield* scoreRecipients({
        postId: POST_ID,
        recipients: ["bruno"],
        replyIds: [],
      });

      expect(scores).toStrictEqual([{ memberId: "bruno", relevance: 0.5 }]);
    }).pipe(
      Effect.provide(
        layerFor({
          remembered: ["agent memory", "notifications"],
          about: [{ memberId: "bruno", normalizedName: "agent memory" }],
          owned: [{ scopeKey: "member:bruno", normalizedName: "agent memory" }],
        }),
      ),
    ),
  );

  it.effect("scores a reply against the entities the reply itself carries", () =>
    Effect.gen(function* () {
      const scores = yield* scoreRecipients({
        postId: POST_ID,
        recipients: ["bruno", "fabia"],
        replyIds: ["reply-1"],
      });

      expect(memory.candidateTexts).not.toContain(POST_TEXT);
      expect(scores).toStrictEqual([
        { memberId: "bruno", relevance: 1 },
        { memberId: "fabia", relevance: 0 },
      ]);
    }).pipe(
      Effect.provide(
        layerFor({
          remembered: ["agent memory", "notifications", "billing"],
          rememberedByReply: [{ normalizedName: "zero sync", replyId: "reply-1" }],
          about: [{ memberId: "bruno", normalizedName: "zero sync" }],
        }),
      ),
    ),
  );

  it.effect("counts an entity written only in a covered reply", () =>
    Effect.gen(function* () {
      const scores = yield* scoreRecipients({
        postId: POST_ID,
        recipients: ["bruno"],
        replyIds: ["reply-1"],
      });

      expect(memory.candidateTexts).toContain("meilisearch keeps the index warm");
      expect(scores).toStrictEqual([{ memberId: "bruno", relevance: 1 }]);
    }).pipe(
      Effect.provide(
        layerFor({
          remembered: ["agent memory"],
          replyTexts: ["meilisearch keeps the index warm"],
          written: { "meilisearch keeps the index warm": ["meilisearch"] },
          owned: [{ scopeKey: "member:bruno", normalizedName: "meilisearch" }],
        }),
      ),
    ),
  );

  it.effect("falls back to the conversation when the reply carries nothing of its own", () =>
    Effect.gen(function* () {
      const scores = yield* scoreRecipients({
        postId: POST_ID,
        recipients: ["bruno"],
        replyIds: ["reply-1"],
      });

      expect(memory.candidateTexts).toContain(POST_TEXT);
      expect(scores).toStrictEqual([{ memberId: "bruno", relevance: 0.5 }]);
    }).pipe(
      Effect.provide(
        layerFor({
          remembered: ["agent memory", "notifications"],
          replyTexts: ["thanks!"],
          about: [{ memberId: "bruno", normalizedName: "agent memory" }],
        }),
      ),
    ),
  );

  it.effect("scores nobody when the conversation carries no entities", () =>
    Effect.gen(function* () {
      const scores = yield* scoreRecipients({
        postId: POST_ID,
        recipients: ["bruno"],
        replyIds: [],
      });

      expect(scores).toStrictEqual([]);
    }).pipe(
      Effect.provide(layerFor({ about: [{ memberId: "bruno", normalizedName: "agent memory" }] })),
    ),
  );

  it.effect("scores nobody when the conversation is gone", () =>
    Effect.gen(function* () {
      const scores = yield* scoreRecipients({
        postId: POST_ID,
        recipients: ["bruno"],
        replyIds: [],
      });

      expect(scores).toStrictEqual([]);
    }).pipe(Effect.provide(layerFor({ written: { [POST_TEXT]: ["agent memory"] } }, null))),
  );
});

const makeRelevanceScheduling = () => {
  const scheduled: Array<ScheduleNotificationRelevanceOptions> = [];

  return {
    scheduled,
    layer: Layer.succeed(NotificationRelevanceScheduling, {
      schedule: (options: ScheduleNotificationRelevanceOptions) =>
        Effect.sync(() => {
          scheduled.push(options);
        }),
    }),
  };
};

interface ReplySeed {
  readonly id: string;
  readonly postId: string;
}

const schedulingLayer = (replies: ReadonlyArray<ReplySeed>) =>
  Layer.merge(
    AnalyticsTestLayer,
    Layer.succeed(PrismaService, {
      teamMessageBoardPost: {
        findUnique: () => Effect.succeed({ team: { orgId: "org" } }),
      },
      teamMessageBoardPostComment: {
        findMany: ({ where }: { where: { id: { in: ReadonlyArray<string> } } }) =>
          Effect.succeed(replies.filter(({ id }) => where.id.in.includes(id))),
      },
    } as never),
  );

describe("scheduleNotificationRelevance", () => {
  it.effect("schedules the conversation itself for a post notification", () => {
    extras.enabled = true;
    const relevance = makeRelevanceScheduling();

    return Effect.gen(function* () {
      yield* scheduleNotificationRelevance({
        notificationIds: ["notification-1"],
        postId: POST_ID,
        replyIds: [],
      });

      expect(relevance.scheduled).toStrictEqual([
        { notificationIds: ["notification-1"], postId: POST_ID, replyIds: [] },
      ]);
    }).pipe(Effect.provide(Layer.merge(schedulingLayer([]), relevance.layer)));
  });

  it.effect("schedules nothing without a created row", () => {
    extras.enabled = true;
    const relevance = makeRelevanceScheduling();

    return Effect.gen(function* () {
      yield* scheduleNotificationRelevance({
        notificationIds: [],
        postId: POST_ID,
        replyIds: [],
      });

      expect(relevance.scheduled).toStrictEqual([]);
    }).pipe(Effect.provide(Layer.merge(schedulingLayer([]), relevance.layer)));
  });

  it.effect("schedules nothing while the memory extras are off", () => {
    extras.enabled = false;
    const relevance = makeRelevanceScheduling();

    return Effect.gen(function* () {
      yield* scheduleNotificationRelevance({
        notificationIds: ["notification-1"],
        postId: POST_ID,
        replyIds: [],
      });

      expect(relevance.scheduled).toStrictEqual([]);
    }).pipe(Effect.provide(Layer.merge(schedulingLayer([]), relevance.layer)));
  });
});

describe("scheduleReplyRelevance", () => {
  it.effect("resolves the conversation the replies belong to", () => {
    extras.enabled = true;
    const relevance = makeRelevanceScheduling();

    return Effect.gen(function* () {
      yield* scheduleReplyRelevance({
        notificationIds: ["notification-1", "notification-2"],
        replyIds: ["reply-1", "reply-2"],
      });

      expect(relevance.scheduled).toStrictEqual([
        {
          notificationIds: ["notification-1", "notification-2"],
          postId: POST_ID,
          replyIds: ["reply-1", "reply-2"],
        },
      ]);
    }).pipe(
      Effect.provide(
        Layer.merge(
          schedulingLayer([
            { id: "reply-1", postId: POST_ID },
            { id: "reply-2", postId: POST_ID },
          ]),
          relevance.layer,
        ),
      ),
    );
  });

  it.effect("drops a reply that belongs to another conversation", () => {
    extras.enabled = true;
    const relevance = makeRelevanceScheduling();

    return Effect.gen(function* () {
      yield* scheduleReplyRelevance({
        notificationIds: ["notification-1"],
        replyIds: ["reply-1", "reply-elsewhere"],
      });

      expect(relevance.scheduled).toStrictEqual([
        { notificationIds: ["notification-1"], postId: POST_ID, replyIds: ["reply-1"] },
      ]);
    }).pipe(
      Effect.provide(
        Layer.merge(
          schedulingLayer([
            { id: "reply-1", postId: POST_ID },
            { id: "reply-elsewhere", postId: "post-other" },
          ]),
          relevance.layer,
        ),
      ),
    );
  });

  it.effect("schedules nothing once the reply is gone", () => {
    extras.enabled = true;
    const relevance = makeRelevanceScheduling();

    return Effect.gen(function* () {
      yield* scheduleReplyRelevance({
        notificationIds: ["notification-1"],
        replyIds: ["reply-deleted"],
      });

      expect(relevance.scheduled).toStrictEqual([]);
    }).pipe(Effect.provide(Layer.merge(schedulingLayer([]), relevance.layer)));
  });
});

describe("notificationRelevanceKey", () => {
  it("separates a digest re-score from the score of the conversation alone", () => {
    expect(
      notificationRelevanceKey({
        notificationIds: ["notification-1"],
        postId: POST_ID,
        replyIds: [],
      }),
    ).toBe(`relevance-${POST_ID}-post-notification-1`);
    expect(
      notificationRelevanceKey({
        notificationIds: ["notification-1"],
        postId: POST_ID,
        replyIds: ["reply-1", "reply-2"],
      }),
    ).toBe(`relevance-${POST_ID}-reply-2-notification-1`);
  });
});
