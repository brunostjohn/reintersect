import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { MessageRunSource } from "#isomorphic/index.ts";
import { Array, Match, Option, Schema } from "effect";
import {
  ExternalReference,
  File,
  FilePlaceholder,
  GateMark,
  getTableExtensions,
  HiddenBlock,
  HiddenInline,
  Image,
  ImagePlaceholder,
  MediaPlaceholder,
  MessageRun,
  MessageRunAttrsSchema,
  PrivateSection,
  Provenance,
  ReadOnlyEmoji,
  ReferenceBlock,
  StoryAgentPrompt,
  StoryBlockIds,
  StoryChart,
  StoryChartAttrsSchema,
  StoryDocument,
  StoryHistoryDates,
  StoryHistoryDatesAttrsSchema,
  StoryLive,
  StoryLiveAttrsSchema,
  StoryRegion,
  StoryRegionAttrsSchema,
  StoryStarterKit,
  StoryTitle,
  Video,
  VideoPlaceholder,
} from "#isomorphic/index.ts";
import { createServerNode } from "#lib/server/index.ts";
import { selfClosingTag } from "#server/agentRender/tags.ts";
import { CustomEmoji } from "./customEmoji";
import { MarkdownQuote } from "./markdownQuote";
import { Mention } from "./mention";
import { storyToken } from "./storyTokens";

interface RenderedNode {
  readonly node: ProseMirrorNode;
}

const tokenHTML =
  <A, I>(schema: Schema.Schema<A, I>, token: (attrs: A) => string) =>
  ({ node }: RenderedNode) =>
    storyToken(
      Option.match(Schema.decodeUnknownOption(schema)(node.attrs), {
        onNone: () => "",
        onSome: token,
      }),
    );

const messageRunSource = Match.type<MessageRunSource>().pipe(
  Match.discriminatorsExhaustive("kind")({
    circle: ({ teamId }) => `circle:${teamId}`,
    dm: ({ memberIds }) => `dm:${Array.join(memberIds, ",")}`,
    agentChat: ({ conversationId }) => `agentChat:${conversationId}`,
  }),
);

const MarkdownFile = File.extend({
  renderHTML({ node }) {
    return ["a", {}, node.attrs.title ?? "File"];
  },

  renderText: ({ node }) => node.attrs.title ?? "File",
});

interface RenderedParagraph extends RenderedNode {
  readonly HTMLAttributes: Record<string, unknown>;
}

const historyDatesLead = (attrs: unknown) =>
  Option.map(Schema.decodeUnknownOption(StoryHistoryDatesAttrsSchema)(attrs), ({ at, until }) =>
    until === null ? `${at}: ` : `${at} to ${until}: `,
  );

const MarkdownStoryStarterKit = StoryStarterKit.extend({
  addExtensions() {
    return Array.map(this.parent?.() ?? [], (extension) =>
      extension.name === "paragraph"
        ? extension.extend({
            renderHTML: ({ node, HTMLAttributes }: RenderedParagraph) =>
              Option.match(historyDatesLead(node.attrs), {
                onNone: () => ["p", HTMLAttributes, 0] as const,
                onSome: (lead) => ["p", HTMLAttributes, lead, ["span", {}, 0]] as const,
              }),
          })
        : extension,
    );
  },
});

const MarkdownStoryTitle = StoryTitle().baseNodeCreate({
  renderHTML: ({ node }) =>
    Option.match(Schema.decodeUnknownOption(Schema.NonEmptyString)(node.attrs.emoji), {
      onNone: () => ["h1", {}, 0] as const,
      onSome: (emoji) => ["h1", {}, `${emoji} `, ["span", {}, 0]] as const,
    }),
});

const MarkdownStoryRegion = StoryRegion().baseNodeCreate({
  renderHTML: tokenHTML(StoryRegionAttrsSchema, ({ kind }) =>
    selfClosingTag("StoryRegion", { kind }),
  ),
});

const MarkdownPrivateSection = PrivateSection().baseNodeCreate({
  renderHTML: ({ HTMLAttributes }) => ["aside", HTMLAttributes, 0],
});

const MarkdownStoryAgentPrompt = StoryAgentPrompt().baseNodeCreate({
  renderHTML: () => ["div", {}],
});

const MarkdownStoryLive = StoryLive().baseNodeCreate({
  renderHTML: tokenHTML(StoryLiveAttrsSchema, ({ kind }) => selfClosingTag("StoryLive", { kind })),
});

const MarkdownMessageRun = MessageRun().baseNodeCreate({
  renderHTML: tokenHTML(MessageRunAttrsSchema, ({ source, messageIds }) =>
    selfClosingTag("MessageRun", {
      source: messageRunSource(source),
      ids: Array.join(messageIds, ","),
    }),
  ),
});

const MarkdownStoryChart = StoryChart().baseNodeCreate({
  renderHTML: tokenHTML(StoryChartAttrsSchema, ({ chart }) =>
    selfClosingTag("StoryChart", { title: chart.title }),
  ),
});

export const getServerStoryExtensions = () => [
  MarkdownStoryStarterKit.configure({
    heading: { levels: [1, 2, 3] },
    document: false,
    undoRedo: false,
    trailingNode: false,
  }),
  Mention,
  ExternalReference().baseNodeCreate(),
  ReferenceBlock().baseNodeCreate(),
  MarkdownQuote,
  MarkdownFile,
  FilePlaceholder,
  Image,
  ImagePlaceholder,
  MediaPlaceholder,
  createServerNode(Video)(),
  VideoPlaceholder,
  ...getTableExtensions(),
  ReadOnlyEmoji,
  CustomEmoji,
  Provenance().baseMarkCreate(),
  StoryDocument().baseNodeCreate(),
  MarkdownStoryTitle,
  MarkdownStoryRegion,
  MarkdownPrivateSection,
  HiddenBlock().baseNodeCreate(),
  HiddenInline().baseNodeCreate(),
  GateMark().baseMarkCreate(),
  MarkdownStoryAgentPrompt,
  MarkdownStoryLive,
  MarkdownMessageRun,
  MarkdownStoryChart,
  StoryBlockIds,
  StoryHistoryDates,
];
