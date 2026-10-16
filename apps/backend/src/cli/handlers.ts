import type { RedisError } from "@reintersect/effect/errors";
import { Effect } from "effect";
import { approveCliDevice, denyCliDevice, getCliDeviceRequest } from "./approval";
import { CliDeviceStorageError } from "./errors";
import { CliDeviceRPC } from "./rpc";

const storageUnavailable = (error: RedisError) =>
  Effect.logError("CLI device storage failed", { error }).pipe(
    Effect.zipRight(Effect.fail(new CliDeviceStorageError())),
  );

export const CliDeviceRPCLive = CliDeviceRPC.toLayer({
  GetCliDeviceRequest: (payload) =>
    getCliDeviceRequest(payload).pipe(Effect.catchTag("RedisError", storageUnavailable)),
  ApproveCliDevice: (payload, { headers }) =>
    approveCliDevice(payload, headers).pipe(Effect.catchTag("RedisError", storageUnavailable)),
  DenyCliDevice: (payload) =>
    denyCliDevice(payload).pipe(Effect.catchTag("RedisError", storageUnavailable)),
});
