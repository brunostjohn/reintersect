import type { MemoryScope } from "@reintersect/agent-memory";
import { describe, expect, it } from "@effect/vitest";
import { AgentMemory, MemoryRepositoryAccess } from "@reintersect/agent-memory";
import { PrismaService } from "@reintersect/database";
import { AnalyticsService, CurrentUser } from "@reintersect/effect/services";
import { SYSTEM_METADATA_SENTINEL } from "@reintersect/effect/utils";
import { Array, Effect, JSONSchema, Layer, Option, Ref, Schema } from "effect";
import { vi } from "vitest";
import {
  AgentConversationContext,
  EMPTY_AGENT_TURN_MEMORY_RECORD,
} from "#ai/tools/conversationContext";
import { GithubCoding } from "#services/githubCoding";
import { SearchSyncScheduler } from "#services/searchSync";
import { Audience, ChatReaders, ToolAudience } from "./audience";
import { MEMORY_POLICY_GUIDANCE } from "./memoryLib";
import { Remember, RememberLive } from "./remember";

const USER = { memberId: "member-1", orgId: "org-1", userId: "user-1" };
const CONVERSATION_ID = "conversation-1";

const PLACEHOLDERS = ["", "none", "null"] as const;
const NON_DUE_KINDS = ["preference", "knowledge", "profile", "decision"] as const;

const rememberArguments = Schema.decodeUnknownSync(Remember.parametersSchema);

interface JsonSchemaNode {
  readonly description?: string;
  readonly anyOf?: ReadonlyArray<unknown>;
}

interface ParameterJsonSchema {
  readonly required?: ReadonlyArray<string>;
  readonly properties: Record<string, JsonSchemaNode | undefined>;
}

const strictCall = (kind: string, placeholder: string) =>
  rememberArguments({
    text: `Bruno keeps the ${kind} notes in the handbook.`,
    kind,
    scope: "personal",
    circleId: placeholder,
    repositoryId: placeholder,
    repository: placeholder,
    aboutMemberId: placeholder,
    dueOn: placeholder,
  });

const SECRET_TEXTS: ReadonlyArray<string> = [
  "Staging reads postgres://app:S3cr3tP4ss@db.internal:5432/staging.",
  "The cache is redis://default:Hunter2Hunter2@cache.internal:6379.",
  "The worker token is eyJhbGciOiJIUzI1NiIs.eyJzdWIiOiIxMjM0NTY3ODkwIn0.abcdefghijklmnop.",
  "Set ACME_LICENSE_KEY=4f3c9b2a7e1d8065 before the worker starts.",
  "The rotation digest is 0123456789abcdef0123456789abcdef01234567 for this release.",
];

const WORKSPACE_SCOPE: MemoryScope = { kind: "workspace", organizationId: USER.orgId };
const CIRCLE_SCOPE: MemoryScope = {
  kind: "circle",
  organizationId: USER.orgId,
  teamId: "circle-1",
};

const HELPED_MEMBER = {
  user: { name: "Bruno St John", firstName: "Bruno", lastName: "St John" },
};

const WORKSPACE_MEMBERS = [
  { id: "member-2", user: { name: "Fabia Bright", firstName: "Fabia", lastName: "Bright" } },
];

const CIRCLES = [{ id: "circle-1", name: "Frens" }];

const OUTSIDE_THE_CHAT = 3;

const inSharedChat = Effect.provideService(
  ChatReaders,
  Option.some({
    conversationId: CONVERSATION_ID,
    organizationId: USER.orgId,
    memberIds: [USER.memberId, "member-2"],
    circleIds: ["circle-1"],
  }),
);

