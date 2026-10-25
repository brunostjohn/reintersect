import { Schema } from "effect";

export const CircleSummary = Schema.Struct({
  id: Schema.String.annotations({ description: "The circle id." }),
  name: Schema.String.annotations({ description: "The circle name." }),
  slug: Schema.String.annotations({ description: "The circle slug." }),
  url: Schema.String.annotations({ description: "Link to the circle's chat." }),
}).annotations({ description: "The circle whose chat or Apps log this is." });

export const ConversationRef = Schema.Struct({
  id: Schema.String.annotations({ description: "The conversation id, for ReadConversation." }),
  title: Schema.String.annotations({ description: "The conversation title." }),
  phase: Schema.optional(Schema.String).annotations({
    description:
      "Where the conversation stands: discussing, waiting, agreed, decided, doing, done or quiet.",
  }),
  status: Schema.optional(Schema.String).annotations({
    description: "The circle's own status label for the conversation, when it has one.",
  }),
});

const ReplyTarget = Schema.Struct({
  id: Schema.String.annotations({ description: "Id of the message this one replies to." }),
  author: Schema.String.annotations({ description: "Who wrote that message." }),
  excerpt: Schema.String.annotations({ description: "The start of that message." }),
});

const Attachment = Schema.Struct({
  assetId: Schema.String.annotations({ description: "Pass to ViewAsset to open the file." }),
  name: Schema.String.annotations({ description: "The file name." }),
  kind: Schema.String.annotations({ description: "image, gif, video, doc or file." }),
});

export const ChatMessageEntry = Schema.Struct({
  kind: Schema.Literal("message"),
  id: Schema.String.annotations({ description: "The message id." }),
  author: Schema.String.annotations({ description: "Who wrote the message." }),
  sentAt: Schema.Date.annotations({ description: "When it was sent." }),
  text: Schema.String.annotations({
    description:
      "The message as markdown, with tags for files ViewAsset can open, references, polls and app blocks.",
  }),
  truncated: Schema.optional(Schema.Boolean).annotations({
    description: "True when the text was cut short at 1,200 characters.",
  }),
  replyTo: Schema.optional(ReplyTarget).annotations({
    description: "The message this one replies to inline.",
  }),
  conversation: Schema.NullOr(ConversationRef).annotations({
    description: "The conversation Reintersect filed the message into; null while it is unfiled.",
  }),
  reactions: Schema.optional(Schema.String).annotations({
    description:
      'Who reacted with what, such as 👍 Ada, Bo; 🎉 Cy. A reaction on highlighted text reads "quoted text" ↦ 👀 Ada.',
  }),
  attachments: Schema.optional(Schema.Array(Attachment)).annotations({
    description: "Files attached to the message.",
  }),
  surfaced: Schema.optional(
    Schema.Array(
      Schema.String.annotations({
        description:
          "One note Reintersect surfaced under the message, with the ids to cite or open its sources.",
      }),
    ),
  ).annotations({
    description:
      "Notes Reintersect itself surfaced under the message, such as a hint it answered from memory, why a reference matters, or why it posted the message on its own. They are not the author's words.",
  }),
  link: Schema.String.annotations({ description: "Permalink to the message in the chat." }),
});

export const ChatCallEntry = Schema.Struct({
  kind: Schema.Literal("call"),
  id: Schema.String.annotations({ description: "The call id, for GetCall." }),
  at: Schema.Date.annotations({ description: "When the call joined the chat." }),
  title: Schema.optional(Schema.String).annotations({ description: "The call title." }),
  status: Schema.String.annotations({ description: "scheduled, live, ended or cancelled." }),
  headline: Schema.optional(Schema.String).annotations({
    description: "What the meeting is about: its summary headline, or the live headline so far.",
  }),
  overview: Schema.optional(Schema.String).annotations({
    description: "The start of the meeting summary's overview, once the summary is ready.",
  }),
  transcriptHint: Schema.optional(Schema.String).annotations({
    description: "How to read what was said in the meeting.",
  }),
  link: Schema.String.annotations({ description: "Permalink to the call in the chat." }),
});

export const ChatConversationEntry = Schema.Struct({
  kind: Schema.Literal("conversation"),
  at: Schema.Date.annotations({ description: "When the conversation started in the chat." }),
  conversation: ConversationRef,
  link: Schema.String.annotations({ description: "Permalink to where it starts in the chat." }),
});

export const ChatEntry = Schema.Union(ChatMessageEntry, ChatCallEntry, ChatConversationEntry);

export type ChatEntry = typeof ChatEntry.Type;

export type ChatConversationRef = typeof ConversationRef.Type;
