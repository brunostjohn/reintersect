import { Headers } from "@effect/platform";
import { NodeContext } from "@effect/platform-node";
import { describe, expect, it } from "@effect/vitest";
import { REINTERSECT_CLI_USER_CODE_PATTERN } from "@reintersect/api/apps";
import { BRUNO_MEMBER_ID, REINTERSECT_ORG_ID } from "@reintersect/database";
import { AppWebhookSigner } from "@reintersect/effect/services";
import { PosthogTest } from "@reintersect/effect/test";
import { Effect, Exit, Layer, TestClock } from "effect";
import { vi } from "vitest";
import {
  actingAs,
  OWNER,
  RegistryRpcServicesTestLayer,
  RegistryTestLayer,
} from "#apps/registry/testFixtures";
import { cliApiKeyName } from "./approval";
import { pollCliDevice } from "./devicePoll";
import { createCliDevice } from "./deviceStore";
import {
  CliApiKeyUnavailableError,
  CliDeviceDecidedError,
  CliDeviceNotFoundError,
  CliDeviceRateLimitedError,
} from "./errors";
import { CliDeviceRPCLive } from "./handlers";
import { CliDeviceRPC } from "./rpc";
import {
  cliBetterAuth,
  jsonRequest,
  MEMBER_KEY,
  MINTED_KEY,
  makeCliHttpClient,
  memoryRedis,
  RateLimiterTestLayer,
} from "./testFixtures";

vi.mock("#services/index", async () => {
  const { Context: MockContext } = await import("effect");

  return {
    BetterAuth: MockContext.GenericTag("@reintersect/backend/services/betterAuth/BetterAuth"),
  };
});

interface StartedDevice {
  readonly deviceCode: string;
  readonly userCode: string;
}

const getRequest = CliDeviceRPC.accessHandler("GetCliDeviceRequest").pipe(
  Effect.provide(CliDeviceRPCLive),
);
const approve = CliDeviceRPC.accessHandler("ApproveCliDevice").pipe(
  Effect.provide(CliDeviceRPCLive),
);
const deny = CliDeviceRPC.accessHandler("DenyCliDevice").pipe(Effect.provide(CliDeviceRPCLive));

interface DeviceTestLayerOptions {
  readonly created?: Array<unknown>;
  readonly failCreate?: boolean;
  readonly store?: Map<string, string>;
}

const deviceTestLayer = ({
  created = [],
  failCreate = false,
  store = new Map(),
}: DeviceTestLayerOptions = {}) =>
  Layer.mergeAll(
    RegistryTestLayer,
    RegistryRpcServicesTestLayer,
    AppWebhookSigner.Default,
    memoryRedis(store),
    cliBetterAuth({ created, failCreate }),
    RateLimiterTestLayer,
    NodeContext.layer,
    actingAs(OWNER),
  );

const startDevice = Effect.gen(function* () {
  const send = yield* makeCliHttpClient;

  const started = yield* send("/v0/cli/device", jsonRequest("POST", { host: "brunos-laptop" }));

  return { send, started, device: started.body as unknown as StartedDevice };
});

