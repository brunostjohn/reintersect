import type { TiptapContentType } from "@reintersect/tiptap/isomorphic";
import type { JSONContent } from "@tiptap/core";
import { convertToText } from "@reintersect/tiptap/utils";
import { Config, Effect, Option } from "effect";
import { generateText, getModel } from "@/ai";

type MentionSourceType = "post" | "comment" | "message";

interface MentionPerson {
  id: string;
  organizationId: string;
  userId: string;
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
  actor: MentionPerson;
  recipient: MentionPerson;
  sourceContent: JSONContent;
  sourceType: MentionSourceType;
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

const personName = (person: MentionPerson, fallback: string) =>
  [person.user.firstName, person.user.lastName].filter(Boolean).join(" ").trim() || fallback;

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

export const renderRecipientMentionSource = Effect.fn("renderRecipientMentionSource")(function* (
  sourceType: MentionSourceType,
  sourceContent: JSONContent,
  recipient: MentionPerson,
) {
  const marker = `REINTERSECT_RECIPIENT_MENTION_${recipient.id}`;
  const markedContent = replaceRecipientMentionText(sourceContent, recipient.id, marker);
  const sourceText = yield* convertToText(CONTENT_TYPE_BY_SOURCE[sourceType], markedContent);
  const recipientName = personName(recipient, "the recipient");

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
}

export const buildPersonMentionPrompt = ({
  actorName,
  recipientName,
  sourceText,
  sourceType,
  location,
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
</source>`;

export const summarizePersonMention = Effect.fn("summarizePersonMention")(function* ({
  actor,
  recipient,
  sourceContent,
  sourceType,
  postTitle,
  team,
}: SummarizePersonMentionOptions) {
  const sourceText = yield* convertToText(CONTENT_TYPE_BY_SOURCE[sourceType], sourceContent);
  const fallback = fallbackSummary(sourceText);
  const inPlaywright = yield* Config.boolean("IN_PLAYWRIGHT").pipe(Config.withDefault(false));
  if (inPlaywright) return fallback;

  const generated = yield* Effect.gen(function* () {
    const summaryModel = yield* Config.string("AI_SUMMARY_MODEL");
    const model = getModel(summaryModel, {
      orgId: actor.organizationId,
      userId: actor.userId,
      teamId: team?.id,
      properties: { action: "summarize_person_mention" },
    });
    const location = [postTitle ? `conversation: ${postTitle}` : undefined, team?.name]
      .filter(Boolean)
      .join(" in ");
    const actorName = personName(actor, "the author");
    const recipientName = personName(recipient, "the recipient");
    const prompt = buildPersonMentionPrompt({
      actorName,
      recipientName,
      sourceText: yield* renderRecipientMentionSource(sourceType, sourceContent, recipient),
      sourceType,
      location,
    });

    return yield* generateText({
      model,
      prompt,
      experimental_telemetry: {
        isEnabled: true,
        functionId: "person-mentioned.summary",
        recordInputs: false,
        recordOutputs: false,
      },
    });
  }).pipe(
    Effect.timeoutOption("15 seconds"),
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
