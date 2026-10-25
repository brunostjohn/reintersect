import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { withAiTrace } from "@reintersect/effect/services";
import { profileName } from "@reintersect/effect/utils";
import { convertToPlainText } from "@reintersect/tiptap/server";
import { Config, Effect, type HashMap, Option } from "effect";
import { generateText } from "#ai";
import { withDiscordContentPrivacy } from "#ai/discordPrivacy";
import { customEmojiLegendBlock, customEmojiLegendForTexts } from "#emoji/legendForTexts";
import { documentVoiceMemoHeadlines } from "#voiceMemos/headlines";

export const PERSON_MENTION_PROMPT_VERSION = "2026-08-28.1";

type MentionSourceType = "post" | "comment" | "message";

interface MentionPerson {
  id: string;
  user: {
    firstName: string | null;
    lastName: string | null;
  };
}

interface MentionTeam {
  id: string;
  name: string;
}

interface SummarizePersonMentionOptions {
  authorName: string;
  distinctId: string;
  organizationId: string;
  recipient: MentionPerson;
  sourceContent: JSONContent;
  sourceType: MentionSourceType;
  postId?: string;
  postTitle?: string;
  team?: MentionTeam;
}

const CONTENT_TYPE_BY_SOURCE = {
  post: "posts",
  comment: "comments",
  message: "messages",
} as const satisfies Record<MentionSourceType, TiptapContentType>;

const fallbackSummary = (sourceText: string) => {
  const normalized = sourceText.replace(/\s+/g, " ").trim();
  return normalized.length > 220 ? `${normalized.slice(0, 219).trimEnd()}…` : normalized;
};

const replaceRecipientMentionText = (
  node: JSONContent,
  recipientId: string,
  marker: string,
): JSONContent => {
  const content = node.content?.map((child) =>
    replaceRecipientMentionText(child, recipientId, marker),
  );

  if (
    node.type === "mention" &&
    node.attrs?.itemType === "person" &&
    node.attrs.id === recipientId
  ) {
    return { ...node, attrs: { ...node.attrs, text: marker }, content };
  }

  return content ? { ...node, content } : { ...node };
};

export interface RenderRecipientMentionSourceOptions {
  readonly sourceType: MentionSourceType;
  readonly sourceContent: JSONContent;
  readonly recipient: MentionPerson;
  readonly voiceMemos: HashMap.HashMap<string, string>;
}

export const renderRecipientMentionSource = Effect.fn("renderRecipientMentionSource")(function* ({
  sourceType,
  sourceContent,
  recipient,
  voiceMemos,
}: RenderRecipientMentionSourceOptions) {
  const marker = `REINTERSECT_RECIPIENT_MENTION_${recipient.id}`;
  const markedContent = replaceRecipientMentionText(sourceContent, recipient.id, marker);
  const sourceText = yield* convertToPlainText(CONTENT_TYPE_BY_SOURCE[sourceType], markedContent, {
    voiceMemos,
  });
  const recipientName = profileName(recipient.user, "the recipient");

  return sourceText.replaceAll(
    `@${marker}`,
    `<recipient-mention>${recipientName}</recipient-mention>`,
  );
});

interface BuildPersonMentionPromptOptions {
  actorName: string;
  recipientName: string;
  sourceText: string;
  sourceType: SummarizePersonMentionOptions["sourceType"];
  location: string;
  customEmojiLegend?: string;
}

export const buildPersonMentionPrompt = ({
  actorName,
  recipientName,
  sourceText,
  sourceType,
  location,
  customEmojiLegend = "",
}: BuildPersonMentionPromptOptions) => `Write one notification sentence explaining why the author mentioned the notification recipient.

Author: ${actorName}
Notification recipient: ${recipientName}
Source type: ${sourceType}
${location ? `Location: ${location}\n` : ""}
The recipient's exact inline mention is wrapped in <recipient-mention> tags. This marker is authoritative.

Rules:
- Address only the marked recipient as "you" or "your". Never output their name.
- Other @mentions are different people or content. Keep their labels and never rewrite their statements, actions, or descriptions as applying to "you".
- Focus on the words grammatically attached to <recipient-mention>. Nearby mentions are distractors unless the source explicitly connects them.
- If the source does not make the recipient-specific point clear, say only that they were mentioned in the ${sourceType}; do not guess.
- Use one concise sentence under 240 characters. Do not add a preamble, quote instructions, or mention this task.

<source>
${sourceText}
</source>${customEmojiLegendBlock(customEmojiLegend)}`;

export const summarizePersonMention = Effect.fn("summarizePersonMention")(function* ({
  authorName,
  distinctId,
  organizationId,
  recipient,
  sourceContent,
  sourceType,
  postId,
  postTitle,
  team,
}: SummarizePersonMentionOptions) {
  const voiceMemos = yield* documentVoiceMemoHeadlines({
    organizationId,
    documents: [sourceContent],
  });
  const sourceText = yield* convertToPlainText(CONTENT_TYPE_BY_SOURCE[sourceType], sourceContent, {
    voiceMemos,
  });
  const fallback = fallbackSummary(sourceText);
  const inPlaywright = yield* Config.boolean("IN_PLAYWRIGHT").pipe(Config.withDefault(false));

  if (inPlaywright) return fallback;

  const generated = yield* Effect.gen(function* () {
    const model = yield* Config.string("AI_SUMMARY_MODEL");

    const location = [postTitle ? `conversation: ${postTitle}` : undefined, team?.name]
      .filter(Boolean)
      .join(" in ");
    const recipientName = profileName(recipient.user, "the recipient");
    const customEmojiLegend = yield* customEmojiLegendForTexts({
      orgId: organizationId,
      texts: [sourceText],
    });
    const prompt = buildPersonMentionPrompt({
      actorName: authorName,
      recipientName,
      sourceText: yield* renderRecipientMentionSource({
        sourceType,
        sourceContent,
        recipient,
        voiceMemos,
      }),
      sourceType,
      location,
      customEmojiLegend,
    });

    return yield* generateText({
      model,
      prompt,
      observability: {
        spanName: "person_mentioned_copy",
        prompt: { name: "person-mentioned-copy", version: PERSON_MENTION_PROMPT_VERSION },
      },
    });
  }).pipe(
    withAiTrace({
      name: "person_mentioned_notification",
      sessionId: postId,
      distinctId,
      groups: {
        organization: organizationId,
        ...(team === undefined ? {} : { team: team.id }),
      },
      properties: {
        feature: "notification_copy",
        notification: "person-mentioned",
        source_type: sourceType,
        post_id: postId,
      },
    }),
    withDiscordContentPrivacy(Option.toArray(Option.fromNullable(postId))),
    Effect.asSome,
    Effect.catchTags({
      ConfigError: (error) =>
        Effect.logWarning("Mention summary configuration unavailable; using fallback", {
          error,
        }).pipe(Effect.as(Option.none())),
      GenerateTextError: (error) =>
        Effect.logWarning("Mention summary generation failed; using fallback", { error }).pipe(
          Effect.as(Option.none()),
        ),
    }),
  );

  yield* Effect.annotateCurrentSpan({ sourceType, mentionedMemberId: recipient.id });
  return Option.match(generated, {
    onNone: () => fallback,
    onSome: ({ text }) => text.trim() || fallback,
  });
});