const makeStubs = ({
  accessRepository = vi.fn(() => Effect.die(new Error("no github"))),
  added = [{ id: "memory-1" }],
  attributionMemberId: attributedTo,
  circles = CIRCLES,
  connectedCircle = false,
  conversationId = CONVERSATION_ID,
  privateConversation = true,
  sensitiveValues = [] as ReadonlyArray<string>,
}: {
  accessRepository?: ReturnType<typeof vi.fn>;
  added?: ReadonlyArray<{ readonly id: string }>;
  attributionMemberId?: string;
  circles?: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  connectedCircle?: boolean;
  conversationId?: string | null;
  privateConversation?: boolean;
  sensitiveValues?: ReadonlyArray<string>;
} = {}) =>
  Effect.gen(function* () {
    const record = vi.fn(() => Effect.succeed({ added }));
    const capture = vi.fn(() => Effect.void);
    const scheduleMemorySync = vi.fn(() => Effect.void);
    const allowedScopes = yield* Ref.make<ReadonlyArray<MemoryScope>>([
      WORKSPACE_SCOPE,
      CIRCLE_SCOPE,
    ]);
    const turnRecord = yield* Ref.make(EMPTY_AGENT_TURN_MEMORY_RECORD);
    const assistantMessageId = yield* Ref.make("assistant-1");
    const attributionMemberId = yield* Ref.make<string | undefined>(attributedTo);

    const layer = Layer.mergeAll(
      Layer.succeed(CurrentUser, USER),
      Layer.succeed(PrismaService, {
        member: {
          findFirst: ({ where }: { where: { id: string } }) =>
            Effect.succeed(where.id === USER.memberId ? HELPED_MEMBER : null),
          findMany: () => Effect.succeed(WORKSPACE_MEMBERS),
          count: ({ where }: { where: { teamMember?: unknown } }) =>
            Effect.succeed(where.teamMember === undefined ? OUTSIDE_THE_CHAT : 0),
        },
        team: { findMany: () => Effect.succeed(circles) },
      } as never),
      Layer.succeed(AgentMemory, { record } as never),
      Layer.succeed(AnalyticsService, { forSubject: () => ({ capture }) } as never),
      Layer.succeed(SearchSyncScheduler, {
        schedulePostSync: () => Effect.void,
        schedulePostDecisionSync: () => Effect.void,
        scheduleMemorySync,
      } as never),
      Layer.succeed(MemoryRepositoryAccess, {
        repositoryIdByFullName: () => Effect.succeedNone,
        accessibleRepositoryIds: () =>
          Effect.succeed({ verified: new Set<string>(), degraded: false }),
      }),
      Layer.succeed(GithubCoding, { accessRepository } as never),
      Layer.succeed(AgentConversationContext, {
        conversationId: conversationId ?? undefined,
        todoSemaphore: yield* Effect.makeSemaphore(1),
        memory: {
          allowedScopes,
          privateConversation,
          participantMemberIds: [USER.memberId, "member-2"],
          triggeringUserMessageId: "user-message-1",
          assistantMessageId,
          attributionMemberId,
          record: turnRecord,
          sensitiveValues,
          connectedCircle,
          codingEnabled: true,
          repositories: [],
        },
      }),
    );

    return { allowedScopes, capture, layer, record, scheduleMemorySync, turnRecord };
  });

