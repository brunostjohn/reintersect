import type { Headers } from "@effect/platform";
import type { OrgAndMember } from "#middleware/org/definition";
import type { CliDeviceDecision } from "./schemas";
import { RateLimiter } from "@effect/experimental";
import { Duration, Effect, Option, Redacted } from "effect";
import { dbFailure, requireAppsAccess } from "#apps/registry/access";
import { BetterAuth } from "#services/index";
import { normalizeCliUserCode } from "./codes";
import {
  CLI_API_KEY_LIFETIME,
  CLI_API_KEY_NAME_MAX_LENGTH,
  CLI_API_KEY_NAME_PREFIX,
  CLI_DEVICE_DECIDE_LIMIT,
  CLI_DEVICE_DECIDE_WINDOW,
} from "./constants";
import {
  claimCliDeviceDecision,
  findCliDeviceByUserCode,
  readCliDeviceDecision,
  releaseCliDeviceDecision,
  writeCliDeviceDecision,
} from "./deviceStore";
import {
  CliApiKeyUnavailableError,
  CliDeviceDecidedError,
  CliDeviceNotFoundError,
  CliDeviceRateLimitedError,
  CliDeviceStorageError,
} from "./errors";
import { loadCliIdentity } from "./identity";
import { sealCliApiKey } from "./sealing";

interface CliUserCodeInput {
  readonly userCode: string;
}

interface MintCliCredentialOptions {
  readonly current: OrgAndMember;
  readonly deviceHash: string;
  readonly host: string;
  readonly headers: Headers.Headers;
}

const decidedAs = (decision: CliDeviceDecision) =>
  new CliDeviceDecidedError({ decision: decision._tag === "Denied" ? "denied" : "approved" });

export const cliApiKeyName = (host: string) => {
  const name = `${CLI_API_KEY_NAME_PREFIX} (${host})`;
  const hostBudget = CLI_API_KEY_NAME_MAX_LENGTH - CLI_API_KEY_NAME_PREFIX.length - 4;

  return name.length <= CLI_API_KEY_NAME_MAX_LENGTH
    ? name
    : `${CLI_API_KEY_NAME_PREFIX} (${host.slice(0, hostBudget)}…)`;
};

const requireCliDeviceMember = Effect.gen(function* () {
  const limiter = yield* RateLimiter.RateLimiter;

  const current = yield* requireAppsAccess;

  yield* limiter
    .consume({
      key: `cli:device-decide:${current.member.id}`,
      limit: CLI_DEVICE_DECIDE_LIMIT,
      window: CLI_DEVICE_DECIDE_WINDOW,
      tokens: 1,
      onExceeded: "fail",
      algorithm: "fixed-window",
    })
    .pipe(
      Effect.catchTag("RateLimiterError", ({ reason }) =>
        Effect.fail(
          reason === "Exceeded" ? new CliDeviceRateLimitedError() : new CliDeviceStorageError(),
        ),
      ),
    );

  return current;
});

const alreadyDecided = (deviceHash: string) =>
  readCliDeviceDecision(deviceHash).pipe(
    Effect.flatMap((decision) =>
      Effect.fail(
        Option.match(decision, {
          onNone: () => new CliDeviceNotFoundError(),
          onSome: decidedAs,
        }),
      ),
    ),
  );

const findPendingDevice = Effect.fn("cli.device.findPending")(function* (input: string) {
  const userCode = yield* Option.match(normalizeCliUserCode(input), {
    onNone: () => Effect.fail(new CliDeviceNotFoundError()),
    onSome: Effect.succeed,
  });
  const device = yield* findCliDeviceByUserCode(userCode).pipe(
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.fail(new CliDeviceNotFoundError()),
        onSome: Effect.succeed,
      }),
    ),
  );
  const decision = yield* readCliDeviceDecision(device.deviceHash);

  yield* Option.match(decision, {
    onNone: () => Effect.void,
    onSome: (decided) => Effect.fail(decidedAs(decided)),
  });

  return { ...device, userCode };
});

const mintCliCredential = Effect.fn("cli.device.mintCredential")(function* ({
  current,
  deviceHash,
  host,
  headers,
}: MintCliCredentialOptions) {
  const auth = yield* BetterAuth;

  const created = yield* auth.apiKey
    .create(
      {
        name: cliApiKeyName(host),
        expiresIn: Duration.toSeconds(CLI_API_KEY_LIFETIME),
        metadata: { access: "readWrite" },
        prefix: "rei_",
      },
      headers,
    )
    .pipe(Effect.catchTag("BetterAuthError", () => Effect.fail(new CliApiKeyUnavailableError())));
  const identity = yield* loadCliIdentity(current.member.id).pipe(
    Effect.mapError(dbFailure("Failed to load the CLI identity")),
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.fail(new CliApiKeyUnavailableError()),
        onSome: Effect.succeed,
      }),
    ),
  );

  const sealedApiKey = yield* sealCliApiKey({ deviceHash, apiKey: Redacted.make(created.key) });

  return {
    ...identity,
    sealedApiKey,
    apiKeyId: created.id,
    expiresAt: created.expiresAt ?? null,
    userId: current.user.id,
  };
});

export const getCliDeviceRequest = Effect.fn("cli.device.getRequest")(function* ({
  userCode,
}: CliUserCodeInput) {
  const current = yield* requireCliDeviceMember;
  const device = yield* findPendingDevice(userCode);

  return {
    userCode: device.userCode,
    host: device.record.host,
    requestedAt: new Date(device.record.createdAt),
    expiresAt: new Date(device.record.expiresAt),
    workspaceName: current.org.name,
  };
});

export const approveCliDevice = Effect.fn("cli.device.approve")(function* (
  { userCode }: CliUserCodeInput,
  headers: Headers.Headers,
) {
  const current = yield* requireCliDeviceMember;
  const device = yield* findPendingDevice(userCode);
  const claimed = yield* claimCliDeviceDecision({ ...device, decision: { _tag: "Approving" } });

  if (!claimed) return yield* alreadyDecided(device.deviceHash);

  const credential = yield* mintCliCredential({
    current,
    deviceHash: device.deviceHash,
    host: device.record.host,
    headers,
  }).pipe(Effect.onError(() => releaseCliDeviceDecision(device.deviceHash).pipe(Effect.ignore)));

  yield* writeCliDeviceDecision({ ...device, decision: { _tag: "Approved", credential } });

  return { host: device.record.host };
});

export const denyCliDevice = Effect.fn("cli.device.deny")(function* ({
  userCode,
}: CliUserCodeInput) {
  yield* requireCliDeviceMember;

  const device = yield* findPendingDevice(userCode);
  const claimed = yield* claimCliDeviceDecision({ ...device, decision: { _tag: "Denied" } });

  if (!claimed) return yield* alreadyDecided(device.deviceHash);
});
