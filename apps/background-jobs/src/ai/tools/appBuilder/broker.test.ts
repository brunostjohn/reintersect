import type { HarnessV1RequestTransformation } from "@ai-sdk/harness";
import type { HarnessSandboxSession, VercelSandboxInstance } from "@reintersect/effect/services";
import { describe, expect, it } from "@effect/vitest";
import { BRUNO_MEMBER_ID, BRUNO_USER_ID, REINTERSECT_ORG_ID } from "@reintersect/database";
import { RedisClientService, readAppBuilderToken } from "@reintersect/effect/services";
import { backendUrl } from "@reintersect/effect/utils";
import { Array, Effect, Exit, Layer, Option, type Predicate, Redacted, Ref, Scope } from "effect";
import { recallPlaceholder } from "#ai/harness/harnessRecallBroker";
import {
  appBuilderCredentialRule,
  appBuilderEnvironment,
  appBuilderPlaceholder,
  brokerAppBuilderAccess,
} from "./broker";
import { makeAppBuilderSandboxAccess } from "./ownAgent";

const PLACEHOLDER = recallPlaceholder("harness-session-1");

const USER = { memberId: BRUNO_MEMBER_ID, userId: BRUNO_USER_ID, orgId: REINTERSECT_ORG_ID };

const memoryRedis = () => {
  const store = new Map<string, string>();
  const layer = Layer.succeed(RedisClientService, {
    get: (key: string) => Effect.sync(() => store.get(key) ?? null),
    set: (key: string, value: string) =>
      Effect.sync(() => {
        store.set(key, value);

        return true as const;
      }),
    delete: (key: string) => Effect.sync(() => (store.delete(key) ? 1 : 0)),
  } as never);

  return { store, layer };
};

const recordingSandbox = (fail = false) => {
  const installed: Array<HarnessV1RequestTransformation> = [];
  const harnessSandbox = {
    session: {
      addRequestTransformations: (rules: ReadonlyArray<HarnessV1RequestTransformation>) =>
        fail
          ? Promise.reject(new Error("refused"))
          : Promise.resolve(void installed.push(...rules)),
    },
  } as unknown as HarnessSandboxSession;

  return { installed, harnessSandbox };
};

const tokenOf = (rule: HarnessV1RequestTransformation | undefined) =>
  Redacted.make(String(rule?.transform.headers.authorization).replace(/^Bearer /u, ""));

describe("app builder credential brokering", () => {
  it("swaps only the sandbox placeholder on the developer API path of the backend host", () => {
    const rule = appBuilderCredentialRule(PLACEHOLDER, "reibld_secret");
    const origin = new URL(backendUrl);

    expect(rule).toEqual({
      match: {
        host: origin.hostname,
        path: { startsWith: "/v0/apps" },
        headers: [{ key: { exact: "authorization" }, value: { exact: `Bearer ${PLACEHOLDER}` } }],
      },
      transform: { headers: { authorization: "Bearer reibld_secret" } },
    });
    expect(appBuilderEnvironment).toEqual({
      REINTERSECT_BASE_URL: backendUrl.replace(/\/+$/u, ""),
    });
    expect(Object.values(appBuilderEnvironment).join(" ")).not.toContain("reibld_");
  });

  it.effect("issues a member token for the turn and revokes it when the turn scope closes", () => {
    const redis = memoryRedis();
    const { installed, harnessSandbox } = recordingSandbox();

    return Effect.gen(function* () {
      const scope = yield* Scope.make();

      yield* brokerAppBuilderAccess({
        harnessSandbox,
        user: USER,
        conversationId: "conversation-1",
        placeholder: PLACEHOLDER,
      }).pipe(Scope.extend(scope));

      const token = tokenOf(installed[0]);
      const granted = yield* readAppBuilderToken(token);

      yield* Scope.close(scope, Exit.void);

      expect(installed).toHaveLength(1);
      expect(Redacted.value(token)).toMatch(/^reibld_/u);
      expect(granted).toEqual(
        Option.some({
          memberId: BRUNO_MEMBER_ID,
          userId: BRUNO_USER_ID,
          workspaceId: REINTERSECT_ORG_ID,
          conversationId: "conversation-1",
        }),
      );
      expect(yield* readAppBuilderToken(token)).toEqual(Option.none());
    }).pipe(Effect.provide(redis.layer));
  });

  it.effect("keeps the turn going when the sandbox refuses the rule and still revokes", () => {
    const redis = memoryRedis();
    const { installed, harnessSandbox } = recordingSandbox(true);

    return Effect.gen(function* () {
      const scope = yield* Scope.make();

      const exit = yield* brokerAppBuilderAccess({
        harnessSandbox,
        user: USER,
        conversationId: "conversation-1",
        placeholder: PLACEHOLDER,
      }).pipe(Scope.extend(scope), Effect.exit);

      const issuedBeforeClose = redis.store.size;

      yield* Scope.close(scope, Exit.void);

      expect(Exit.isSuccess(exit)).toBe(true);
      expect(installed).toEqual([]);
      expect(issuedBeforeClose).toBe(1);
      expect(redis.store.size).toBe(0);
    }).pipe(Effect.provide(redis.layer));
  });
});

