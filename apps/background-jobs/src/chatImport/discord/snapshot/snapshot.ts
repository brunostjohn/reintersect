import type { ChatImportFailureCode, ChatImportRow } from "#chatImport/types";
import { PrismaService } from "@reintersect/database";
import { Discord, discordGuildIconUrl } from "@reintersect/effect/services";
import { Clock, Duration, Effect, Option, Record } from "effect";
import { writeActivityEvidence } from "#chatImport/activityEvidence";
import { refreshSnapshotCounts, upsertSnapshotChannels } from "#chatImport/channels";
import { recordDiscordIntegrations } from "#chatImport/discord/extras/integrations";
import { assembleSnapshot } from "#chatImport/discord/snapshot/assemble";
import {
  discordRequestFailureCode,
  isRetryableDiscordError,
} from "#chatImport/discord/snapshot/failure";
import { matchDiscordMembers } from "#chatImport/discord/snapshot/members";
import { readGuild } from "#chatImport/discord/snapshot/read";
import { upsertSnapshotPeople } from "#chatImport/people";
import { failImport, loadActiveImport, transitionTrack } from "#chatImport/runState";
import { ChatImportScheduling } from "#chatImport/scheduling";

interface DiscordSnapshotTarget {
  readonly imported: ChatImportRow;
  readonly guildId: string;
}

const discordTarget = (imported: ChatImportRow) =>
  Option.fromNullable(imported.sourceWorkspaceId).pipe(
    Option.filter(() => imported.provider === "discord"),
    Option.map((guildId) => ({ imported, guildId }) satisfies DiscordSnapshotTarget),
  );

const snapshotGuild = Effect.fn("chatImport.discord.snapshotGuild")(function* ({
  imported,
  guildId,
}: DiscordSnapshotTarget) {
  const db = yield* PrismaService;
  const discord = yield* Discord;

  const { id: importId, organizationId, windowDays } = imported;
  const now = yield* Clock.currentTimeMillis;
  const read = yield* readGuild({
    guildId,
    windowStartMs: now - Duration.toMillis(Duration.days(windowDays)),
  });
  const { channels, evidence, people, emojiManifest } = assembleSnapshot({
    read,
    cdnBaseUrl: discord.cdnBaseUrl,
  });

  yield* db.chatImport.update({
    where: { id: importId },
    data: {
      sourceWorkspaceName: read.guild.name,
      sourceWorkspaceIconUrl: Option.getOrNull(
        discordGuildIconUrl({ cdnBaseUrl: discord.cdnBaseUrl, guildId, icon: read.guild.icon }),
      ),
      customEmojiCount: Record.size(emojiManifest),
      private: { upsert: { create: { emojiManifest }, update: { emojiManifest } } },
    },
  });
  yield* upsertSnapshotChannels({ importId, channels });
  yield* writeActivityEvidence({ importId, evidence });
  yield* recordDiscordIntegrations(importId);
  yield* upsertSnapshotPeople({ importId, organizationId, people });
  yield* matchDiscordMembers(imported);

  return yield* refreshSnapshotCounts(importId);
});

interface FailSnapshotOptions {
  readonly importId: string;
  readonly code: ChatImportFailureCode;
}

const failSnapshot = ({ importId, code }: FailSnapshotOptions) =>
  failImport({ importId, stage: "snapshot", code, track: "snapshot" }).pipe(
    Effect.as(Option.none()),
  );

export const runDiscordSnapshot = Effect.fn("chatImport.discord.runSnapshot")(function* (
  importId: string,
) {
  const db = yield* PrismaService;
  const scheduling = yield* ChatImportScheduling;

  const target = Option.flatMap(yield* loadActiveImport(importId), discordTarget);

  if (Option.isNone(target)) return;

  const started = yield* transitionTrack({
    importId,
    track: "snapshot",
    from: ["idle", "queued", "running"],
    to: "running",
  });

  if (!started) return;

  const counts = yield* snapshotGuild(target.value).pipe(
    Effect.map(Option.some),
    Effect.catchTags({
      DiscordNotConfiguredError: () => failSnapshot({ importId, code: "internal" }),
      DiscordRequestError: (error) =>
        isRetryableDiscordError(error)
          ? Effect.fail(error)
          : failSnapshot({ importId, code: discordRequestFailureCode(error) }),
    }),
  );

  if (Option.isNone(counts)) return;

  yield* Effect.annotateCurrentSpan({
    "chat_import.channel_count": counts.value.channelCount,
    "chat_import.person_count": counts.value.personCount,
  });

  const completed = yield* transitionTrack({
    importId,
    track: "snapshot",
    from: ["running"],
    to: "completed",
  });

  if (!completed) return;

  const completedAt = yield* Clock.currentTimeMillis;

  yield* db.chatImport.updateMany({
    where: { id: importId, wizardStep: "connect" },
    data: { wizardStep: "circles" },
  });
  yield* transitionTrack({ importId, track: "proposal", from: ["idle"], to: "queued" });
  yield* scheduling.proposal({ importId, request: 0 });
  yield* scheduling.memberSuggestions({ importId, run: `snapshot-${completedAt}` });
});
