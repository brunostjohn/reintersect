import { Order } from "effect";

export const DISCORD_EPOCH_MS = 1_420_070_400_000;

const EPOCH = BigInt(DISCORD_EPOCH_MS);

const TIMESTAMP_UNIT = 2n ** 22n;

export const snowflakeToMs = (id: string) => Number(BigInt(id) / TIMESTAMP_UNIT + EPOCH);

export const msToSnowflake = (ms: number) => {
  const sinceEpoch = BigInt(Math.trunc(ms)) - EPOCH;

  return sinceEpoch > 0n ? (sinceEpoch * TIMESTAMP_UNIT).toString() : "0";
};

export const SNOWFLAKE_ORDER = Order.mapInput(Order.bigint, (id: string) => BigInt(id));