const ownAgentSandbox = () => {
  const installed: Array<HarnessV1RequestTransformation> = [];
  const withdrawn: Array<HarnessV1RequestTransformation> = [];
  const opened: Array<unknown> = [];
  const harnessSandbox = {
    session: {
      addRequestTransformations: (rules: ReadonlyArray<HarnessV1RequestTransformation>) =>
        Promise.resolve(void installed.push(...rules)),
    },
    withdrawRequestTransformations: (
      predicate: Predicate.Predicate<HarnessV1RequestTransformation>,
    ) => Effect.sync(() => void withdrawn.push(...Array.filter(installed, predicate))),
  } as unknown as HarnessSandboxSession;
  const wrapper = {
    harnessSession: (options: unknown) =>
      Effect.sync(() => {
        opened.push(options);

        return harnessSandbox;
      }),
  } as unknown as VercelSandboxInstance;

  return { installed, withdrawn, opened, wrapper };
};

describe("own agent app builder access", () => {
  it("gives sandbox commands the backend origin and a per-conversation placeholder", () => {
    const placeholder = appBuilderPlaceholder("conversation-1");

    expect(placeholder).toMatch(/^aisdkhc_/u);
    expect(appBuilderPlaceholder("conversation-2")).not.toBe(placeholder);
    expect(appBuilderPlaceholder("conversation-1")).toBe(placeholder);
  });

  it.effect("brokers one token per turn through the shared rules session and cleans up", () => {
    const redis = memoryRedis();
    const sandbox = ownAgentSandbox();

    return Effect.gen(function* () {
      const scope = yield* Scope.make();
      const access = yield* makeAppBuilderSandboxAccess({
        user: USER,
        conversationId: "conversation-1",
      }).pipe(Scope.extend(scope));

      yield* access.install(sandbox.wrapper);
      yield* access.install(sandbox.wrapper);

      const token = tokenOf(sandbox.installed[0]);
      const granted = yield* readAppBuilderToken(token);
      const rules = yield* Ref.get(access.rules);

      yield* Scope.close(scope, Exit.void);

      expect(access.environment).toEqual({
        REINTERSECT_BASE_URL: backendUrl.replace(/\/+$/u, ""),
        REINTERSECT_API_KEY: appBuilderPlaceholder("conversation-1"),
      });
      expect(sandbox.opened).toHaveLength(1);
      expect(sandbox.installed).toEqual([
        appBuilderCredentialRule(appBuilderPlaceholder("conversation-1"), Redacted.value(token)),
      ]);
      expect(granted).toEqual(
        Option.some({
          memberId: BRUNO_MEMBER_ID,
          userId: BRUNO_USER_ID,
          workspaceId: REINTERSECT_ORG_ID,
          conversationId: "conversation-1",
        }),
      );
      expect(Option.isSome(rules)).toBe(true);
      expect(sandbox.withdrawn).toEqual(sandbox.installed);
      expect(yield* readAppBuilderToken(token)).toEqual(Option.none());
    }).pipe(Effect.provide(redis.layer));
  });
});
