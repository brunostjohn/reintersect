import { Match, Schema } from "effect";
import { ConnectViewAuthorSchema } from "./connectViewAuthor";
import { ConnectViewCallSchema } from "./connectViewCalls";
import {
  ConnectViewImageVariantSchema,
  ConnectViewScreenStudioMediaSchema,
  ConnectViewWebPreviewSchema,
} from "./connectViewMedia";
import { ConnectViewTextReactionGroupSchema } from "./connectViewReactions";

export const ConnectViewDocumentSchema = Schema.Record({
  key: Schema.String,
  value: Schema.Unknown,
});

export interface ConnectViewMentionKeyOptions {
  readonly itemType: string;
  readonly id: string;
}

export const connectViewMentionKey = ({ itemType, id }: ConnectViewMentionKeyOptions) =>
  `${itemType}:${id}`;

export type ConnectViewQuoteKeySource =
  | { readonly kind: "post" | "reply"; readonly id: string }
  | { readonly kind: "video"; readonly id: string; readonly timeMs: number };

export const connectViewQuoteKey = (source: ConnectViewQuoteKeySource) =>
  Match.value(source).pipe(
    Match.when({ kind: "video" }, ({ id, timeMs }) => `video:${id}@${timeMs}`),
    Match.orElse(({ kind, id }) => `${kind}:${id}`),
  );

export interface ConnectViewReferenceKeyOptions {
  readonly provider: string;
  readonly identifier: string;
}

export const connectViewReferenceKey = ({ provider, identifier }: ConnectViewReferenceKeyOptions) =>
  `${provider}:${identifier}`;

const resourceKey = (description: string) => Schema.String.annotations({ description });

const ConnectViewFileResourceSchema = Schema.Struct({
  kind: Schema.Literal("image", "file", "video"),
  name: Schema.String,
  mimeType: Schema.String,
  size: Schema.Int,
  width: Schema.optional(Schema.Int),
  height: Schema.optional(Schema.Int),
  url: Schema.String,
  variants: Schema.optional(Schema.Array(ConnectViewImageVariantSchema)),
  thumbnailUrl: Schema.optional(Schema.String),
  preview: Schema.optional(Schema.String),
});

const ConnectViewVideoResourceSchema = Schema.Struct({
  status: Schema.Literal("Uploading", "Preparing", "Ready", "Errored"),
  playbackId: Schema.NullOr(Schema.String),
  tokens: Schema.NullOr(
    Schema.Struct({
      playback: Schema.String,
      thumbnail: Schema.String,
      storyboard: Schema.String,
    }),
  ),
  expiresAt: Schema.NullOr(Schema.Number),
  posterUrl: Schema.NullOr(Schema.String),
  aspectRatio: Schema.optional(Schema.String),
  durationMs: Schema.optional(Schema.Number),
  viewerPath: Schema.String,
});

const ConnectViewCustomEmojiSchema = Schema.Struct({
  name: Schema.String,
  src: Schema.String,
  srcset: Schema.String,
  deletedAt: Schema.NullOr(Schema.DateTimeUtc),
});

const ConnectViewMentionSchema = Schema.Union(
  Schema.Struct({
    kind: Schema.Literal("person"),
    name: Schema.String,
    avatarUrl: Schema.NullOr(Schema.String),
  }),
  Schema.Struct({
    kind: Schema.Literal("post"),
    title: Schema.String,
    viewerPath: Schema.String,
    author: ConnectViewAuthorSchema,
    replyCount: Schema.Int,
    createdAt: Schema.DateTimeUtc,
  }),
  Schema.Struct({ kind: Schema.Literal("circle"), name: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("hidden"), label: Schema.String }),
);

const ConnectViewQuoteSchema = Schema.Union(
  Schema.Struct({
    visible: Schema.Literal(true),
    authorName: Schema.String,
    authorAvatarUrl: Schema.NullOr(Schema.String),
    viewerPath: Schema.String,
    sourceKind: Schema.Literal("post", "reply", "video"),
    content: Schema.NullOr(ConnectViewDocumentSchema).annotations({
      description:
        "The quoted post or reply as the viewer shows it (sanitized); null for a video moment",
    }),
    createdAt: Schema.NullOr(Schema.DateTimeUtc),
    editedAt: Schema.NullOr(Schema.DateTimeUtc),
  }),
  Schema.Struct({ visible: Schema.Literal(false) }),
);

const ConnectViewReferenceWhySchema = Schema.Struct({
  line: Schema.String.annotations({
    description: "The one or two sentences on why this item matters to the conversation",
  }),
  quote: Schema.NullOr(Schema.String).annotations({
    description: "A verbatim span of the web page that supports the line, or null",
  }),
});

export type ConnectViewReferenceWhy = Schema.Schema.Type<typeof ConnectViewReferenceWhySchema>;

const ConnectViewReferenceSchema = Schema.Struct({
  provider: Schema.String,
  kind: Schema.String,
  title: Schema.String,
  url: Schema.String,
  identifier: Schema.optional(Schema.String),
  preview: Schema.optional(ConnectViewWebPreviewSchema).annotations({
    description:
      "The crawled title, site name and preview image of a web link or embed on this page, once its crawl is ready",
  }),
  record: Schema.optional(
    Schema.Struct({
      externalRef: Schema.String,
      details: Schema.Record({ key: Schema.String, value: Schema.Unknown }).annotations({
        description:
          "The public subset of the GitHub or Linear reference details, decoded by the viewer so a stored snapshot outlives later schema changes",
      }),
    }),
  ).annotations({
    description:
      "The synced GitHub or Linear record behind the reference, so the viewer can draw its chip and block; absent when the record is restricted, gone or not synced yet",
  }),
});

