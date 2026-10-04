import { randomBytes } from "node:crypto";
import { PrismaService } from "@reintersect/database";
import { ChatImportStateError } from "@reintersect/effect/errors";
import { appUrl } from "@reintersect/effect/utils";
import { Array, Clock, Effect, Option } from "effect";
import { DbError } from "#errors/index";
import { loadDiscordImportForAdmin } from "./access";

const JOIN_TOKEN_BYTES = 24;

const JOINABLE_STATUSES = ["active", "completed"] as const;

const dbFailure = (message: string) => () => new DbError({ message });

export const discordJoinUrl = (token: string) =>
  new URL(`/auth/join/${encodeURIComponent(token)}`, appUrl).toString();

export const ensureDiscordJoinToken = Effect.fn("chatImport.discord.ensureJoinToken")(function* (
  importId: string,
) {
  const db = yield* PrismaService;

  const minted = yield* Effect.sync(() => randomBytes(JOIN_TOKEN_BYTES).toString("base64url"));

  yield* db.chatImport.updateMany({
    where: { id: importId, joinToken: null },
    data: { joinToken: minted },
  });

  const row = yield* db.chatImport.findUnique({
    where: { id: importId },
    select: { joinToken: true },
  });

  return Option.getOrElse(Option.fromNullable(row?.joinToken), () => minted);
});

export interface UpdateDiscordJoinLinkOptions {
  readonly importId: string;
  readonly enabled: boolean;
}

export const updateDiscordJoinLink = Effect.fn("chatImport.discord.updateJoinLink")(function* ({
  importId,
  enabled,
}: UpdateDiscordJoinLinkOptions) {
  const db = yield* PrismaService;

  const { chatImport } = yield* loadDiscordImportForAdmin(importId);

  if (!Array.some(JOINABLE_STATUSES, (status) => status === chatImport.status)) {
    return yield* new ChatImportStateError({ expected: "active" });
  }

  const now = new Date(yield* Clock.currentTimeMillis);

  yield* db.chatImport
    .update({
      where: { id: importId },
      data: { joinLinkDisabledAt: enabled ? null : (chatImport.joinLinkDisabledAt ?? now) },
    })
    .pipe(Effect.mapError(dbFailure("Failed to update the join link")));

  const token = yield* ensureDiscordJoinToken(importId).pipe(
    Effect.mapError(dbFailure("Failed to create the join link")),
  );

  return { importId, enabled, joinUrl: discordJoinUrl(token) };
});
