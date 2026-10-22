import type { ConnectViewResources } from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { ViewReplicaRow } from "./viewChat";
import type { ViewContext } from "./viewContext";
import type { ViewReactionRow } from "./viewReactions";
import { referencedCallIds } from "@reintersect/tiptap/server";
import { Array, Effect, HashMap, Option, Record, String } from "effect";
import { loadViewCalls } from "./viewCalls";
import { viewChatContext } from "./viewChat";
import { loadViewCustomEmoji } from "./viewCustomEmoji";
import { loadViewDecisions } from "./viewDecisions";
import { loadViewVideoResources, viewFileResources } from "./viewFileResources";
import { loadVisibleFiles, referencedFileIds } from "./viewFiles";
import { loadViewIntegrationBlocks } from "./viewIntegrationBlocks";
import { loadViewLinkPreviews, viewScreenStudioMedia } from "./viewLinks";
import { loadViewMentions } from "./viewMentions";
import { collectViewNodes, customEmojiIdsOf } from "./viewNodes";
import { loadViewQuotes } from "./viewQuotes";
import { reactionCustomEmojiIds, textReactionGroups } from "./viewReactions";
import { loadViewRecords } from "./viewRecords";
import { viewReferences } from "./viewReferences";
import { loadViewReferenceWhy } from "./viewWhy";

export interface ViewResourceItem {
  readonly id: string;
  readonly content: JSONContent;
  readonly title: unknown;
  readonly reactions: ReadonlyArray<ViewReactionRow>;
  readonly replica: ViewReplicaRow | null;
}

export interface LoadViewResourcesOptions {
  readonly context: ViewContext;
  readonly items: ReadonlyArray<ViewResourceItem>;
  readonly decisionIds: ReadonlyArray<string>;
  readonly callIds?: ReadonlyArray<string>;
}

export const loadViewResources = Effect.fn("connect.view.resources")(function* ({
  context,
  items,
  decisionIds,
  callIds = [],
}: LoadViewResourcesOptions) {
  const { circle } = context;

  const decisions = yield* loadViewDecisions({ context, decisionIds });
  const documents = [
    ...Array.map(items, ({ content }) => content),
    ...Array.map(decisions, ({ resource }) => resource.document),
  ];
  const nodes = collectViewNodes(documents);
  const videoQuoteIds = Array.filterMap(nodes.quotes, ({ kind, id }) =>
    Option.liftPredicate(id, () => kind === "video"),
  );
  const mediaIds = Array.dedupe([...nodes.videoMomentIds, ...videoQuoteIds]);

  const visible = yield* loadVisibleFiles({
    visibility: context.visibility,
    orgId: circle.orgId,
    fileIds: [...nodes.fileIds, ...mediaIds],
  });
  const isVideo = (id: string) =>
    Option.exists(HashMap.get(visible, id), ({ file }) =>
      String.startsWith("video/")(file.mimeType),
    );

  const [videos, customEmoji, mentions, quotes, calls, previews, records, why, integrationBlocks] =
    yield* Effect.all(
      [
        loadViewVideoResources({
          context,
          videos: Array.filterMap(
            Array.filter(Array.dedupe([...nodes.fileIds, ...mediaIds]), isVideo),
            (id) => HashMap.get(visible, id),
          ),
        }),
        loadViewCustomEmoji({
          orgId: circle.orgId,
          emojiIds: [
            ...nodes.customEmojiIds,
            ...customEmojiIdsOf(Array.map(items, ({ title }) => title)),
            ...Array.flatMap(items, ({ reactions }) => reactionCustomEmojiIds(reactions)),
          ],
        }),
        loadViewMentions({ context, mentions: nodes.mentions }),
        loadViewQuotes({ context, quotes: nodes.quotes, videos: visible }),
        loadViewCalls({ context, callIds: [...callIds, ...referencedCallIds(documents)] }),
        loadViewLinkPreviews({ context, items }),
        loadViewRecords({ orgId: circle.orgId, references: nodes.references }),
        loadViewReferenceWhy({ context, items }),
        loadViewIntegrationBlocks({ context, items }),
      ],
      { concurrency: 8 },
    );

  const chat = Array.filterMap(items, ({ id, replica }) =>
    Option.map(viewChatContext(replica), (origin) => [id, origin] as const),
  );

  return {
    files: viewFileResources({
      context,
      files: Array.filterMap(nodes.fileIds, (id) =>
        Option.map(HashMap.get(visible, id), ({ file }) => file),
      ),
      previews: nodes.filePreviews,
    }),
    videos,
    customEmoji,
    mentions,
    quotes,
    references: viewReferences({ references: nodes.references, previews, records }),
    referenceWhy: why,
    decisions: Record.fromEntries(
      Array.map(decisions, ({ id, resource }) => [id, resource] as const),
    ),
    textReactions: Record.fromEntries(
      Array.filterMap(items, ({ id, reactions }) =>
        Option.map(
          Option.liftPredicate(textReactionGroups(reactions), Array.isNonEmptyReadonlyArray),
          (groups) => [id, groups] as const,
        ),
      ),
    ),
    slack: Record.fromEntries(
      Array.filterMap(chat, ([id, { provider, originChannelName }]) =>
        Option.liftPredicate([id, { originChannelName }] as const, () => provider === "slack"),
      ),
    ),
    chat: Record.fromEntries(chat),
    screenStudio: viewScreenStudioMedia({ context, items }),
    calls,
    integrationBlocks,
  } satisfies ConnectViewResources;
});

export interface ViewFileIdsOptions {
  readonly content: JSONContent;
  readonly files: ConnectViewResources["files"];
}

export const viewFileIds = ({ content, files }: ViewFileIdsOptions) =>
  Array.filter(referencedFileIds(content), (id) => Record.has(files, id));
