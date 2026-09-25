import type { PartByType } from "$lib/components/agents/parts/types";
import { CUSTOM_EMOJI_SHORTCODE_PATTERN } from "@reintersect/effect/schema";
import { ALERT_ICON, BAN_ICON, type PartActivity } from "./activity";
import { ongoingLabel, settledLabel } from "./sentence";

const WHOLE_SHORTCODE = new RegExp(`^${CUSTOM_EMOJI_SHORTCODE_PATTERN.source}$`);

const EMOJI_NAME_LIST = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });

const lookedUpEmojiLabel = (names: ReadonlyArray<string>) => {
  const listed = EMOJI_NAME_LIST.format(names.map((name) => `:${name}:`));

  return settledLabel(`Looked up ${names.length > 2 ? listed : `the ${listed}`} emoji`);
};

export const getLookupEmojiActivity = (part: PartByType<"tool-LookupEmoji">): PartActivity => {
  const icon = { type: "smile" } as const;

  if (part.state === "output-error") {
    const notFound = part.errorText?.includes("CustomEmojiNotFoundError") ?? false;

    return {
      icon: ALERT_ICON,
      label: notFound ? "Couldn't find that emoji." : "Couldn't look up the emoji.",
    };
  }
  if (part.state === "output-denied") {
    return { icon: BAN_ICON, label: "You declined to look up the emoji." };
  }
  if (part.state !== "output-available") {
    const requested: ReadonlyArray<string | undefined> = part.input?.emojis ?? [];
    if (requested.length > 1) {
      return { icon, label: ongoingLabel(`Looking up ${requested.length} emoji`) };
    }

    const shortcode = requested[0]?.trim().match(WHOLE_SHORTCODE)?.[1];
    if (!shortcode) return { icon, label: ongoingLabel("Looking up an emoji") };

    return {
      icon,
      label: ongoingLabel(`Looking up the :${shortcode}: emoji`),
      labelShortcodes: true,
    };
  }

  const names = [...new Set(part.output.results.map(({ name }) => name))];
  if (names.length === 0) return { icon, label: "Looked up the emoji." };

  return { icon, label: lookedUpEmojiLabel(names), labelShortcodes: true };
};

export const getListEmojisActivity = (part: PartByType<"tool-ListEmojis">): PartActivity => {
  const icon = { type: "smile" } as const;

  if (part.state === "output-error") {
    return { icon: ALERT_ICON, label: "Couldn't list the emoji." };
  }
  if (part.state === "output-denied") {
    return { icon: BAN_ICON, label: "You declined to list the emoji." };
  }
  if (part.state !== "output-available") {
    return { icon, label: ongoingLabel("Listing the emoji") };
  }

  return { icon, label: settledLabel("Listed the emoji") };
};
