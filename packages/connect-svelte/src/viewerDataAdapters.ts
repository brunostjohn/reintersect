import type { AgentConversationMentionData } from "@reintersect/tiptap-svelte/adapters";
import type { ViewerContentStore } from "./viewerContentStore.svelte";
import {
  fromTanstackQuery,
  setCitationDataAdapter,
  setCustomEmojiAdapter,
  setMentionDataAdapter,
  setReferenceDataAdapter,
  settledQuery,
} from "@reintersect/tiptap-svelte/adapters";
import {
  setBlockUiAssetAdapter,
  setIntegrationAppAdapter,
  setIntegrationBlockDataAdapter,
} from "@reintersect/tiptap-svelte/integrationBlocks";
import { Array, Option, Record } from "effect";
import {
  viewerBlockAssetUrl,
  viewerBlockRow,
  viewerBlockTallies,
  viewerIntegrationApp,
} from "./viewerBlockData";
import {
  callOf,
  callQuoteSourceData,
  callSummarySourceData,
  circleMentionData,
  citationSourceData,
  customEmojiByName,
  customEmojiRecord,
  customEmojiSource,
  mentionOf,
  personMentionData,
  postMentionData,
  quoteOf,
} from "./viewerNodeData";
import {
  connectorRecordRow,
  linkImageUrl,
  screenStudioUrl,
  webPageOf,
  webPageRow,
} from "./viewerReferenceData";

export const provideViewerData = (store: ViewerContentStore) => {
  const circleLink = () => ({ circle: store.circle, homeHref: store.homeHref });

  setMentionDataAdapter({
    selfMemberId: undefined,
    usePerson: (args) =>
      fromTanstackQuery(
        store.lookup((resources) => mentionOf({ resources, kind: "person", id: args().id })),
        {
          transformData: (mention) => personMentionData({ mention, backendUrl: store.backendUrl }),
        },
      ),
    usePost: (args) =>
      fromTanstackQuery(
        store.lookup((resources) => mentionOf({ resources, kind: "post", id: args().id })),
        {
          transformData: (mention) =>
            postMentionData({ mention, backendUrl: store.backendUrl, ...circleLink() }),
        },
      ),
    useCircle: (args) =>
      fromTanstackQuery(
        store.lookup((resources) => mentionOf({ resources, kind: "circle", id: args().id })),
        { transformData: (mention) => circleMentionData({ mention, ...circleLink() }) },
      ),
    useAgentConversation: () => settledQuery<AgentConversationMentionData>(undefined),
  });

  setCustomEmojiAdapter({
    loading: false,
    get all() {
      return Array.map(Record.toEntries(store.resources.customEmoji), ([id, emoji]) =>
        customEmojiRecord({ id, emoji }),
      );
    },
    offered: [],
    byId: (id) =>
      Option.getOrUndefined(
        Option.map(Record.get(store.resources.customEmoji, id), (emoji) =>
          customEmojiRecord({ id, emoji }),
        ),
      ),
    byName: (name) => customEmojiByName(store.resources, name),
    sourceOf: () => customEmojiSource(store.circle),
    manageHref: () => undefined,
    imageResolver: () => undefined,
  });

  setCitationDataAdapter({
    useCitationSource: (args) =>
      fromTanstackQuery(
        store.lookup((resources) => quoteOf({ resources, ...args() })),
        {
          transformData: (quote) => citationSourceData({ ...quote, backendUrl: store.backendUrl }),
        },
      ),
    useCallQuoteSource: (args) =>
      fromTanstackQuery(
        store.lookup((resources) => callOf(resources, args().id)),
        { transformData: callQuoteSourceData },
      ),
    useCallMessageSource: (args) =>
      fromTanstackQuery(
        store.lookup((resources) => callOf(resources, args().callId)),
        { transformData: callQuoteSourceData },
      ),
    useCallSummarySource: (args) =>
      fromTanstackQuery(
        store.lookup((resources) => callOf(resources, args().id)),
        { transformData: callSummarySourceData },
      ),
  });

  setReferenceDataAdapter({
    scope: undefined,
    useConnectorResource: (args) =>
      fromTanstackQuery(
        store.lookup((resources) => {
          const page = webPageOf(resources, args());

          return page === undefined ? connectorRecordRow(resources, args()) : webPageRow(page);
        }),
      ),
    imageUrls: {
      linkImage: ({ imageKey, width, format }) =>
        linkImageUrl({ backendUrl: store.backendUrl, imageKey, width, format }),
    },
    embedMedia: {
      screenStudio: ({ id, media }) =>
        screenStudioUrl({ resources: store.resources, backendUrl: store.backendUrl, id, media }),
    },
  });

  setIntegrationBlockDataAdapter({
    viewer: undefined,
    useBlock: (args) =>
      fromTanstackQuery(
        store.lookup((resources) => viewerBlockRow({ resources, blockId: args().blockId })),
      ),
    useViewerValues: () => settledQuery([]),
    useTallies: (args) =>
      fromTanstackQuery(
        store.lookup((resources) => viewerBlockTallies({ resources, blockId: args().blockId })),
      ),
  });

  setBlockUiAssetAdapter({
    imageUrl: (assetId) =>
      viewerBlockAssetUrl({ resources: store.resources, backendUrl: store.backendUrl, assetId }),
  });

  setIntegrationAppAdapter({
    useApp: (args) =>
      fromTanstackQuery(store.lookup((resources) => viewerIntegrationApp(resources, args()))),
  });
};
