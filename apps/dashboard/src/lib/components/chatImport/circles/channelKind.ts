import type { CircleDraftChannel } from "./types";
import Hash from "@lucide/svelte/icons/hash";
import Images from "@lucide/svelte/icons/images";
import Megaphone from "@lucide/svelte/icons/megaphone";
import MessageSquareLock from "@lucide/svelte/icons/message-square-lock";
import MessagesSquare from "@lucide/svelte/icons/messages-square";
import Radio from "@lucide/svelte/icons/radio";
import Volume2 from "@lucide/svelte/icons/volume-2";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";
import { channelLabel } from "$lib/components/chatImport/format";

export type ChannelKind = CircleDraftChannel["kind"];

export interface ChannelKindGlyph {
  readonly icon: typeof Hash;
  readonly label: string;
}

export const CHANNEL_KIND_GLYPHS: Record<ChannelKind, ChannelKindGlyph> = {
  text: { icon: Hash, label: m.chat_import_channel_kind_text() },
  announcement: { icon: Megaphone, label: m.chat_import_channel_kind_announcement() },
  forum: { icon: MessagesSquare, label: m.chat_import_channel_kind_forum() },
  media: { icon: Images, label: m.chat_import_channel_kind_media() },
  voice: { icon: Volume2, label: m.chat_import_channel_kind_voice() },
  stage: { icon: Radio, label: m.chat_import_channel_kind_stage() },
  privateThread: { icon: MessageSquareLock, label: m.chat_import_channel_kind_private_thread() },
};

const HASHED_KINDS: readonly ChannelKind[] = ["text", "announcement"];

const POSTED_KINDS: readonly ChannelKind[] = ["forum", "media"];

export const draftChannelLabel = ({ name, kind }: Pick<CircleDraftChannel, "name" | "kind">) =>
  Array.contains(HASHED_KINDS, kind) ? channelLabel(name) : name;

export const postCountOf = ({ kind, postCount }: Pick<CircleDraftChannel, "kind" | "postCount">) =>
  Array.contains(POSTED_KINDS, kind) ? postCount : null;
