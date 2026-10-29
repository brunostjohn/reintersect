import type {
  PublicLinkFreshness,
  PublicLinkKind,
  PublicLinkSource,
} from "@reintersect/effect/publicLinks";
import type { PublicLinkShape } from "@reintersect/effect/types/publicLink";
import type { StoryShareRefusal } from "./storySources";
import { m } from "@reintersect/copy/messages";
import { Match } from "effect";

const AS_OF: PublicLinkFreshness = { tag: "asOf" };

export interface SharedLinkChoice {
  readonly includeReplies: boolean;
  readonly includePeople: boolean;
  readonly shape?: PublicLinkShape;
}

export const dialogKindCopy = (source: PublicLinkSource, shared: SharedLinkChoice | undefined) =>
  Match.value(source).pipe(
    Match.discriminatorsExhaustive("kind")({
      post: () => ({
        title: m.public_links_dialog_title_post(),
        onHint: shared?.includeReplies
          ? m.public_links_dialog_on_hint_post_replies()
          : m.public_links_dialog_on_hint_post(),
      }),
      decision: () => ({
        title: m.public_links_dialog_title_decision(),
        onHint: m.public_links_dialog_on_hint_decision(),
      }),
      agentChat: () => ({
        title: m.public_links_dialog_title_chat(),
        onHint: m.public_links_dialog_on_hint_chat(),
      }),
      passport: () => ({
        title: m.public_links_dialog_title_passport(),
        onHint: shared?.includePeople
          ? m.public_links_dialog_on_hint_passport_people()
          : m.public_links_dialog_on_hint_passport(),
      }),
      chatMessage: () => ({
        title: m.public_links_dialog_title_message(),
        onHint: m.public_links_dialog_on_hint_message(),
      }),
      chatConversation: () => ({
        title: m.public_links_dialog_title_post(),
        onHint:
          shared?.shape === "outcome"
            ? m.public_links_dialog_on_hint_outcome()
            : m.public_links_dialog_on_hint_conversation(),
      }),
      story: () => ({
        title: m.public_links_dialog_title_story(),
        onHint: m.public_links_dialog_on_hint_story(),
      }),
    }),
  );

export interface FreshnessCopyOptions {
  readonly freshness: PublicLinkFreshness | null;
  readonly kind: PublicLinkKind;
  readonly time: string;
}

export const freshnessCopy = ({ freshness, kind, time }: FreshnessCopyOptions) =>
  Match.value(freshness ?? AS_OF).pipe(
    Match.discriminatorsExhaustive("tag")({
      asOf: () => m.public_links_dialog_as_of({ time }),
      newReplies: ({ count }) => m.public_links_dialog_new_replies({ count, time }),
      newMessages: ({ count }) => m.public_links_dialog_new_messages({ count, time }),
      newThings: ({ count }) => m.public_links_dialog_new_on_map({ count, time }),
      newVersion: () => m.public_links_dialog_new_version({ time }),
      movedOn: () =>
        kind === "story"
          ? m.public_links_dialog_story_moved_on({ time })
          : m.public_links_dialog_moved_on({ time }),
      edited: () => m.public_links_dialog_edited({ time }),
    }),
  );

export interface UpdateConfirmCopyOptions {
  readonly source: PublicLinkSource;
  readonly sharedShape: PublicLinkShape;
  readonly freshness: PublicLinkFreshness | null;
}

export const updateConfirmCopy = ({ source, sharedShape, freshness }: UpdateConfirmCopyOptions) => {
  if (source.kind !== "chatConversation" || sharedShape !== "whole") {
    return m.public_links_confirm_update();
  }

  return freshness?.tag === "newMessages" && freshness.count > 0
    ? m.public_links_confirm_update_whole_count({ count: freshness.count })
    : m.public_links_confirm_update_whole();
};

export interface ShapeConfirmCopyOptions {
  readonly shape: PublicLinkShape;
  readonly messageCount: number;
}

export const shapeConfirmCopy = ({ shape, messageCount }: ShapeConfirmCopyOptions) => {
  if (shape === "outcome") return m.public_links_confirm_shape_outcome();

  return messageCount > 0
    ? m.public_links_confirm_shape_whole_count({ count: messageCount })
    : m.public_links_confirm_shape_whole();
};

export const storyRefusalCopy = (refusal: StoryShareRefusal, noun: string) =>
  Match.value(refusal).pipe(
    Match.when("pair_story", () => m.public_links_refused_pair_story()),
    Match.when("not_owner", () => m.public_links_refused_story_owner({ noun })),
    Match.when("story_closed", () => m.public_links_refused_story_closed()),
    Match.when("external_circle", () => m.public_links_refused_story_external()),
    Match.exhaustive,
  );
