import { describe, expect, it } from "@effect/vitest";
import { PrismaService } from "@reintersect/database";
import { RedisClientService } from "@reintersect/effect/services/redis";
import { AnalyticsTestLayer, PosthogTest, WebPushTestLayer } from "@reintersect/effect/test";
import { Array, Effect, Layer } from "effect";
import { vi } from "vitest";
import { WorkspaceModelAccountLapsedNotification } from "./workspaceModelAccountLapsed";

vi.mock("#activity/signals/integrations", async (importOriginal) =>
  (await import("#testFixtures/activitySignals")).withoutActivitySignals(await importOriginal()),
);

const FAILED_AT = new Date("2026-10-02T09:00:00.000Z");

const PAYLOAD = { organizationId: "org-1", authId: "auth-1", lapsedOn: "2026-10-02" };

interface ShareRow {
  readonly organizationId: string;
  readonly sharedByMember: { readonly id: string; readonly deactivated: boolean };
  readonly organization: { readonly name: string };
}

interface AuthRow {
  readonly organizationId: string | null;
  readonly provider: "AnthropicClaudeCode" | "OpenAICodex";
  readonly refreshFailedAt: Date | null;
  readonly shares: readonly ShareRow[];
}

interface CreateManyArgs {
  readonly data: ReadonlyArray<{ readonly id?: string; readonly memberId: string }>;
}

const WORKSPACE_ACCOUNT: AuthRow = {
  organizationId: "org-1",
  provider: "AnthropicClaudeCode",
  refreshFailedAt: FAILED_AT,
  shares: [],
};

const sharedAccount = (deactivated = false): AuthRow => ({
  organizationId: null,
  provider: "OpenAICodex",
  refreshFailedAt: FAILED_AT,
  shares: [
    {
      organizationId: "org-2",
      sharedByMember: { id: "member-elsewhere", deactivated: false },
      organization: { name: "Elsewhere" },
    },
    {
      organizationId: "org-1",
      sharedByMember: { id: "member-sharer", deactivated },
      organization: { name: "Acme" },
    },
  ],
});

const fixture = (auth: AuthRow | null = WORKSPACE_ACCOUNT) => {
  const stored = new Set<string>();
  const inserted: number[] = [];
  const findAuth = vi.fn(() => Effect.succeed(auth));
  const findAdmins = vi.fn(() => Effect.succeed([{ id: "member-owner" }, { id: "member-admin" }]));
  const createManyAndReturn = vi.fn(({ data }: CreateManyArgs) =>
    Effect.sync(() => {
      const fresh = data.filter(({ id }) => id !== undefined && !stored.has(id));

      for (const { id } of fresh) stored.add(id ?? "");
      inserted.push(fresh.length);

      return fresh;
    }),
  );
  const layer = Layer.mergeAll(
    Layer.succeed(PrismaService, {
      thirdPartyModelAuth: { findUnique: findAuth },
      member: { findMany: findAdmins },
      notification: { createManyAndReturn },
    } as never),
    Layer.succeed(RedisClientService, {} as never),
    AnalyticsTestLayer,
    WebPushTestLayer,
  );

  return { createManyAndReturn, findAdmins, findAuth, inserted, layer };
};

const run = (payload: typeof PAYLOAD = PAYLOAD) =>
  WorkspaceModelAccountLapsedNotification.run(payload, { deferDelivery: true });

const lapseEvents = Effect.gen(function* () {
  const posthog = yield* PosthogTest;

  const events = yield* posthog.getCapturedEvents;

  return Array.filter(events, ({ event }) => event === "workspace_model_account_lapsed");
});

describe("workspace model account lapse notifications", () => {
  it.effect("tells workspace owners and admins when a workspace subscription lapses", () => {
    const { createManyAndReturn, findAdmins, layer } = fixture();

    return Effect.gen(function* () {
      yield* run();

      expect(findAdmins).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { organizationId: "org-1", role: { in: ["owner", "admin"] }, deactivated: false },
        }),
      );
      expect(createManyAndReturn).toHaveBeenCalledWith({
        skipDuplicates: true,
        data: [
          expect.objectContaining({
            memberId: "member-owner",
            notificationType: "workspace-model-account-lapsed",
            subject: "Workspace Claude subscription needs reconnecting",
            body: expect.stringContaining(
              "Reintersect lost access to one of the workspace's Claude",
            ),
            redirectUrl: expect.stringMatching(/\/settings\/workspace\/agents$/),
          }),
          expect.objectContaining({ memberId: "member-admin" }),
        ],
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("tells only the member who shared it when a shared subscription lapses", () => {
    const { createManyAndReturn, findAdmins, layer } = fixture(sharedAccount());

    return Effect.gen(function* () {
      yield* run();

      expect(findAdmins).not.toHaveBeenCalled();
      expect(createManyAndReturn).toHaveBeenCalledWith({
        skipDuplicates: true,
        data: [
          expect.objectContaining({
            memberId: "member-sharer",
            subject: "Your shared ChatGPT subscription needs reconnecting",
            body: expect.stringContaining("the ChatGPT subscription you shared with Acme."),
            redirectUrl: expect.stringMatching(/\/settings\/agents$/),
          }),
        ],
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("creates one notification and one lapse event however often it is queued", () => {
    const { createManyAndReturn, inserted, layer } = fixture();

    return Effect.gen(function* () {
      yield* run();
      yield* run();

      const ids = createManyAndReturn.mock.calls.map(([{ data }]) => data[0]?.id);
      const events = yield* lapseEvents;

      expect(ids[0]).toBe(ids[1]);
      expect(inserted).toStrictEqual([2, 0]);
      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        model_provider: "AnthropicClaudeCode",
        owner_kind: "workspace",
        $insert_id: "pool-auth-1-2026-10-02",
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("records a shared lapse once with its owner kind", () => {
    const { inserted, layer } = fixture(sharedAccount());

    return Effect.gen(function* () {
      yield* run();
      yield* run();

      const events = yield* lapseEvents;

      expect(inserted).toStrictEqual([1, 0]);
      expect(events).toHaveLength(1);
      expect(events[0]?.properties).toMatchObject({
        model_provider: "OpenAICodex",
        owner_kind: "shared",
        $insert_id: "pool-auth-1-2026-10-02",
      });
    }).pipe(Effect.provide(layer));
  });

  it.effect("skips a sharer who was deactivated", () => {
    const { createManyAndReturn, layer } = fixture(sharedAccount(true));

    return Effect.gen(function* () {
      yield* run();

      expect(createManyAndReturn).not.toHaveBeenCalled();
      expect(yield* lapseEvents).toStrictEqual([]);
    }).pipe(Effect.provide(layer));
  });

  it.effect("stays quiet once the account was reconnected or lapsed again on another day", () => {
    const reconnected = fixture({ ...WORKSPACE_ACCOUNT, refreshFailedAt: null });
    const relapsed = fixture({
      ...WORKSPACE_ACCOUNT,
      refreshFailedAt: new Date("2026-10-04T09:00:00.000Z"),
    });

    return Effect.gen(function* () {
      yield* run().pipe(Effect.provide(reconnected.layer));
      yield* run().pipe(Effect.provide(relapsed.layer));

      expect(reconnected.findAdmins).not.toHaveBeenCalled();
      expect(reconnected.createManyAndReturn).not.toHaveBeenCalled();
      expect(relapsed.createManyAndReturn).not.toHaveBeenCalled();
    });
  });
});