describe("CLI device login", () => {
  it.scoped("paces polling and hands the approved key to the CLI exactly once", () => {
    const created: Array<unknown> = [];
    const store = new Map<string, string>();

    return Effect.gen(function* () {
      const posthog = yield* PosthogTest;

      const { send, started, device } = yield* startDevice;
      const poll = () =>
        send("/v0/cli/device/token", jsonRequest("POST", { deviceCode: device.deviceCode }));
      const pending = yield* poll();
      const tooSoon = yield* poll();
      const request = yield* (yield* getRequest)(
        { userCode: device.userCode.toLowerCase().replace("-", " ") },
        Headers.empty,
      );

      yield* (yield* approve)({ userCode: device.userCode }, Headers.empty);

      const storedValues = [...store.values()];
      const issued = yield* poll();
      const replayed = yield* poll();
      const logins = (yield* posthog.getCapturedEvents).filter(
        ({ event }) => event === "cli_login_completed",
      );

      expect(started.status).toBe(200);
      expect(device.userCode).toMatch(REINTERSECT_CLI_USER_CODE_PATTERN);
      expect(started.body).toMatchObject({
        verificationUriComplete: expect.stringContaining(`/cli?code=${device.userCode}`),
        interval: 5,
        expiresIn: 600,
      });
      expect(pending.body).toMatchObject({ _tag: "ReintersectCliAuthorizationPendingError" });
      expect(tooSoon.body).toMatchObject({ _tag: "ReintersectCliSlowDownError", interval: 10 });
      expect(request).toMatchObject({
        userCode: device.userCode,
        host: "brunos-laptop",
        workspaceName: "Reintersect",
      });
      expect(request.requestedAt).toBeInstanceOf(Date);
      expect(request.expiresAt.getTime() - request.requestedAt.getTime()).toBe(600_000);
      expect(storedValues.some((value) => value.includes(MINTED_KEY))).toBe(false);
      expect(created).toStrictEqual([
        {
          name: "Reintersect CLI (brunos-laptop)",
          expiresIn: 2_592_000,
          metadata: { access: "readWrite" },
          prefix: "rei_",
        },
      ]);
      expect(issued.status).toBe(200);
      expect(started.headers.get("cache-control")).toBe("no-store");
      expect(pending.headers.get("cache-control")).toBe("no-store");
      expect(issued.headers.get("cache-control")).toBe("no-store");
      expect(issued.headers.get("pragma")).toBe("no-cache");
      expect(issued.body).toMatchObject({
        apiKey: MINTED_KEY,
        expiresAt: null,
        member: { id: BRUNO_MEMBER_ID },
        workspace: { id: REINTERSECT_ORG_ID },
      });
      expect(replayed.body).toMatchObject({ _tag: "ReintersectCliDeviceCodeExpiredError" });
      expect(logins).toHaveLength(1);
      expect(logins[0]?.properties).toMatchObject({ api_key_id: "apikey_cli" });
    }).pipe(Effect.provide(deviceTestLayer({ created, store })));
  });

  it.scoped("reports denial to the CLI and refuses a second decision", () =>
    Effect.gen(function* () {
      const { send, device } = yield* startDevice;

      yield* (yield* deny)({ userCode: device.userCode }, Headers.empty);

      const approval = yield* Effect.exit(
        (yield* approve)({ userCode: device.userCode }, Headers.empty),
      );
      const denied = yield* send(
        "/v0/cli/device/token",
        jsonRequest("POST", { deviceCode: device.deviceCode }),
      );
      const lookup = yield* Effect.exit(
        (yield* getRequest)({ userCode: device.userCode }, Headers.empty),
      );

      expect(approval).toStrictEqual(Exit.fail(new CliDeviceDecidedError({ decision: "denied" })));
      expect(denied.body).toMatchObject({ _tag: "ReintersectCliAccessDeniedError" });
      expect(lookup).toStrictEqual(Exit.fail(new CliDeviceNotFoundError()));
    }).pipe(Effect.provide(deviceTestLayer())),
  );

  it.scoped("releases the approval when the key cannot be created", () =>
    Effect.gen(function* () {
      const { device } = yield* startDevice;

      const approval = yield* Effect.exit(
        (yield* approve)({ userCode: device.userCode }, Headers.empty),
      );
      const lookup = yield* (yield* getRequest)({ userCode: device.userCode }, Headers.empty);

      expect(approval).toStrictEqual(Exit.fail(new CliApiKeyUnavailableError()));
      expect(lookup).toMatchObject({ userCode: device.userCode });
    }).pipe(Effect.provide(deviceTestLayer({ failCreate: true }))),
  );

  it.scoped("rejects unknown codes, bad hosts and too many starts", () =>
    Effect.gen(function* () {
      const send = yield* makeCliHttpClient;

      const unknown = yield* Effect.exit(
        (yield* getRequest)({ userCode: "BCDF-GHJK" }, Headers.empty),
      );
      const malformed = yield* Effect.exit((yield* getRequest)({ userCode: "a" }, Headers.empty));
      const badHost = yield* send("/v0/cli/device", jsonRequest("POST", { host: "-bad host" }));
      const starts = yield* Effect.forEach(Array.from({ length: 21 }), () =>
        send("/v0/cli/device", jsonRequest("POST", { host: "laptop" })),
      );

      expect(unknown).toStrictEqual(Exit.fail(new CliDeviceNotFoundError()));
      expect(malformed).toStrictEqual(Exit.fail(new CliDeviceNotFoundError()));
      expect(badHost.status).toBe(400);
      expect(starts.at(19)?.status).toBe(200);
      expect(starts.at(20)?.body).toMatchObject({ _tag: "ReintersectApiRateLimitExceededError" });
    }).pipe(Effect.provide(deviceTestLayer())),
  );

  it.scoped("limits how many codes one member can look up or answer", () =>
    Effect.gen(function* () {
      const lookup = yield* getRequest;

      const lookups = yield* Effect.forEach(Array.from({ length: 31 }), () =>
        Effect.exit(lookup({ userCode: "BCDF-GHJK" }, Headers.empty)),
      );

      expect(lookups.at(29)).toStrictEqual(Exit.fail(new CliDeviceNotFoundError()));
      expect(lookups.at(30)).toStrictEqual(Exit.fail(new CliDeviceRateLimitedError()));
    }).pipe(Effect.provide(deviceTestLayer())),
  );

  it.effect("expires device codes after ten minutes", () =>
    Effect.gen(function* () {
      const device = yield* createCliDevice("laptop");

      yield* TestClock.adjust("10 minutes");

      const expired = yield* Effect.flip(pollCliDevice(device.deviceCode));

      expect(expired._tag).toBe("ReintersectCliDeviceCodeExpiredError");
    }).pipe(Effect.provide(deviceTestLayer())),
  );

  it.scoped("describes the signed-in member", () =>
    Effect.gen(function* () {
      const send = yield* makeCliHttpClient;

      const session = yield* send("/v0/cli/session", {
        headers: { authorization: `Bearer ${MEMBER_KEY}` },
      });
      const anonymous = yield* send("/v0/cli/session");

      expect(session.status).toBe(200);
      expect(session.body).toMatchObject({
        kind: "member",
        member: { id: BRUNO_MEMBER_ID },
        workspace: { id: REINTERSECT_ORG_ID },
      });
      expect(anonymous.status).toBe(401);
    }).pipe(Effect.provide(deviceTestLayer())),
  );

  it("names keys after the host within the API key name limit", () => {
    expect(cliApiKeyName("laptop")).toBe("Reintersect CLI (laptop)");
    expect(cliApiKeyName("brunos-macbook-pro.local")).toBe("Reintersect CLI (brunos-macboo…)");
    expect(cliApiKeyName("brunos-macbook-pro.local")).toHaveLength(32);
  });
});