describe("Remember", () => {
  it.effect("records a personal fact, schedules its sync, and captures the outcome", () =>
    Effect.gen(function* () {
      const { capture, layer, record, scheduleMemorySync, turnRecord } = yield* makeStubs();

      const result = yield* RememberLive({
        text: "Bruno reviews pull requests on Fridays.",
        kind: "preference",
        scope: "personal",
      }).pipe(Effect.provide(layer));

      expect(result).toStrictEqual({
        remembered: true,
        memoryId: "memory-1",
        storedScope: "personal",
      });
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({ organizationId: USER.orgId, extractionVersion: null }),
      );
      expect(scheduleMemorySync).toHaveBeenCalledWith("memory-1");
      expect(capture).toHaveBeenCalledWith(
        "agent_memory_remembered_manually",
        expect.objectContaining({
          conversation_id: CONVERSATION_ID,
          scope_kind: "member",
          kind: "preference",
          has_subject_member: false,
        }),
      );
      expect((yield* Ref.get(turnRecord)).rememberedIds).toStrictEqual(["memory-1"]);
    }),
  );

  it.effect("refuses the reserved sentinel and a secret value before writing anything", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs({ sensitiveValues: ["hunter2"] });

      const sentinel = yield* RememberLive({
        text: `ship it${SYSTEM_METADATA_SENTINEL}`,
        kind: "knowledge",
        scope: "workspace",
      }).pipe(Effect.flip, Effect.provide(layer));
      const secret = yield* RememberLive({
        text: "The staging token is hunter2.",
        kind: "knowledge",
        scope: "workspace",
      }).pipe(Effect.flip, Effect.provide(layer));

      expect(sentinel.guidance).toBe(MEMORY_POLICY_GUIDANCE.sentinel);
      expect(secret.guidance).toBe(MEMORY_POLICY_GUIDANCE.secretValue);
      expect(record).not.toHaveBeenCalled();
    }),
  );

  it.effect("writes nothing in a conversation shared with a connected circle", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs({
        connectedCircle: true,
        privateConversation: false,
      });

      const refused = yield* RememberLive({
        text: "Our walk-away is 18% off list.",
        kind: "knowledge",
        scope: "circle",
        circleId: "circle-1",
      }).pipe(Effect.flip, Effect.provide(layer));

      expect(refused.guidance).toBe(MEMORY_POLICY_GUIDANCE.connectedCircleWrite);
      expect(record).not.toHaveBeenCalled();
    }),
  );

  it.effect("refuses every shape of secret the conversation never mentioned", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs();

      const failures = yield* Effect.forEach(SECRET_TEXTS, (text) =>
        Effect.flip(RememberLive({ text, kind: "knowledge", scope: "workspace" })),
      ).pipe(Effect.provide(layer));

      expect(failures.map(({ guidance }) => guidance)).toStrictEqual(
        SECRET_TEXTS.map(() => MEMORY_POLICY_GUIDANCE.secretValue),
      );
      expect(record).not.toHaveBeenCalled();
    }),
  );

  it.effect("records the due date of a dated commitment", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs();

      const result = yield* RememberLive({
        text: "Bruno will send Mara the pricing deck by 19 September 2026.",
        kind: "commitment",
        scope: "personal",
        dueOn: "2026-09-19",
      }).pipe(Effect.provide(layer));

      expect(result).toStrictEqual({
        remembered: true,
        memoryId: "memory-1",
        storedScope: "personal",
      });
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          operations: [
            expect.objectContaining({
              memory: expect.objectContaining({
                kind: "commitment",
                dueAt: new Date("2026-09-19T00:00:00.000Z"),
              }),
            }),
          ],
        }),
      );
    }),
  );

  it.effect("writes every non-dated kind a strict model filled each property of", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs();
      const calls = Array.flatMap(NON_DUE_KINDS, (kind) =>
        Array.map(PLACEHOLDERS, (placeholder) => strictCall(kind, placeholder)),
      );

      const results = yield* Effect.forEach(calls, RememberLive).pipe(Effect.provide(layer));

      expect(results).toStrictEqual(
        calls.map(() => ({
          remembered: true,
          memoryId: "memory-1",
          storedScope: "personal",
        })),
      );
      expect(record).toHaveBeenCalledTimes(calls.length);
      expect(record).toHaveBeenLastCalledWith(
        expect.objectContaining({
          operations: [
            expect.objectContaining({ memory: expect.objectContaining({ dueAt: null }) }),
          ],
        }),
      );
    }),
  );

  it.effect("refuses a due date written as something other than a calendar day", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs();

      const failure = yield* RememberLive(
        rememberArguments({
          text: "Bruno will send Mara the pricing deck next Thursday.",
          kind: "commitment",
          scope: "personal",
          dueOn: "next Thursday",
        }),
      ).pipe(Effect.flip, Effect.provide(layer));

      expect(failure.guidance).toBe(MEMORY_POLICY_GUIDANCE.dueOnFormat);
      expect(record).not.toHaveBeenCalled();
    }),
  );

  it("takes every optional property as a plain string or null the model can always fill", () => {
    const schema = JSONSchema.make(Remember.parametersSchema) as unknown as ParameterJsonSchema;
    const optional = ["circleId", "repositoryId", "repository", "aboutMemberId", "dueOn", "share"];

    expect(schema.required ?? []).toStrictEqual(["text", "kind", "scope"]);
    expect(optional.filter((name) => schema.properties[name]?.anyOf?.length !== 2)).toStrictEqual(
      [],
    );
    expect(schema.properties.dueOn?.description).toContain("YYYY-MM-DD");
    expect(schema.properties.share?.description).toContain("asked for this to be shared");
  });

  it("does not offer the pair scope to a caller outside a direct conversation", () => {
    const decode = Schema.decodeUnknownEither(Remember.parametersSchema);
    const fact = { text: "We agreed on Thursdays.", kind: "knowledge" };

    expect(decode({ ...fact, scope: "pair" })._tag).toBe("Left");
    expect(decode({ ...fact, scope: "workspace" })._tag).toBe("Right");
    expect(JSON.stringify(JSONSchema.make(Remember.parametersSchema))).not.toContain('"pair"');
  });

  it.effect("refuses a due date on a kind that cannot carry one", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs();

      const failure = yield* RememberLive({
        text: "The invoice batch runs at 3am UTC.",
        kind: "knowledge",
        scope: "personal",
        dueOn: "2026-09-19",
      }).pipe(Effect.flip, Effect.provide(layer));

      expect(failure.guidance).toBe(MEMORY_POLICY_GUIDANCE.dueOnUnsupported);
      expect(record).not.toHaveBeenCalled();
    }),
  );

  it.effect("keeps a fact about a person out of a Circle even when asked to share it", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs();

      const failure = yield* RememberLive({
        text: "Austin prefers short replies.",
        kind: "profile",
        scope: "circle",
        circleId: "circle-1",
        share: true,
      }).pipe(Effect.flip, Effect.provide(layer));

      expect(failure.guidance).toBe(MEMORY_POLICY_GUIDANCE.personalOutsideMember);
      expect(record).not.toHaveBeenCalled();
    }),
  );

  it.effect("leaves the grant untouched when the confidentiality rule refuses the write", () =>
    Effect.gen(function* () {
      const { allowedScopes, layer, record } = yield* makeStubs({
        accessRepository: vi.fn(() =>
          Effect.succeed({ repository: { fullName: "reintersect/reintersect" } }),
        ),
      });

      const failure = yield* RememberLive({
        text: "Austin prefers short replies.",
        kind: "profile",
        scope: "repository",
        repositoryId: "904812",
      }).pipe(Effect.flip, Effect.provide(layer));

      expect(failure.guidance).toBe(MEMORY_POLICY_GUIDANCE.personalOutsideMember);
      expect(record).not.toHaveBeenCalled();
      expect(yield* Ref.get(allowedScopes)).toStrictEqual([WORKSPACE_SCOPE, CIRCLE_SCOPE]);
    }),
  );

  it.effect("keeps a personal fact about the person being helped", () =>
    Effect.gen(function* () {
      const { capture, layer, record } = yield* makeStubs();

      yield* RememberLive({
        text: "Bruno St John is allergic to hazelnuts.",
        kind: "personal",
        scope: "personal",
      }).pipe(Effect.provide(layer));

      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          operations: [
            expect.objectContaining({
              memory: expect.objectContaining({ aboutMemberId: USER.memberId }),
            }),
          ],
        }),
      );
      expect(capture).toHaveBeenCalledWith(
        "agent_memory_remembered_manually",
        expect.objectContaining({ has_subject_member: true }),
      );
    }),
  );

  it.effect("reads a placeholder the model filled a property with as nothing at all", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs();

      yield* RememberLive({
        text: "Bruno St John is allergic to hazelnuts.",
        kind: "personal",
        scope: "personal",
        aboutMemberId: "unknown",
        circleId: "",
        repositoryId: "none",
      }).pipe(Effect.provide(layer));

      const missingCircle = yield* RememberLive({
        text: "The deploy runs from dev.",
        kind: "knowledge",
        scope: "circle",
        circleId: "none",
        share: true,
      }).pipe(Effect.flip, Effect.provide(layer));

      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          operations: [
            expect.objectContaining({
              memory: expect.objectContaining({ aboutMemberId: USER.memberId }),
            }),
          ],
        }),
      );
      expect(missingCircle.guidance).toBe(MEMORY_POLICY_GUIDANCE.circleWithoutId);
    }),
  );

  it.effect("stamps the person being helped on a shared role fact with no subject", () =>
    Effect.gen(function* () {
      const { capture, layer, record } = yield* makeStubs({ privateConversation: false });

      const result = yield* RememberLive({
        text: "Bruno St John owns billing for Reintersect.",
        kind: "decision",
        scope: "workspace",
      }).pipe(Effect.provide(layer));

      expect(result).toStrictEqual({
        remembered: true,
        memoryId: "memory-1",
        storedScope: "workspace",
      });
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          operations: [
            expect.objectContaining({
              memory: expect.objectContaining({ aboutMemberId: USER.memberId }),
            }),
          ],
        }),
      );
      expect(capture).toHaveBeenCalledWith(
        "agent_memory_remembered_manually",
        expect.objectContaining({ scope_kind: "workspace", has_subject_member: true }),
      );
    }),
  );

  it.effect("matches a named subject through the workspace's people", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs({ privateConversation: false });

      yield* RememberLive({
        text: "Fabia Bright owns billing for Reintersect.",
        kind: "decision",
        scope: "workspace",
        aboutMemberId: "Fabia",
      }).pipe(Effect.provide(layer));

      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          operations: [
            expect.objectContaining({
              memory: expect.objectContaining({ aboutMemberId: "member-2" }),
            }),
          ],
        }),
      );
    }),
  );

  it.effect("leaves a shared fact about a system with no subject", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs({ privateConversation: false });

      yield* RememberLive({
        text: "The workspace calls its sync engine Zero.",
        kind: "knowledge",
        scope: "workspace",
      }).pipe(Effect.provide(layer));

      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          operations: [
            expect.objectContaining({ memory: expect.objectContaining({ aboutMemberId: null }) }),
          ],
        }),
      );
    }),
  );

  it.effect("keeps a private conversation's shared-scope fact in the person's own memory", () =>
    Effect.gen(function* () {
      const { capture, layer, record } = yield* makeStubs();

      const result = yield* RememberLive({
        text: "Bruno St John owns billing for Reintersect.",
        kind: "decision",
        scope: "workspace",
      }).pipe(Effect.provide(layer));

      expect(result).toStrictEqual({
        remembered: true,
        memoryId: "memory-1",
        storedScope: "personal",
        promotable: {
          memoryId: "memory-1",
          suggestedScope: "circle",
          circles: [{ id: "circle-1", name: "Frens" }],
        },
      });
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          operations: [
            expect.objectContaining({
              memory: expect.objectContaining({
                scope: { kind: "member", organizationId: USER.orgId, memberId: USER.memberId },
                aboutMemberId: null,
              }),
            }),
          ],
        }),
      );
      expect(capture).toHaveBeenCalledWith(
        "agent_memory_remembered_manually",
        expect.objectContaining({ scope_kind: "member" }),
      );
    }),
  );

  it.effect("writes to the Circle the person asked to share it with", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs();

      const result = yield* RememberLive({
        text: "Frens runs its retrospective after every release.",
        kind: "knowledge",
        scope: "circle",
        circleId: "circle-1",
        share: true,
      }).pipe(Effect.provide(layer));

      expect(result).toStrictEqual({
        remembered: true,
        memoryId: "memory-1",
        storedScope: "circle",
      });
      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          operations: [
            expect.objectContaining({
              memory: expect.objectContaining({ scope: CIRCLE_SCOPE }),
            }),
          ],
        }),
      );
    }),
  );

  it.effect(
    "offers the workspace when the person is in no Circle, and never for a commitment",
    () =>
      Effect.gen(function* () {
        const { layer } = yield* makeStubs({ circles: [] });

        const role = yield* RememberLive({
          text: "Bruno St John maintains the release runbook.",
          kind: "knowledge",
          scope: "personal",
        }).pipe(Effect.provide(layer));
        const commitment = yield* RememberLive({
          text: "Bruno St John owns the pricing deck by 19 September 2026.",
          kind: "commitment",
          scope: "personal",
          dueOn: "2026-09-19",
        }).pipe(Effect.provide(layer));
        const chatter = yield* RememberLive({
          text: "Bruno St John is allergic to hazelnuts.",
          kind: "personal",
          scope: "personal",
        }).pipe(Effect.provide(layer));

        expect(role.promotable).toStrictEqual({
          memoryId: "memory-1",
          suggestedScope: "workspace",
          circles: [],
        });
        expect(commitment.promotable).toBeUndefined();
        expect(chatter.promotable).toBeUndefined();
      }),
  );

  it.effect("reports a duplicate as nothing remembered", () =>
    Effect.gen(function* () {
      const { layer, scheduleMemorySync } = yield* makeStubs({ added: [] });

      const result = yield* RememberLive({
        text: "The deploy runs from dev.",
        kind: "knowledge",
        scope: "workspace",
      }).pipe(Effect.provide(layer));

      expect(result).toStrictEqual({ remembered: false, storedScope: "personal" });
      expect(scheduleMemorySync).not.toHaveBeenCalled();
    }),
  );
});

