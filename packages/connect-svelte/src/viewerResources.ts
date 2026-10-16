import type {
  ViewChatContext,
  ViewIntegrationBlock,
  ViewResources,
  ViewVideoResource,
} from "./types";
import { Array, Option, Record } from "effect";

export const EMPTY_VIEWER_RESOURCES: ViewResources = {
  files: {},
  videos: {},
  customEmoji: {},
  mentions: {},
  quotes: {},
  references: {},
  referenceWhy: {},
  decisions: {},
  textReactions: {},
  slack: {},
  chat: {},
  screenStudio: {},
  calls: {},
  integrationBlocks: {},
};

const laterExpiry = (loaded: ViewVideoResource, incoming: ViewVideoResource) =>
  (incoming.expiresAt ?? 0) >= (loaded.expiresAt ?? 0) ? incoming : loaded;

const laterRevision = (loaded: ViewIntegrationBlock, incoming: ViewIntegrationBlock) =>
  incoming.revision >= loaded.revision ? incoming : loaded;

const mergePage = (merged: ViewResources, page: ViewResources): ViewResources => ({
  files: { ...merged.files, ...page.files },
  videos: Record.union(merged.videos, page.videos, laterExpiry),
  customEmoji: { ...merged.customEmoji, ...page.customEmoji },
  mentions: { ...merged.mentions, ...page.mentions },
  quotes: { ...merged.quotes, ...page.quotes },
  references: { ...merged.references, ...page.references },
  referenceWhy: { ...merged.referenceWhy, ...page.referenceWhy },
  decisions: { ...merged.decisions, ...page.decisions },
  textReactions: { ...merged.textReactions, ...page.textReactions },
  slack: { ...merged.slack, ...page.slack },
  chat: { ...merged.chat, ...page.chat },
  screenStudio: { ...merged.screenStudio, ...page.screenStudio },
  calls: { ...merged.calls, ...page.calls },
  integrationBlocks: Record.union(
    merged.integrationBlocks ?? {},
    page.integrationBlocks ?? {},
    laterRevision,
  ),
});

export const mergeViewerResources = (pages: ReadonlyArray<ViewResources>) =>
  Array.reduce(pages, EMPTY_VIEWER_RESOURCES, mergePage);

export const viewerChatContext = (resources: ViewResources, itemId: string) =>
  Option.orElse(Record.get(resources.chat ?? {}, itemId), () =>
    Option.map(
      Record.get(resources.slack, itemId),
      ({ originChannelName }): ViewChatContext => ({ provider: "slack", originChannelName }),
    ),
  );
