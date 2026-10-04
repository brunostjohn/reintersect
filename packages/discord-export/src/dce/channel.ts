import type { ChatImportChannelKind, SnapshotChannel } from "@reintersect/chat-import";
import type { DceChannelInfo, DceExportFile } from "./types.ts";
import { HashMap, Option, pipe } from "effect";
import { snowflakeToMs } from "#snowflake";

const CHANNEL_KINDS = HashMap.fromIterable<string, ChatImportChannelKind>([
  ["GuildTextChat", "text"],
  ["GuildNews", "announcement"],
  ["GuildVoiceChat", "voice"],
  ["GuildStageVoice", "stage"],
  ["GuildForum", "forum"],
  ["16", "media"],
]);

interface ThreadKind {
  readonly parentKind: ChatImportChannelKind;
  readonly isPrivate: boolean;
}

const THREAD_KINDS = HashMap.fromIterable<string, ThreadKind>([
  ["GuildPublicThread", { parentKind: "forum", isPrivate: false }],
  ["GuildPrivateThread", { parentKind: "text", isPrivate: true }],
  ["GuildNewsThread", { parentKind: "announcement", isPrivate: false }],
]);

interface SnapshotOptions {
  readonly id: string;
  readonly name: string | null | undefined;
  readonly kind: ChatImportChannelKind;
}

const snapshot = ({ id, name, kind }: SnapshotOptions): SnapshotChannel => ({
  sourceChannelId: id,
  name: name || id,
  topic: "",
  purpose: "",
  memberCount: null,
  memberSourceIds: [],
  isArchived: false,
  isPrivate: false,
  isGeneral: false,
  createdAt: new Date(snowflakeToMs(id)),
  kind,
  categoryName: null,
  sourceParentId: null,
});

const channelInfo = ({ channel }: DceExportFile) =>
  Option.map(
    HashMap.get(CHANNEL_KINDS, channel.type),
    (kind): DceChannelInfo => ({
      snapshot: {
        ...snapshot({ id: channel.id, name: channel.name, kind }),
        topic: channel.topic ?? "",
        categoryName: channel.category ?? null,
        sourceParentId: channel.categoryId ?? null,
      },
      thread: null,
    }),
  );

const threadInfo = ({ channel }: DceExportFile) =>
  Option.flatMap(HashMap.get(THREAD_KINDS, channel.type), ({ parentKind, isPrivate }) =>
    Option.map(
      Option.fromNullable(channel.categoryId),
      (parentId): DceChannelInfo => ({
        snapshot: snapshot({ id: parentId, name: channel.category, kind: parentKind }),
        thread: { id: channel.id, name: channel.name || channel.id, parentId, isPrivate },
      }),
    ),
  );

export const dceChannel = (file: DceExportFile) =>
  pipe(
    channelInfo(file),
    Option.orElse(() => threadInfo(file)),
  );
