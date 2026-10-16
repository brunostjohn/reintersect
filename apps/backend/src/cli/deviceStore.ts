import type { CliDeviceDecision, CliDevicePoll, CliDeviceRecord } from "./schemas";
import { RedisClientService } from "@reintersect/effect/services";
import { hashSecret } from "@reintersect/effect/utils/hashSecret";
import { Clock, Duration, Effect, Option, Schema } from "effect";
import { generateCliDeviceCode, generateCliUserCode } from "./codes";
import {
  CLI_DEVICE_TTL,
  cliDeviceDecisionKey,
  cliDeviceKey,
  cliDevicePollKey,
  cliUserCodeKey,
} from "./constants";
import { CliUserCodeCollisionError } from "./errors";
import { CliDeviceDecisionJson, CliDevicePollJson, CliDeviceRecordJson } from "./schemas";

interface CliDeviceEntryOptions {
  readonly deviceHash: string;
  readonly record: CliDeviceRecord;
}

interface WriteCliDeviceDecisionOptions extends CliDeviceEntryOptions {
  readonly decision: CliDeviceDecision;
}

interface WriteCliDevicePollOptions extends CliDeviceEntryOptions {
  readonly poll: CliDevicePoll;
}

const ttlUntil = (expiresAt: number, nowMs: number) =>
  Duration.seconds(Math.max(1, Math.ceil((expiresAt - nowMs) / 1000)));

const readJson = <A, I>(schema: Schema.Schema<A, I, never>, key: string) =>
  Effect.gen(function* () {
    const redis = yield* RedisClientService;

    const stored = yield* redis.get(key);

    return Option.flatMap(Option.fromNullable(stored), Schema.decodeUnknownOption(schema));
  });

export const createCliDevice = Effect.fn("cli.device.create")(function* (host: string) {
  const redis = yield* RedisClientService;

  const deviceCode = yield* generateCliDeviceCode;
  const userCode = yield* generateCliUserCode;
  const nowMs = yield* Clock.currentTimeMillis;
  const deviceHash = hashSecret(deviceCode);
  const record = {
    userCodeHash: hashSecret(userCode),
    host,
    createdAt: nowMs,
    expiresAt: nowMs + Duration.toMillis(CLI_DEVICE_TTL),
  };
  const claimed = yield* redis.setIfAbsent(
    cliUserCodeKey(record.userCodeHash),
    deviceHash,
    CLI_DEVICE_TTL,
  );

  if (!claimed) return yield* new CliUserCodeCollisionError();

  const encoded = yield* Schema.encode(CliDeviceRecordJson)(record).pipe(Effect.orDie);

  yield* redis.set(cliDeviceKey(deviceHash), encoded, { expire: CLI_DEVICE_TTL });

  return { deviceCode, userCode, expiresAt: record.expiresAt };
});

export const readCliDevice = Effect.fn("cli.device.read")(function* (deviceHash: string) {
  const nowMs = yield* Clock.currentTimeMillis;
  const record = yield* readJson(CliDeviceRecordJson, cliDeviceKey(deviceHash));

  return Option.filter(record, ({ expiresAt }) => expiresAt > nowMs);
});

export const findCliDeviceByUserCode = Effect.fn("cli.device.findByUserCode")(function* (
  userCode: string,
) {
  const redis = yield* RedisClientService;

  const deviceHash = yield* redis.get(cliUserCodeKey(hashSecret(userCode)));

  if (deviceHash === null) return Option.none<CliDeviceEntryOptions>();

  const record = yield* readCliDevice(deviceHash);

  return Option.map(record, (found) => ({ deviceHash, record: found }));
});

export const readCliDeviceDecision = Effect.fn("cli.device.readDecision")((deviceHash: string) =>
  readJson(CliDeviceDecisionJson, cliDeviceDecisionKey(deviceHash)),
);

export const readCliDevicePoll = Effect.fn("cli.device.readPoll")((deviceHash: string) =>
  readJson(CliDevicePollJson, cliDevicePollKey(deviceHash)),
);

export const writeCliDevicePoll = Effect.fn("cli.device.writePoll")(function* ({
  deviceHash,
  record,
  poll,
}: WriteCliDevicePollOptions) {
  const redis = yield* RedisClientService;

  const encoded = yield* Schema.encode(CliDevicePollJson)(poll).pipe(Effect.orDie);

  yield* redis.set(cliDevicePollKey(deviceHash), encoded, {
    expire: ttlUntil(record.expiresAt, poll.lastPolledAt),
  });
});

export const claimCliDeviceDecision = Effect.fn("cli.device.claimDecision")(function* ({
  deviceHash,
  record,
  decision,
}: WriteCliDeviceDecisionOptions) {
  const redis = yield* RedisClientService;

  const nowMs = yield* Clock.currentTimeMillis;
  const encoded = yield* Schema.encode(CliDeviceDecisionJson)(decision).pipe(Effect.orDie);

  return yield* redis.setIfAbsent(
    cliDeviceDecisionKey(deviceHash),
    encoded,
    ttlUntil(record.expiresAt, nowMs),
  );
});

export const writeCliDeviceDecision = Effect.fn("cli.device.writeDecision")(function* ({
  deviceHash,
  record,
  decision,
}: WriteCliDeviceDecisionOptions) {
  const redis = yield* RedisClientService;

  const nowMs = yield* Clock.currentTimeMillis;
  const encoded = yield* Schema.encode(CliDeviceDecisionJson)(decision).pipe(Effect.orDie);

  yield* redis.set(cliDeviceDecisionKey(deviceHash), encoded, {
    expire: ttlUntil(record.expiresAt, nowMs),
  });
});

export const releaseCliDeviceDecision = Effect.fn("cli.device.releaseDecision")(function* (
  deviceHash: string,
) {
  const redis = yield* RedisClientService;

  yield* redis.delete(cliDeviceDecisionKey(deviceHash));
});

export const consumeCliDevice = Effect.fn("cli.device.consume")(function* ({
  deviceHash,
  record,
}: CliDeviceEntryOptions) {
  const redis = yield* RedisClientService;

  const claimed = yield* redis.delete(cliDeviceDecisionKey(deviceHash));

  yield* Effect.forEach(
    [cliDeviceKey(deviceHash), cliDevicePollKey(deviceHash), cliUserCodeKey(record.userCodeHash)],
    (key) => redis.delete(key),
    { discard: true },
  );

  return claimed > 0;
});
