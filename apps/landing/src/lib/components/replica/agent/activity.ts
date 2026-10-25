import type { LucideIconId } from "$lib/components/Icon.svelte";
import type { StoryRunActivity } from "$lib/story/types";

const ACTIVITY_ICONS: Partial<Record<string, LucideIconId>> = {
  read: "book-open",
  repo: "github",
};

export const activityIcon = (activity: StoryRunActivity) => ACTIVITY_ICONS[activity.id] ?? null;

export const activityParts = (label: string) => {
  const sentence = label.endsWith(".") ? label.slice(0, -1) : label;
  const space = sentence.indexOf(" ");
  const subject = space === -1 ? "" : sentence.slice(space + 1);

  if (subject === "" || subject.includes(" ")) return { lead: label, subject: null };

  return { lead: sentence.slice(0, space + 1), subject };
};
