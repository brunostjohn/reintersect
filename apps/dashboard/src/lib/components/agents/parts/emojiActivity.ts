import type { PartByType } from "$lib/components/agents/parts/types";
import { m } from "@reintersect/copy/messages";
import { CUSTOM_EMOJI_SHORTCODE_PATTERN } from "@reintersect/effect/schema";
import { Array } from "effect";
import { ALERT_ICON, BAN_ICON, type PartActivity } from "./activity";
import { ongoingLabel, settledLabel } from "./sentence";

const WHOLE_SHORTCODE = new RegExp(`^${CUSTOM_EMOJI_SHORTCODE_PATTERN.source}$`);

const EMOJI_NAME_LIST = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });

const lookedUpEmojiLabel = (names: ReadonlyArray<string>) => {
  const listed = EMOJI_NAME_LIST.format(names.map((name) => `:${name}:`));

  return settledLabel(
    names.length > 2
      ? m.agents_activity_emoji_looked_up_many({ listed })
      : m.agents_activity_emoji_looked_up_named({ listed }),
  );
};

export const getLookupEmojiActivity = (part: PartByType<"tool-LookupEmoji">): PartActivity => {
  const icon = { type: "smile" } as const;

  if (part.state === "output-error") {
    const notFound = part.errorText?.includes("CustomEmojiNotFoundError") ?? false;

    return {
      icon: ALERT_ICON,
      label: notFound
        ? m.agents_activity_emoji_lookup_not_found()
        : m.agents_activity_emoji_lookup_failed(),
    };
  }
  if (part.state === "output-denied") {
    return { icon: BAN_ICON, label: m.agents_activity_emoji_lookup_declined() };
  }
  if (part.state !== "output-available") {
    const requested: ReadonlyArray<string | undefined> = part.input?.emojis ?? [];
    if (requested.length > 1) {
      return {
        icon,
        label: ongoingLabel(m.agents_activity_emoji_looking_up_count({ count: requested.length })),
      };
    }

    const shortcode = requested[0]?.trim().match(WHOLE_SHORTCODE)?.[1];
    if (!shortcode) return { icon, label: ongoingLabel(m.agents_activity_emoji_looking_up_one()) };

    return {
      icon,
      label: ongoingLabel(m.agents_activity_emoji_looking_up_shortcode({ shortcode })),
      labelShortcodes: true,
    };
  }

  const results = part.output?.results ?? [];
  const names = Array.dedupe(results.flatMap((result) => (result?.name ? [result.name] : [])));
  if (names.length === 0) return { icon, label: m.agents_activity_emoji_looked_up() };

  return { icon, label: lookedUpEmojiLabel(names), labelShortcodes: true };
};

export const getListEmojisActivity = (part: PartByType<"tool-ListEmojis">): PartActivity => {
  const icon = { type: "smile" } as const;

  if (part.state === "output-error") {
    return { icon: ALERT_ICON, label: m.agents_activity_emoji_list_failed() };
  }
  if (part.state === "output-denied") {
    return { icon: BAN_ICON, label: m.agents_activity_emoji_list_declined() };
  }
  if (part.state !== "output-available") {
    return { icon, label: ongoingLabel(m.agents_activity_emoji_listing()) };
  }

  return { icon, label: settledLabel(m.agents_activity_emoji_listed()) };
};