describe("Remember outside a conversation", () => {
  it.effect("writes only manual provenance and reports no conversation", () =>
    Effect.gen(function* () {
      const { capture, layer, record } = yield* makeStubs({ conversationId: null });

      const result = yield* RememberLive({
        text: "reintersect/reintersect runs its tests through pnpm stack exec.",
        kind: "knowledge",
        scope: "workspace",
        share: true,
      }).pipe(Effect.provide(layer));
      const kept = yield* RememberLive({
        text: "Bruno St John owns billing for Reintersect.",
        kind: "decision",
        scope: "workspace",
      }).pipe(Effect.provide(layer));

      expect(result).toStrictEqual({
        remembered: true,
        memoryId: "memory-1",
        storedScope: "workspace",
      });
      expect(kept).toStrictEqual({
        remembered: true,
        memoryId: "memory-1",
        storedScope: "personal",
      });

      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          operations: [
            expect.objectContaining({
              memory: expect.objectContaining({
                provenance: [
                  expect.objectContaining({
                    source: expect.objectContaining({
                      sourceKind: "manual",
                      conversationId: undefined,
                    }),
                  }),
                ],
              }),
            }),
          ],
        }),
      );
      expect(capture).toHaveBeenCalledWith(
        "agent_memory_remembered_manually",
        expect.not.objectContaining({ conversation_id: expect.any(String) }),
      );
    }),
  );
});

