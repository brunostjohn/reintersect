import type { ChatImportRow } from "$lib/components/chatImport/types";
import type { DiscordPeopleFilter, DiscordPersonStatus } from "./types";
import { m } from "@reintersect/copy/messages";
import { Array } from "effect";

type ImportSource = ChatImportRow["source"];

export const DISCORD_PEOPLE_FILTER_LABELS: Record<DiscordPeopleFilter, string> = {
  recent: m.chat_import_discord_people_filter_recent(),
  others: m.chat_import_discord_people_filter_others(),
  suggested: m.chat_import_people_filter_suggested(),
};

export const DISCORD_PEOPLE_FILTER_OPTIONS = Array.map(["recent", "others"] as const, (value) => ({
  value,
  label: DISCORD_PEOPLE_FILTER_LABELS[value],
}));

export interface DiscordPeopleFiltersOptions {
  readonly recent: number;
  readonly others: number;
  readonly suggested: number;
}

export const discordPeopleFilters = ({
  recent,
  others,
  suggested,
}: DiscordPeopleFiltersOptions) => {
  if (suggested === 0) return recent > 0 && others > 0 ? DISCORD_PEOPLE_FILTER_OPTIONS : [];

  return [
    ...Array.filter(
      DISCORD_PEOPLE_FILTER_OPTIONS,
      ({ value }) => (value === "recent" ? recent : others) > 0,
    ),
    { value: "suggested", label: DISCORD_PEOPLE_FILTER_LABELS.suggested, count: suggested },
  ];
};

export const DISCORD_PERSON_STATUS_LABELS: Record<DiscordPersonStatus, string> = {
  alreadyHere: m.chat_import_person_status_already_here(),
  canJoin: m.chat_import_discord_people_status_can_join(),
  waitingForLink: m.chat_import_discord_people_status_waiting_for_link(),
  emailed: m.chat_import_discord_people_status_emailed(),
  notComing: m.chat_import_discord_people_status_not_coming(),
  failed: m.chat_import_person_status_invite_failed(),
};

export interface DiscordPeopleHeadingOptions {
  readonly source: ImportSource;
  readonly reviewing: boolean;
  readonly joinLinkOff?: boolean;
}

const headingDescription = ({ source, reviewing, joinLinkOff }: DiscordPeopleHeadingOptions) => {
  if (reviewing && joinLinkOff) return m.chat_import_discord_people_review_description_link_off();
  if (reviewing) return m.chat_import_discord_people_review_description();
  if (source === "export") return m.chat_import_discord_people_description_export();

  return m.chat_import_discord_people_description();
};

export const discordPeopleHeading = (options: DiscordPeopleHeadingOptions) => ({
  title: m.chat_import_discord_people_title(),
  description: headingDescription(options),
});

export const serverLabel = (name: string | null) =>
  name ?? m.chat_import_discord_people_server_fallback();

export interface DiscordPeopleSummaryOptions {
  readonly recent: number;
  readonly others: number;
  readonly days: number;
  readonly source: ImportSource;
}

const othersLine = ({ recent, others: count, source }: DiscordPeopleSummaryOptions) => {
  if (source === "export") {
    return recent === 0
      ? m.chat_import_discord_people_summary_all_export({ count })
      : m.chat_import_discord_people_summary_others_export({ count });
  }

  return recent === 0
    ? m.chat_import_discord_people_summary_all_server({ count })
    : m.chat_import_discord_people_summary_others_server({ count });
};

export const discordPeopleSummary = (options: DiscordPeopleSummaryOptions) => {
  const { recent, others, days } = options;
  const lead =
    recent > 0
      ? m.chat_import_discord_people_summary_recent({ count: recent, days })
      : m.chat_import_discord_people_summary_quiet({ days });
  if (others === 0) return lead;

  return `${lead} ${othersLine(options)}`;
};

export const confirmPeopleLabel = (count: number) =>
  count > 0 ? m.chat_import_discord_people_confirm({ count }) : m.common_actions_continue();

export interface DiscordReviewSummaryOptions {
  readonly canJoin: number;
  readonly emailed: number;
  readonly here: number;
  readonly linkOff?: boolean;
}

const canJoinLine = ({ canJoin, linkOff }: DiscordReviewSummaryOptions) => {
  if (canJoin === 0) return m.chat_import_discord_people_review_none();
  if (linkOff) return m.chat_import_discord_people_review_can_join_link_off({ count: canJoin });

  return m.chat_import_discord_people_review_can_join({ count: canJoin });
};

export const discordReviewSummary = (options: DiscordReviewSummaryOptions) =>
  Array.join(
    Array.filter(
      [
        canJoinLine(options),
        options.emailed > 0
          ? m.chat_import_discord_people_review_emailed({ count: options.emailed })
          : "",
        options.here > 0 ? m.chat_import_people_summary_here({ count: options.here }) : "",
      ],
      (line) => line.length > 0,
    ),
    " ",
  );
