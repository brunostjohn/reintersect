import type { ChatImportProvider } from "$lib/components/chatImport/types";
import { formatMessagePermalinkHash } from "@reintersect/effect/schema";
import { resolve } from "$app/paths";
import DiscordGlyph from "$lib/components/chatImport/brand/DiscordGlyph.svelte";
import SlackGlyph from "$lib/components/chatImport/brand/SlackGlyph.svelte";

export const PROVIDER_GLYPHS: Record<ChatImportProvider, typeof SlackGlyph> = {
  slack: SlackGlyph,
  discord: DiscordGlyph,
};

export const chatArchivePath = (slug: string, provider: ChatImportProvider) =>
  provider === "discord"
    ? resolve("/(app)/circles/[slug]/discord", { slug })
    : resolve("/(app)/circles/[slug]/slack", { slug });

interface ChatArchiveMessagePathOptions {
  readonly slug: string;
  readonly provider: ChatImportProvider;
  readonly messageId: string;
}

export const chatArchiveMessagePath = ({
  slug,
  provider,
  messageId,
}: ChatArchiveMessagePathOptions) =>
  `${chatArchivePath(slug, provider)}${formatMessagePermalinkHash(messageId)}`;