const ConnectViewDecisionResourceSchema = Schema.Struct({
  document: ConnectViewDocumentSchema,
  title: Schema.String,
  status: Schema.Literal("current", "superseded", "removed"),
  decidedAt: Schema.DateTimeUtc,
  owners: Schema.Array(ConnectViewAuthorSchema),
});

const ConnectViewSlackContextSchema = Schema.Struct({ originChannelName: Schema.String });

const ConnectViewChatContextSchema = Schema.Struct({
  provider: Schema.Literal("slack", "discord"),
  originChannelName: Schema.String,
});

const ConnectViewIntegrationBlockTallySchema = Schema.Struct({
  input: Schema.String,
  value: Schema.String,
  count: Schema.Int,
});

const ConnectViewIntegrationBlockSchema = Schema.Struct({
  app: Schema.Struct({
    id: Schema.String,
    name: Schema.String,
    iconUrl: Schema.NullOr(Schema.String).annotations({
      description: "The app icon on the public Apollo CDN, or null without an icon",
    }),
    workspaceName: Schema.NullOr(Schema.String).annotations({
      description:
        "The workspace the block came from when it is another workspace's snapshot, else null",
    }),
    system: Schema.optionalWith(Schema.Boolean, { default: () => false }).annotations({
      description:
        "True when Reintersect's own agent made the block, so the viewer shows no app attribution",
    }),
  }),
  tree: ConnectViewDocumentSchema.annotations({
    description:
      "The block's public tree as the viewer shows it, without audience-restricted parts, action references or mention ids",
  }),
  summary: Schema.String,
  revision: Schema.Int,
  final: Schema.Boolean,
  tallies: Schema.Array(ConnectViewIntegrationBlockTallySchema).annotations({
    description:
      "Counts for choice groups whose results the host shows and that are not anonymous, without voters",
  }),
  assets: Schema.Record({
    key: resourceKey("Asset id from an image assetId or a person avatarAssetId in the tree"),
    value: Schema.String,
  }),
});

export const ConnectViewResourcesSchema = Schema.Struct({
  files: Schema.Record({
    key: resourceKey("FileUpload id from image, file and video node attrs.id"),
    value: ConnectViewFileResourceSchema,
  }),
  videos: Schema.Record({
    key: resourceKey(
      "FileUpload id from video node attrs.id, videoMoment attrs.assetId or a video quote source id",
    ),
    value: ConnectViewVideoResourceSchema,
  }),
  customEmoji: Schema.Record({
    key: resourceKey("CustomEmoji id from customEmoji node attrs.id or a custom:<id> reaction"),
    value: ConnectViewCustomEmojiSchema,
  }),
  mentions: Schema.Record({
    key: resourceKey("connectViewMentionKey(mention attrs): <itemType>:<id>"),
    value: ConnectViewMentionSchema,
  }),
  quotes: Schema.Record({
    key: resourceKey(
      "connectViewQuoteKey(quote attrs.source): post:<id>, reply:<id> or video:<id>@<timeMs>",
    ),
    value: ConnectViewQuoteSchema,
  }),
  references: Schema.Record({
    key: resourceKey("connectViewReferenceKey(reference attrs): <provider>:<identifier>"),
    value: ConnectViewReferenceSchema,
  }),
  referenceWhy: Schema.Record({
    key: resourceKey("Post or reply id of the message that carries the line"),
    value: Schema.Record({
      key: resourceKey("connectViewReferenceKey(reference attrs) of a web link in that message"),
      value: ConnectViewReferenceWhySchema.annotations({
        description:
          "Why this link matters to that message, written only from what the connection shares",
      }),
    }),
  }),
  decisions: Schema.Record({
    key: resourceKey("Decision id from the conversation decision or a decision event row"),
    value: ConnectViewDecisionResourceSchema,
  }),
  textReactions: Schema.Record({
    key: resourceKey("Post or reply id"),
    value: Schema.Array(ConnectViewTextReactionGroupSchema),
  }),
  slack: Schema.Record({
    key: resourceKey("Post or reply id of an item that came from the connected Slack channel"),
    value: ConnectViewSlackContextSchema,
  }),
  chat: Schema.optionalWith(
    Schema.Record({
      key: resourceKey(
        "Post or reply id of an item that came from the connected Slack or Discord channel",
      ),
      value: ConnectViewChatContextSchema,
    }),
    { default: () => ({}) },
  ),
  screenStudio: Schema.Record({
    key: resourceKey("Screen Studio share id, the EmbedTarget id parsed from a web embed's URL"),
    value: ConnectViewScreenStudioMediaSchema,
  }),
  calls: Schema.Record({
    key: resourceKey(
      "Origin Call id from conversation callIds, a call event row, or a call quote or reference",
    ),
    value: ConnectViewCallSchema,
  }),
  integrationBlocks: Schema.optionalWith(
    Schema.Record({
      key: resourceKey("IntegrationBlock id from integrationBlock node attrs.blockId"),
      value: ConnectViewIntegrationBlockSchema,
    }),
    { default: () => ({}) },
  ),
});

export type ConnectViewResources = Schema.Schema.Type<typeof ConnectViewResourcesSchema>;
