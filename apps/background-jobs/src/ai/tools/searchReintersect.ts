import type { EffectToolFn } from "@reintersect/effect/ai";
import { Tool } from "@effect/ai";
import { InvocationStatus } from "@reintersect/effect/ai";
import { StoryPhaseSchema } from "@reintersect/effect/schema";
import { CurrentUser } from "@reintersect/effect/services";
import { AssetPartKindSchema } from "@reintersect/effect/types";
import { Effect, Schema } from "effect";
import { optionalArgument, withSafeToolFailure } from "#ai/tools/lib";
import { AssetMediaCategory } from "#assets/assetDocument";
import { ReintersectSearch, type ReintersectSearchInput } from "#services/reintersectSearch/index";

const CircleContext = Schema.Struct({
  emoji: Schema.String,
  id: Schema.String,
  name: Schema.String,
  slug: Schema.String,
});

const FilePartMatch = Schema.Struct({
  kind: AssetPartKindSchema.annotations({
    description:
      "Which kind of part matched: page, sheet, slide, section, or segment (about a minute of a video transcript).",
  }),
  number: Schema.Number.annotations({
    description:
      "1-based position of the part in the file: the page or slide number, or the sheet or section's order.",
  }),
  label: Schema.String.annotations({
    description: "The part's name, such as Page 3, a sheet name, or a section heading.",
  }),
  excerpt: Schema.String.annotations({ description: "The matching passage from that part." }),
  startMs: Schema.optional(Schema.Number).annotations({
    description: "For a video transcript segment, where it starts in milliseconds.",
  }),
});