const inCircle = (sourceReplyId: Option.Option<string>) =>
  Effect.provideService(
    ToolAudience,
    Audience.Circle({
      allowedCircleIds: ["circle-1"],
      circleId: "circle-1",
      sourcePostId: "post-1",
      sourceReplyId,
    }),
  );

const recordedMemory = (memory: Record<string, unknown>) =>
  expect.objectContaining({
    operations: [expect.objectContaining({ memory: expect.objectContaining(memory) })],
  });

describe("Remember under a circle audience", () => {
  it.effect("writes to the circle's scope, sourced from the reply that asked", () =>
    Effect.gen(function* () {
      const { capture, layer, record } = yield* makeStubs({
        conversationId: null,
        privateConversation: false,
      });

      const result = yield* RememberLive({
        text: "The Frens Circle ships on Thursdays.",
        kind: "knowledge",
        scope: "circle",
      }).pipe(inCircle(Option.some("reply-1")), Effect.provide(layer));

      expect(result).toStrictEqual({
        remembered: true,
        memoryId: "memory-1",
        storedScope: "circle",
      });
      expect(record).toHaveBeenCalledWith(
        recordedMemory({
          scope: CIRCLE_SCOPE,
          provenance: [
            {
              source: { sourceKind: "reply", postId: "post-1", replyId: "reply-1" },
              authorMemberId: USER.memberId,
              observedAt: expect.any(Date),
              quote: null,
            },
          ],
        }),
      );
      expect(capture).toHaveBeenCalledWith(
        "agent_memory_remembered_manually",
        expect.objectContaining({
          scope_kind: "circle",
          target_circle_id: "circle-1",
          remember_surface: "circle_agent",
        }),
      );
    }),
  );

  it.effect("sources a request made in the opening post from that post", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs({
        conversationId: null,
        privateConversation: false,
      });

      yield* RememberLive({
        text: "The Frens Circle ships on Thursdays.",
        kind: "knowledge",
        scope: "circle",
        circleId: "circle-1",
      }).pipe(inCircle(Option.none()), Effect.provide(layer));

      expect(record).toHaveBeenCalledWith(
        recordedMemory({
          scope: CIRCLE_SCOPE,
          provenance: [
            {
              source: { sourceKind: "post", postId: "post-1" },
              authorMemberId: USER.memberId,
              observedAt: expect.any(Date),
              quote: null,
            },
          ],
        }),
      );
    }),
  );

  it.effect("refuses the workspace, personal memory and another circle, and writes nothing", () =>
    Effect.gen(function* () {
      const { capture, layer, record } = yield* makeStubs({
        conversationId: null,
        privateConversation: false,
      });
      const refusal = (args: Parameters<typeof RememberLive>[0]) =>
        RememberLive(args).pipe(
          Effect.flip,
          inCircle(Option.some("reply-1")),
          Effect.provide(layer),
        );

      const failures = yield* Effect.all([
        refusal({ text: "Deploys run from dev.", kind: "knowledge", scope: "workspace" }),
        refusal({ text: "Bruno likes tea.", kind: "preference", scope: "personal" }),
        refusal({
          text: "Deploys run from dev.",
          kind: "knowledge",
          scope: "circle",
          circleId: "circle-2",
        }),
        refusal({
          text: "The indexer is written in Rust.",
          kind: "knowledge",
          scope: "repository",
          repositoryId: "904812",
        }),
      ]);

      expect(failures.map(({ guidance }) => guidance)).toStrictEqual(
        failures.map(() => MEMORY_POLICY_GUIDANCE.rememberOutsideCircle),
      );
      expect(record).not.toHaveBeenCalled();
      expect(capture).not.toHaveBeenCalled();
    }),
  );

  it.effect("refuses a public circle it can read but not write, and grants nothing", () =>
    Effect.gen(function* () {
      const { allowedScopes, capture, layer, record } = yield* makeStubs({
        conversationId: null,
        privateConversation: false,
      });

      const refused = yield* RememberLive({
        text: "Design reviews happen on Tuesdays.",
        kind: "knowledge",
        scope: "circle",
        circleId: "circle-public",
      }).pipe(
        Effect.flip,
        Effect.provideService(
          ToolAudience,
          Audience.Circle({
            allowedCircleIds: ["circle-1"],
            circleId: "circle-1",
            sourcePostId: "post-1",
            sourceReplyId: Option.some("reply-1"),
            publicMemoryScopes: [
              { kind: "circle", organizationId: USER.orgId, teamId: "circle-public" },
            ],
          }),
        ),
        Effect.provide(layer),
      );

      expect(refused.guidance).toBe(MEMORY_POLICY_GUIDANCE.rememberOutsideCircle);
      expect(record).not.toHaveBeenCalled();
      expect(capture).not.toHaveBeenCalled();
      expect(yield* Ref.get(allowedScopes)).toStrictEqual([WORKSPACE_SCOPE, CIRCLE_SCOPE]);
    }),
  );

  it.effect("leaves the analytics surface unset for the caller", () =>
    Effect.gen(function* () {
      const { capture, layer } = yield* makeStubs({ privateConversation: false });

      yield* RememberLive({
        text: "Deploys run from dev.",
        kind: "knowledge",
        scope: "workspace",
      }).pipe(Effect.provide(layer));

      expect(capture).toHaveBeenCalledWith(
        "agent_memory_remembered_manually",
        expect.not.objectContaining({ remember_surface: expect.anything() }),
      );
    }),
  );
});

