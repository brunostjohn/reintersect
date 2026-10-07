/** biome-ignore-all lint/suspicious/noBitwiseOperators: snowflakes pack a timestamp and an increment into one integer */

import type { DiscordEmulatorState } from "#testFixtures/discordEmulator/types";
import { Array, Option, Order } from "effect";
import { fromString } from "effect/BigInt";

const DISCORD_EPOCH_MS = 1_420_070_400_000;

const TIMESTAMP_SHIFT = 22n;

const INCREMENT_MASK = 0x3f_ff_ff;

const numeric = (id: string) => Option.getOrElse(fromString(id), () => 0n);

export const discordEmulatorSnowflake = (atMs: number, increment = 0) =>
  (
    (BigInt(Math.max(atMs - DISCORD_EPOCH_MS, 0)) << TIMESTAMP_SHIFT) |
    BigInt(increment & INCREMENT_MASK)
  ).toString();

export const snowflakeTimestamp = (id: string) =>
  new Date(Number(numeric(id) >> TIMESTAMP_SHIFT) + DISCORD_EPOCH_MS).toISOString();

export const snowflakeOrder = Order.mapInput(Order.bigint, numeric);

export const bySnowflake = Order.mapInput(snowflakeOrder, ({ id }: { readonly id: string }) => id);

export const sortedBySnowflake = <A extends { readonly id: string }>(items: ReadonlyArray<A>) =>
  Array.sort(items, bySnowflake);

export const isAfter = (id: string, cursor: string) => numeric(id) > numeric(cursor);

export const mintId = (state: DiscordEmulatorState) => {
  const sequence = state.sequence + 1;

  return [discordEmulatorSnowflake(state.nowMs, sequence), { ...state, sequence }] as const;
};

export const isoNow = ({ nowMs }: DiscordEmulatorState) => new Date(nowMs).toISOString();

export const givenOrMintedId = (state: DiscordEmulatorState, given: string | undefined) =>
  Option.match(Option.fromNullable(given), {
    onNone: () => mintId(state),
    onSome: (id) => [id, state] as const,
  });