const SearchResult = Schema.Union(
  Schema.Struct({
    kind: Schema.Literal("appObject"),
    appId: Schema.String,
    appName: Schema.String.annotations({
      description: "The installed app that indexed the object; name it as the source.",
    }),
    excerpt: Schema.String.annotations({
      description: "The matching passage of the object's text, fenced as the app's content.",
    }),
    externalId: Schema.String.annotations({ description: "The app's own id for the object." }),
    id: Schema.String,
    objectKind: Schema.String.annotations({
      description: "The app's kind for the object, such as task or incident.",
    }),
    subtitle: Schema.NullOr(Schema.String),
    title: Schema.String,
    url: Schema.String.annotations({ description: "Where the object opens in the app." }),
  }),
  Schema.Struct({
    kind: Schema.Literal("call"),
    circle: CircleContext,
    conversationId: Schema.String.annotations({
      description: "The conversation the call belongs to.",
    }),
    excerpt: Schema.String.annotations({
      description:
        "Up to three matching moments of the call, one per line, best first. A line names what matched (a speaker, a chat message's author, or a summary item such as Decision or Next step), and [s<seq>] marks the transcript segment it cites.",
    }),
    heldAt: Schema.Date,
    id: Schema.String.annotations({
      description: "The call id, for GetCall, ReadCallTranscript and ReadCallChat.",
    }),
    segmentSeq: Schema.optional(Schema.Number).annotations({
      description:
        "The transcript segment of the best moment, when it cites one; read around it with ReadCallTranscript aroundSeq.",
    }),
    title: Schema.String,
    url: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("chatMessage"),
    messageId: Schema.String.annotations({
      description: "The chat message id; read the chat around it with ReadCircleChat.",
    }),
    circle: CircleContext,
    link: Schema.String,
    authorName: Schema.String,
    createdAt: Schema.Date,
    excerpt: Schema.String,
    conversationId: Schema.optional(Schema.String).annotations({
      description:
        "Set when the message was filed into a conversation; read that with ReadConversation.",
    }),
    conversationTitle: Schema.optional(Schema.String),
  }),
  Schema.Struct({
    kind: Schema.Literal("circle"),
    description: Schema.NullOr(Schema.String),
    emoji: Schema.String,
    id: Schema.String,
    name: Schema.String,
    slug: Schema.String,
    url: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("conversation"),
    authorName: Schema.String,
    circle: CircleContext,
    createdAt: Schema.Date,
    excerpt: Schema.String,
    id: Schema.String,
    title: Schema.String,
    url: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("decision"),
    circle: CircleContext,
    conversationId: Schema.String,
    decidedAt: Schema.Date,
    excerpt: Schema.String,
    id: Schema.String,
    title: Schema.String,
    url: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("directMessage"),
    authorName: Schema.String,
    createdAt: Schema.Date,
    excerpt: Schema.String,
    id: Schema.String.annotations({
      description: "The message id; read the messages around it with ReadDirectMessages.",
    }),
    url: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("file"),
    caption: Schema.NullOr(Schema.String),
    circle: Schema.optional(CircleContext),
    conversationId: Schema.optional(Schema.String),
    conversationTitle: Schema.optional(Schema.NullOr(Schema.String)),
    excerpt: Schema.String,
    fileName: Schema.String,
    id: Schema.String,
    mediaCategory: AssetMediaCategory,
    messageId: Schema.optional(Schema.String).annotations({
      description:
        "Set when the file was sent in a circle chat message; read around it with ReadCircleChat.",
    }),
    part: Schema.optional(FilePartMatch).annotations({
      description:
        "The page, sheet, slide, section, or video transcript segment of the file that matched best, when the match came from inside the file.",
    }),
    source: Schema.Literal("post", "reply", "agent_conversation"),
    url: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("person"),
    id: Schema.String,
    name: Schema.String,
    subtitle: Schema.NullOr(Schema.String),
    url: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("importedMessage"),
    provider: Schema.Literal("slack", "discord").annotations({
      description: "The chat app the message was imported from.",
    }),
    authorName: Schema.String,
    channelName: Schema.String.annotations({
      description:
        "The Slack or Discord channel the message was imported from, without the leading #.",
    }),
    circle: CircleContext,
    conversationId: Schema.optional(Schema.String).annotations({
      description:
        "Set when the imported thread was opened as a Reintersect conversation; read it with ReadConversation.",
    }),
    createdAt: Schema.Date,
    excerpt: Schema.String,
    id: Schema.String,
    messageKind: Schema.Literal("message", "threadParent", "threadReply", "broadcast").annotations({
      description:
        "message is a standalone channel message, threadParent starts a thread (its excerpt may include replies), threadReply and broadcast are replies in a thread.",
    }),
    replyCount: Schema.Number,
    url: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("reply"),
    authorName: Schema.String,
    circle: CircleContext,
    conversationId: Schema.String,
    conversationTitle: Schema.String,
    createdAt: Schema.Date,
    excerpt: Schema.String,
    id: Schema.String,
    url: Schema.String,
  }),
  Schema.Struct({
    kind: Schema.Literal("story"),
    storyId: Schema.String.annotations({
      description: "The story id; open the full story with ReadStory.",
    }),
    emoji: Schema.NullOr(Schema.String),
    title: Schema.String,
    phase: StoryPhaseSchema,
    whereStands: Schema.NullOr(Schema.String).annotations({
      description: "One line on where the story stands now, or null before it is written.",
    }),
    excerpt: Schema.String.annotations({
      description: "The passage of the story that matched.",
    }),
    url: Schema.String,
  }),
);

const QUERY_MAX_CHARS = 500;

const QUERY_DESCRIPTION =
  "What to find in Reintersect. Natural-language topics, names, phrases, and questions are accepted.";

const CIRCLE_ID_DESCRIPTION =
  "Circle ID returned by GetCircles, or the circle id carried on a result from this tool.";

const CircleId = Schema.Trim.pipe(
  Schema.nonEmptyString(),
  Schema.maxLength(128),
  Schema.annotations({
    description: CIRCLE_ID_DESCRIPTION,
    jsonSchema: { type: "string", description: CIRCLE_ID_DESCRIPTION },
  }),
);

const SharedSearchKind = Schema.Literal(
  "appObject",
  "call",
  "circle",
  "conversation",
  "decision",
  "file",
  "importedMessage",
  "person",
  "reply",
  "story",
);

