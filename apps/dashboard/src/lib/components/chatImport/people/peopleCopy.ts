import type { PeopleFilter } from "./peopleDraft.svelte";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";

const PEOPLE_FILTER_LABELS: Record<PeopleFilter, string> = {
  all: m.common_labels_all(),
  invite: m.chat_import_people_filter_invite(),
  here: m.chat_import_people_filter_here(),
  guests: m.chat_import_people_filter_guests(),
  suggested: m.chat_import_people_filter_suggested(),
};

export const PEOPLE_FILTER_OPTIONS = Array.map(
  ["all", "invite", "here", "guests"] as const,
  (value) => ({ value, label: PEOPLE_FILTER_LABELS[value] }),
);

export const peopleFilters = (suggested: number) =>
  suggested > 0
    ? [
        ...PEOPLE_FILTER_OPTIONS,
        { value: "suggested", label: PEOPLE_FILTER_LABELS.suggested, count: suggested },
      ]
    : PEOPLE_FILTER_OPTIONS;

export const invitePeopleLabel = (count: number) =>
  count > 0 ? m.chat_import_invite_people({ count }) : m.common_actions_continue();
