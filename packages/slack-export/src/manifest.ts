import type { SnapshotChannel, SnapshotPerson } from "@reintersect/chat-import";
import type { ZipArchive } from "@reintersect/chat-import/zip";
import type { DayFile, ExportManifest, ManifestChannel } from "./types.ts";
import { Array, Chunk, Effect, HashMap, Option, Order } from "effect";
import { readDirectMessages } from "./directMessages.ts";
import { ExportManifestMissingError } from "./errors.ts";
import { classifyExportEntries } from "./layout.ts";
import { readManifestArray } from "./manifestEntries.ts";
import {
  type SlackExportChannel,
  SlackExportChannelSchema,
  type SlackExportUser,
  SlackExportUserSchema,
} from "./schema.ts";
import { looksShared, scanSharedTeams } from "./sharedChannels.ts";
import { readWorkspaceFiles } from "./workspaceFiles.ts";

const hasEntries = (values: ReadonlyArray<string> | null | undefined) =>
  Array.isNonEmptyReadonlyArray(values ?? []);

export const postingRestrictedOf = (channel: SlackExportChannel) => {
  if (channel.is_read_only === true) return Option.some(true);

  return Option.map(
    Option.fromNullable(channel.properties?.posting_restricted_to),
    ({ type, user }) => hasEntries(type) || hasEntries(user),
  );
};

const toSnapshotChannel = (channel: SlackExportChannel, isPrivate: boolean): SnapshotChannel => ({
  sourceChannelId: channel.id,
  name: channel.name,
  topic: channel.topic?.value ?? "",
  purpose: channel.purpose?.value ?? "",
  memberCount: channel.members?.length ?? null,
  memberSourceIds: channel.members ?? [],
  isArchived: channel.is_archived ?? false,
  isPrivate,
  isGeneral: channel.is_general ?? false,
  createdAt: channel.created ? new Date(channel.created * 1000) : null,
  kind: "text",
  categoryName: null,
  sourceParentId: null,
  ...Option.match(postingRestrictedOf(channel), {
    onNone: () => ({}),
    onSome: (postingRestricted) => ({ postingRestricted }),
  }),
});

const toSnapshotPerson = (user: SlackExportUser): SnapshotPerson => {
  const { profile } = user;

  return {
    sourceUserId: user.id,
    teamId: user.team_id ?? profile?.team ?? null,
    displayName:
      profile?.display_name || profile?.real_name || user.real_name || user.name || user.id,
    realName: user.real_name || profile?.real_name || "",
    username: null,
    title: profile?.title ?? "",
    email: profile?.email ? profile.email.trim().toLowerCase() : null,
    avatarUrl: profile?.image_192 ?? profile?.image_72 ?? profile?.image_512 ?? null,
    isBot:
      Boolean(user.is_bot) ||
      Boolean(user.is_workflow_bot) ||
      Boolean(profile?.bot_id) ||
      user.id === "USLACKBOT",
    isDeleted: user.deleted ?? false,
    isGuest: Boolean(user.is_restricted) || Boolean(user.is_ultra_restricted),
    isAdmin: Boolean(user.is_admin) || Boolean(user.is_owner),
    tz: user.tz ?? null,
  };
};

const newestDateOf = (dayFiles: ReadonlyArray<DayFile>) =>
  Array.match(
    Array.map(dayFiles, (dayFile) => dayFile.date),
    {
      onEmpty: () => Option.none<string>(),
      onNonEmpty: (dates) => Option.some(Array.max(dates, Order.string)),
    },
  );

const groupDayFiles = (dayFiles: ReadonlyArray<DayFile>) => {
  const grouped = Array.reduce(
    dayFiles,
    HashMap.empty<string, Chunk.Chunk<DayFile>>(),
    (acc, dayFile) =>
      HashMap.modifyAt(acc, dayFile.folder, (existing) =>
        Option.some(Chunk.append(Option.getOrElse(existing, Chunk.empty<DayFile>), dayFile)),
      ),
  );

  return new Map(
    Array.map(HashMap.toEntries(grouped), ([folder, files]) => [
      folder,
      Array.sort(
        Chunk.toReadonlyArray(files),
        Order.mapInput(Order.string, (file: DayFile) => file.date),
      ),
    ]),
  );
};

const teamIdsByFrequency = (people: ReadonlyArray<SnapshotPerson>) => {
  const teamIds = Array.filterMap(people, (person) => Option.fromNullable(person.teamId));
  const counts = Array.reduce(teamIds, HashMap.empty<string, number>(), (acc, teamId) =>
    HashMap.modifyAt(acc, teamId, (count) => Option.some(Option.getOrElse(count, () => 0) + 1)),
  );

  return Array.sort(
    Array.dedupe(teamIds),
    Order.reverse(
      Order.mapInput(Order.number, (teamId: string) =>
        Option.getOrElse(HashMap.get(counts, teamId), () => 0),
      ),
    ),
  );
};

export const readExportManifest = Effect.fn("slackExport.readManifest")(function* (
  archive: ZipArchive,
) {
  const layout = classifyExportEntries(archive.entries);

  if (Option.isNone(layout.manifests.channels) && Option.isNone(layout.manifests.users)) {
    return yield* new ExportManifestMissingError({
      message: "The export has no channels.json or users.json",
    });
  }

  const [channels, groups, users, directMessages, workspaceFiles] = yield* Effect.all([
    readManifestArray({
      archive,
      entryName: layout.manifests.channels,
      schema: SlackExportChannelSchema,
    }),
    readManifestArray({
      archive,
      entryName: layout.manifests.groups,
      schema: SlackExportChannelSchema,
    }),
    readManifestArray({
      archive,
      entryName: layout.manifests.users,
      schema: SlackExportUserSchema,
    }),
    readDirectMessages({ archive, layout }),
    readWorkspaceFiles({ archive, layout }),
  ]);

  yield* Effect.annotateCurrentSpan({
    "slackExport.channels": channels.length + groups.length,
    "slackExport.people": users.length,
    "slackExport.dayFiles": layout.dayFiles.length,
    "slackExport.directMessages": directMessages.directMessages.length,
    "slackExport.dmDayFiles": layout.dmDayFiles.length,
  });

  const people = Array.map(users, toSnapshotPerson);
  const sourceWorkspaceIds = teamIdsByFrequency(people);
  const dayFilesByFolder = groupDayFiles(layout.dayFiles);
  const sharedTeamsByFolder = yield* scanSharedTeams({
    archive,
    dayFilesByFolder,
    exportTeamId: Array.head(sourceWorkspaceIds),
  });

  const toManifestChannel = (channel: SlackExportChannel, isPrivate: boolean): ManifestChannel => {
    const sharedWithTeamIds = sharedTeamsByFolder.get(channel.name) ?? [];

    return {
      ...toSnapshotChannel(channel, isPrivate),
      sharedWithTeamIds,
      looksShared: looksShared(channel.name, sharedWithTeamIds),
    };
  };

  return {
    channels: [
      ...Array.map(channels, (channel) => toManifestChannel(channel, false)),
      ...Array.map(groups, (channel) => toManifestChannel(channel, true)),
    ],
    people,
    sourceWorkspaceIds,
    newestDate: newestDateOf(layout.dayFiles),
    dayFilesByFolder,
    ...directMessages,
    ...workspaceFiles,
    dmDayFilesById: groupDayFiles(layout.dmDayFiles),
  } satisfies ExportManifest;
});
