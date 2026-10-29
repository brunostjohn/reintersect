import type { EditedStoryRow } from "#stories/edits/types";
import { m } from "@reintersect/copy/messages";
import { CIRCLE_AGENT_DISPLAY_NAME } from "@reintersect/database/circleAgent";
import { appUrl } from "@reintersect/effect/utils";
import { Option, pipe, String } from "effect";
import { NotificationKeys } from "#notifications/utils";

type StoryLabelSource = Pick<EditedStoryRow, "emoji" | "title">;

export const STORY_NOTIFICATION_TAGS = ["stories"];

export const storyNotificationUrl = (storyId: string) => `${appUrl}/stories/${storyId}`;

export const storyNotificationKeys = (storyId: string) => ({
  deleteKeys: [NotificationKeys.story(storyId)],
  readKeys: [NotificationKeys.story(storyId)],
});

export const storyLabel = ({ emoji, title }: StoryLabelSource) => {
  const named = pipe(
    Option.liftPredicate(title.trim(), String.isNonEmpty),
    Option.getOrElse(() => m.stories_untitled()),
  );

  return pipe(
    Option.fromNullable(emoji),
    Option.filter((glyph) => String.isNonEmpty(glyph.trim())),
    Option.match({
      onNone: () => named,
      onSome: (glyph) => m.notifications_story_label({ emoji: glyph, title: named }),
    }),
  );
};

interface StoryMentionSubjectOptions {
  readonly story: StoryLabelSource;
  readonly authorName: Option.Option<string>;
}

export const storyMentionSubject = ({ story, authorName }: StoryMentionSubjectOptions) =>
  Option.match(authorName, {
    onNone: () => m.notifications_story_mention_subject_unattributed({ story: storyLabel(story) }),
    onSome: (name) => m.notifications_story_mention_subject({ name, story: storyLabel(story) }),
  });

interface StoryUpdatedYourTextOptions {
  readonly story: StoryLabelSource;
  readonly why: string;
}

export const storyUpdatedYourTextContent = ({ story, why }: StoryUpdatedYourTextOptions) => ({
  subject: m.notifications_story_updated_your_text_subject({ agent: CIRCLE_AGENT_DISPLAY_NAME }),
  body: m.notifications_story_updated_your_text_body({ story: storyLabel(story), why }),
});