const PAIR_SCOPE: MemoryScope = {
  kind: "pair",
  organizationId: USER.orgId,
  memberAId: USER.memberId,
  memberBId: "member-2",
};

const inPair = Effect.provideService(
  ToolAudience,
  Audience.Pair({
    memberIds: [USER.memberId, "member-2"],
    allowedCircleIds: ["circle-1"],
    sourceMessageId: "dm-message-1",
  }),
);

describe("Remember under a pair audience", () => {
  it.effect("writes to the pair's own scope, sourced from the message that asked", () =>
    Effect.gen(function* () {
      const { allowedScopes, capture, layer, record } = yield* makeStubs({
        conversationId: null,
        privateConversation: false,
      });

      yield* Ref.set(allowedScopes, [WORKSPACE_SCOPE, CIRCLE_SCOPE, PAIR_SCOPE]);

      const result = yield* RememberLive({
        text: "The launch review moved to Thursdays.",
        kind: "knowledge",
        scope: "pair",
      }).pipe(inPair, Effect.provide(layer));

      expect(result).toStrictEqual({
        remembered: true,
        memoryId: "memory-1",
        storedScope: "pair",
      });
      expect(record).toHaveBeenCalledWith(
        recordedMemory({
          scope: PAIR_SCOPE,
          provenance: [
            {
              source: { sourceKind: "directMessage", memberChatMessageId: "dm-message-1" },
              authorMemberId: USER.memberId,
              observedAt: expect.any(Date),
              quote: null,
            },
          ],
        }),
      );
      expect(capture).toHaveBeenCalledWith(
        "agent_memory_remembered_manually",
        expect.objectContaining({ scope_kind: "pair", remember_surface: "dm_agent" }),
      );
    }),
  );

  it.effect("refuses every scope but the pair's own, and writes nothing", () =>
    Effect.gen(function* () {
      const { allowedScopes, capture, layer, record } = yield* makeStubs({
        conversationId: null,
        privateConversation: false,
      });
      const refusal = (args: Parameters<typeof RememberLive>[0]) =>
        RememberLive(args).pipe(Effect.flip, inPair, Effect.provide(layer));

      yield* Ref.set(allowedScopes, [WORKSPACE_SCOPE, CIRCLE_SCOPE, PAIR_SCOPE]);

      const failures = yield* Effect.all([
        refusal({ text: "Deploys run from dev.", kind: "knowledge", scope: "workspace" }),
        refusal({ text: "Bruno likes tea.", kind: "preference", scope: "personal" }),
        refusal({
          text: "Deploys run from dev.",
          kind: "knowledge",
          scope: "circle",
          circleId: "circle-1",
        }),
        refusal({
          text: "The indexer is written in Rust.",
          kind: "knowledge",
          scope: "repository",
          repositoryId: "904812",
        }),
      ]);

      expect(failures.map(({ guidance }) => guidance)).toStrictEqual(
        failures.map(() => MEMORY_POLICY_GUIDANCE.rememberOutsidePair),
      );
      expect(record).not.toHaveBeenCalled();
      expect(capture).not.toHaveBeenCalled();
    }),
  );

  it.effect("refuses the pair scope from an agent chat and from a circle turn", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs({ privateConversation: false });
      const pairFact = {
        text: "We agreed on Thursdays.",
        kind: "knowledge",
        scope: "pair",
      } as const;
      const refused = RememberLive(pairFact).pipe(Effect.flip);

      const fromChat = yield* refused.pipe(Effect.provide(layer));
      const fromCircle = yield* refused.pipe(
        inCircle(Option.some("reply-1")),
        Effect.provide(layer),
      );

      expect(fromChat.guidance).toBe(MEMORY_POLICY_GUIDANCE.pairOutsideDirect);
      expect(fromCircle.guidance).toBe(MEMORY_POLICY_GUIDANCE.rememberOutsideCircle);
      expect(record).not.toHaveBeenCalled();
    }),
  );
});

