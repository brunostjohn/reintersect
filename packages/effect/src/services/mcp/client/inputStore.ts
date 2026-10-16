import { Effect, Option, Schema } from "effect";
import { RedisClientService } from "#services/redis";
import { MCP_INPUT_RECORD_RETENTION } from "./constants";
import { McpInputStorageError } from "./errors";
import { McpInputRequestRecord, McpInputResolution } from "./inputAnswers";

const RecordJson = Schema.parseJson(McpInputRequestRecord);

const ResolutionJson = Schema.parseJson(McpInputResolution);

const requestKey = (requestId: string) => `reintersect::mcp-input::request::{${requestId}}`;

const resolutionKey = (requestId: string) => `reintersect::mcp-input::resolution::{${requestId}}`;

const redisUnavailable = () => new McpInputStorageError({ store: "Redis" });

export const putMcpInputRequest = Effect.fn("mcpInput.putRequest")(function* (
  record: McpInputRequestRecord,
) {
  const redis = yield* RedisClientService;

  const encoded = yield* Schema.encode(RecordJson)(record).pipe(Effect.orDie);

  yield* redis
    .set(requestKey(record.requestId), encoded, { expire: MCP_INPUT_RECORD_RETENTION })
    .pipe(Effect.mapError(redisUnavailable));
});

export const readMcpInputRequest = Effect.fn("mcpInput.readRequest")(function* (requestId: string) {
  const redis = yield* RedisClientService;

  const raw = yield* redis.get(requestKey(requestId)).pipe(Effect.mapError(redisUnavailable));

  if (raw === null) return Option.none<McpInputRequestRecord>();

  return yield* Schema.decodeUnknown(RecordJson)(raw).pipe(Effect.option);
});

export const resolveMcpInputRequest = Effect.fn("mcpInput.resolve")(function* (
  requestId: string,
  resolution: McpInputResolution,
) {
  const redis = yield* RedisClientService;

  const encoded = yield* Schema.encode(ResolutionJson)(resolution).pipe(Effect.orDie);

  return yield* redis
    .setIfAbsent(resolutionKey(requestId), encoded, MCP_INPUT_RECORD_RETENTION)
    .pipe(Effect.mapError(redisUnavailable));
});

export const readMcpInputResolution = Effect.fn("mcpInput.readResolution")(function* (
  requestId: string,
) {
  const redis = yield* RedisClientService;

  const raw = yield* redis.get(resolutionKey(requestId)).pipe(Effect.mapError(redisUnavailable));

  if (raw === null) return Option.none<McpInputResolution>();

  return yield* Schema.decodeUnknown(ResolutionJson)(raw).pipe(Effect.option);
});