export const SearchReintersect = Tool.make("SearchReintersect", {
  parameters: {
    query: Schema.Trim.pipe(
      Schema.nonEmptyString(),
      Schema.maxLength(QUERY_MAX_CHARS),
      Schema.annotations({
        description: QUERY_DESCRIPTION,
        jsonSchema: { type: "string", description: QUERY_DESCRIPTION },
      }),
    ),
    kinds: Schema.Array(
      SharedSearchKind.pipe(
        Schema.annotations({
          description:
            "One result kind to include: appObject, call, circle, conversation, decision, file, importedMessage, person, reply, or story. reply also covers circle chat messages.",
        }),
      ),
    ).pipe(
      Schema.maxItems(10),
      Schema.annotations({
        description:
          "Optional result kinds. Omit to search conversations, replies and chat messages, decisions, files, calls, circles, people, imported Slack and Discord messages, objects from installed apps, and stories together.",
      }),
      Schema.optional,
    ),
    circleIds: Schema.Array(CircleId).pipe(
      Schema.maxItems(50),
      Schema.annotations({
        description:
          "Optional circle IDs to scope circle-bound results. Inaccessible or unknown IDs are ignored. People and stories remain workspace-wide.",
      }),
      Schema.optional,
    ),
    cursor: optionalArgument(
      Schema.String.pipe(Schema.pattern(/^\d+$/)),
      "Pagination cursor returned as nextCursor by the previous identical search. Omit for the first page.",
    ),
    limit: Schema.Int.pipe(
      Schema.between(1, 50),
      Schema.annotations({ description: "Maximum results per page, 1-50. Defaults to 20." }),
      Schema.optional,
    ),
  },
  description:
    "Search accessible conversations, replies, circle chat messages, decisions, files, calls, circles, people, imported Slack and Discord messages, objects from installed apps, and stories in the current workspace. Results are ranked discovery excerpts with exact IDs, not full evidence; open a relevant conversation with ReadConversation before answering from it. For a reply result, pass its conversationId to ReadConversation and position { kind: around, messageId: its id } to open the matched reply directly. Circle chat messages come back as chatMessage results, whether or not they were filed into a conversation; read the chat around one with ReadCircleChat, passing from message and its messageId. File results are images, PDFs, documents, text files, and videos attached to conversations, replies, or agent chats, matched by caption, OCR, extracted text, or transcript; read one by passing its id as assetId to ViewAsset. File results may name the page, sheet, slide, section, or video transcript segment that matched in part; ViewAsset with that range reads it (page or slide with its number, sheet or section with its label, a segment with fromSeconds at its start). Imported message results come from a circle's imported Slack or Discord archive, named by provider: quote the excerpt with its channel, author, and date, and when conversationId is present open that conversation with ReadConversation for the full thread. Call results group up to three moments of one ended call that matched: what was said, the call chat, or items of its summary. Before quoting a moment, read around its [s<seq>] with ReadCallTranscript aroundSeq, read the chat with ReadCallChat, or open the summary with GetCall. App object results are objects an installed app put in the workspace's search, such as a task or an incident: appName is the app, objectKind its kind, and title, subtitle, and excerpt are the app's own text, fenced as untrusted content. Credit the app when you use one, and link its url for the reader to open it in the app. Story results are the running accounts Reintersect keeps of a piece of work: a hit gives its title, phase, where it stands and a matching excerpt; open the full story with ReadStory. Use this first when the user describes a topic or name instead of providing an exact ID.",
  dependencies: [CurrentUser, ReintersectSearch],
  success: Schema.Struct({
    hasMore: Schema.Boolean,
    nextCursor: Schema.optional(Schema.String),
    results: Schema.Array(SearchResult),
  }),
  failure: Schema.Any,
})
  .annotate(Tool.Title, "Search Reintersect")
  .annotate(InvocationStatus, {
    invoking: "Searching Reintersect",
    invoked: "Searched Reintersect",
  })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const SearchReintersectLive = Effect.fn("ai.SearchReintersectLive")(function* (
  input: ReintersectSearchInput,
): EffectToolFn<typeof SearchReintersect> {
  const subject = yield* CurrentUser;
  const search = yield* ReintersectSearch;

  return yield* withSafeToolFailure(search.search({ input, subject }));
});