describe("Remember in a shared agent chat", () => {
  it.effect(
    "saves a personal fact the asker states to their own memory and never reads it back",
    () =>
      Effect.gen(function* () {
        const { allowedScopes, layer, record } = yield* makeStubs({ privateConversation: false });

        const personal = yield* RememberLive({
          text: "Bruno is allergic to peanuts.",
          kind: "personal",
          scope: "personal",
        }).pipe(inSharedChat, Effect.provide(layer));
        const standing = yield* RememberLive({
          text: "Bruno St John owns billing for Reintersect.",
          kind: "decision",
          scope: "personal",
        }).pipe(inSharedChat, Effect.provide(layer));

        expect(personal).toStrictEqual({
          remembered: true,
          memoryId: "memory-1",
          storedScope: "personal",
        });
        expect(standing).toStrictEqual({
          remembered: true,
          memoryId: "memory-1",
          storedScope: "personal",
        });
        expect(record).toHaveBeenCalledWith(
          expect.objectContaining({
            operations: [
              expect.objectContaining({
                memory: expect.objectContaining({
                  scope: { kind: "member", organizationId: USER.orgId, memberId: USER.memberId },
                  aboutMemberId: USER.memberId,
                }),
              }),
            ],
          }),
        );
        expect(yield* Ref.get(allowedScopes)).toStrictEqual([WORKSPACE_SCOPE, CIRCLE_SCOPE]);
      }),
  );

  it.effect("writes another reader's turn to their own memory, never the owner's", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs({ privateConversation: false });

      yield* RememberLive({
        text: "Fabia is allergic to peanuts.",
        kind: "personal",
        scope: "personal",
      }).pipe(
        inSharedChat,
        Effect.provideService(CurrentUser, { ...USER, memberId: "member-2", userId: "user-2" }),
        Effect.provide(layer),
      );

      expect(record).toHaveBeenCalledWith(
        expect.objectContaining({
          operations: [
            expect.objectContaining({
              memory: expect.objectContaining({
                scope: { kind: "member", organizationId: USER.orgId, memberId: "member-2" },
              }),
            }),
          ],
        }),
      );
      expect(record).not.toHaveBeenCalledWith(
        expect.objectContaining({
          operations: [
            expect.objectContaining({
              memory: expect.objectContaining({
                scope: expect.objectContaining({ memberId: USER.memberId }),
              }),
            }),
          ],
        }),
      );
    }),
  );

  it.effect("refuses a personal write while answering another reader's message", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs({
        attributionMemberId: "member-2",
        privateConversation: false,
      });

      const refused = yield* RememberLive({
        text: "Bruno is allergic to peanuts.",
        kind: "personal",
        scope: "personal",
      }).pipe(Effect.flip, inSharedChat, Effect.provide(layer));

      expect(refused.guidance).toBe(MEMORY_POLICY_GUIDANCE.personalForAnotherPerson);
      expect(record).not.toHaveBeenCalled();
    }),
  );

  it.effect("saves to a circle whose members all read the chat", () =>
    Effect.gen(function* () {
      const { layer, record } = yield* makeStubs({ privateConversation: false });

      const result = yield* RememberLive({
        text: "The Frens circle ships on Thursdays.",
        kind: "knowledge",
        scope: "circle",
        circleId: "circle-1",
      }).pipe(inSharedChat, Effect.provide(layer));

      expect(result).toStrictEqual({
        remembered: true,
        memoryId: "memory-1",
        storedScope: "circle",
      });
      expect(record).toHaveBeenCalledOnce();
    }),
  );

  it.effect("refuses workspace and repository memory that people outside the chat read", () =>
    Effect.gen(function* () {
      const { allowedScopes, layer, record } = yield* makeStubs({
        accessRepository: vi.fn(() =>
          Effect.succeed({ repository: { fullName: "reintersect/indexer" } }),
        ),
        privateConversation: false,
      });
      const refused = (parameters: Parameters<typeof RememberLive>[0]) =>
        RememberLive(parameters).pipe(Effect.flip, inSharedChat, Effect.provide(layer));

      const workspace = yield* refused({
        text: "Releases go out on Thursdays.",
        kind: "knowledge",
        scope: "workspace",
      });
      const repository = yield* refused({
        text: "The indexer is written in Rust.",
        kind: "knowledge",
        scope: "repository",
        repositoryId: "904812",
      });

      expect(workspace.guidance).toBe(MEMORY_POLICY_GUIDANCE.widerThanSharedChat);
      expect(repository.guidance).toBe(MEMORY_POLICY_GUIDANCE.widerThanSharedChat);
      expect(record).not.toHaveBeenCalled();
      expect(yield* Ref.get(allowedScopes)).toStrictEqual([WORKSPACE_SCOPE, CIRCLE_SCOPE]);
    }),
  );
});
