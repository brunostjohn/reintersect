import type {
  SlackConnectFailure,
  SlackImportActionName,
  SlackImportRow,
  SlackWizardStep,
} from "./types";
import { m } from "@reintersect/copy/messages";
import { Array, pipe, String } from "effect";
import { circlesCreationPhase } from "$lib/components/slackImport/circles/circlesCreation";

type SlackImportStage = NonNullable<SlackImportRow["failedStage"]>;

type SlackImportFailureCode = NonNullable<SlackImportRow["failureCode"]>;

export interface StepHeading {
  readonly title: string;
  readonly description: string;
}

export type ReadScopeKey = "channels" | "people" | "emoji" | "bookmarks" | "messages";

export interface ReadScopeItem {
  readonly key: ReadScopeKey;
  readonly label: string;
  readonly detail: string;
}

export const CONNECT_TITLE = m.slack_import_connect_title();

export const CONNECT_DESCRIPTION = m.slack_import_connect_description();

export const CONNECT_CTA = m.slack_import_connect_cta();

export const CONNECT_RETRY_CTA = m.common_actions_try_again();

export const CONNECT_CONTINUE_CTA = m.common_actions_continue();

export const CONNECT_EXPORT_QUESTION = m.slack_import_connect_export_question();

export const CONNECT_EXPORT_LINK = m.slack_import_connect_export_link();

export const CONNECT_OAUTH_LINK = m.slack_import_connect_oauth_link();

export const CONNECT_EXPORT_HINT = m.slack_import_connect_export_hint();

export const LOAD_FAILED_LINE = m.slack_import_load_failed();

export const CONNECT_REDIRECTING = m.slack_import_connect_redirecting();

export const READ_SCOPE_HEADING = m.slack_import_read_scope_heading();

export const READ_SCOPE_ITEMS: readonly ReadScopeItem[] = [
  {
    key: "channels",
    label: m.slack_import_read_scope_channels_label(),
    detail: m.slack_import_read_scope_channels_detail(),
  },
  {
    key: "people",
    label: m.common_labels_people(),
    detail: m.slack_import_read_scope_people_detail(),
  },
  {
    key: "emoji",
    label: m.slack_import_custom_emoji_label(),
    detail: m.slack_import_read_scope_emoji_detail(),
  },
  {
    key: "bookmarks",
    label: m.slack_import_read_scope_bookmarks_label(),
    detail: m.slack_import_read_scope_bookmarks_detail(),
  },
  {
    key: "messages",
    label: m.slack_import_read_scope_messages_label(),
    detail: m.slack_import_read_scope_messages_detail(),
  },
];

export const connectedLine = (teamName: string | null) =>
  teamName ? m.slack_import_connected_team({ teamName }) : m.slack_import_connected_slack();

export const CONNECT_FAILURE_LINES: Record<SlackConnectFailure, string> = {
  failed: m.slack_import_connect_failure_failed(),
  denied: m.slack_import_connect_failure_denied(),
  expired: m.slack_import_connect_failure_expired(),
  enterpriseUnsupported: m.slack_import_connect_failure_enterprise_unsupported(),
  scopeMissing: m.slack_import_connect_failure_scope_missing(),
  mismatch: m.slack_import_connect_failure_mismatch(),
};

export const ACTION_FAILURE_LINES: Record<SlackImportActionName, string> = {
  begin: m.slack_import_action_failure_begin(),
  completeOAuth: CONNECT_FAILURE_LINES.failed,
  confirmCircles: m.slack_import_action_failure_confirm_circles(),
  invitePeople: m.slack_import_action_failure_invite_people(),
  announce: m.slack_import_action_failure_announce(),
  confirmOptions: m.slack_import_action_failure_confirm_options(),
  retryProposal: m.slack_import_action_failure_retry_proposal(),
  restart: m.slack_import_action_failure_restart(),
  retry: m.slack_import_action_failure_restart(),
  cancel: m.slack_import_action_failure_cancel(),
  dismiss: m.slack_import_action_failure_dismiss(),
  startOver: m.slack_import_action_failure_restart(),
  setKeepExport: m.slack_import_action_failure_set_keep_export(),
};

export const PRIVATE_CHANNEL_NOTE = m.slack_import_private_channel_note();

export const createCirclesLabel = (count: number) =>
  count > 0 ? m.slack_import_create_circles({ count }) : m.slack_import_continue_without_circles();

export const invitePeopleLabel = (count: number) =>
  count > 0 ? m.slack_import_invite_people({ count }) : m.common_actions_continue();

export const ANNOUNCE_CTA = m.slack_import_announce_cta();

interface DefaultAnnouncementOptions {
  readonly invitedCount: number;
  readonly emailDomain: string | null;
}

export const defaultAnnouncement = ({ invitedCount, emailDomain }: DefaultAnnouncementOptions) => {
  if (emailDomain === null) {
    return invitedCount > 0
      ? m.slack_import_announcement_with_invites()
      : m.slack_import_announcement();
  }

  return invitedCount > 0
    ? m.slack_import_announcement_domain_with_invites({ domain: emailDomain })
    : m.slack_import_announcement_domain({ domain: emailDomain });
};

export const customEmojiDetail = (count: number) =>
  count > 0
    ? m.slack_import_custom_emoji_detail_count({ count })
    : m.slack_import_custom_emoji_detail();

export const INTEGRATIONS_HEADING = m.slack_import_integrations_heading();

export const INTEGRATIONS_NOTE = m.slack_import_integrations_note();

export const INTEGRATION_SETUP_CTA = m.slack_import_integration_setup_cta();

export const SLACK_KEEPS_BACK_HEADING = m.slack_import_keeps_back_heading();

interface KeepsBackOptions {
  readonly huddleTranscriptCount: number;
  readonly groupDmCount: number;
}

const huddlesLine = (count: number) =>
  count > 0 ? m.slack_import_huddle_transcripts({ count }) : m.slack_import_keeps_back_huddles();

export const keepsBackLines = ({ huddleTranscriptCount, groupDmCount }: KeepsBackOptions) => [
  m.slack_import_keeps_back_private(),
  huddlesLine(huddleTranscriptCount),
  m.slack_import_keeps_back_workflows(),
  ...(groupDmCount > 0 ? [m.slack_import_group_dms({ count: groupDmCount })] : []),
];

export const KEEP_EXPORT_LABEL = m.slack_import_keep_export_label();

export const KEEP_EXPORT_DETAIL = m.slack_import_keep_export_detail();

export const FINISH_SETUP_CTA = m.slack_import_finish_setup_cta();

export const START_IMPORT_CTA = m.slack_import_start_import_cta();

export const DEFER_EXPORT = m.slack_import_defer_export();

export const RETRY_IMPORT_CTA = m.common_actions_try_again();

export const RETRY_RECONNECT_LINE = m.slack_import_retry_reconnect();

export const START_OVER_CTA = m.slack_import_start_over_cta();

export const RECONNECT_SCOPE_LINE = m.slack_import_reconnect_line();

export const RECONNECT_SCOPE_HINT = m.slack_import_reconnect_hint();

export const RECONNECT_SCOPE_CTA = m.slack_import_reconnect_cta();

export const OPEN_SETTINGS_CTA = m.slack_import_open_settings_cta();

export const PROPOSAL_FAILED_LINE = m.slack_import_proposal_failed();

export const PROPOSAL_FAILED_HINT = m.slack_import_proposal_failed_hint();

export const PROPOSAL_EXHAUSTED_LINE = m.slack_import_proposal_exhausted();

export const PROPOSAL_EXHAUSTED_HINT = m.slack_import_proposal_exhausted_hint();

export const CIRCLES_CREATING_LINE = m.slack_import_circles_creating();

export const CIRCLES_CREATE_FAILED_HINT = m.slack_import_circles_create_failed_hint();

export const EXPORT_IMPORTING_LINE = m.slack_import_export_importing();

const circlesDescription = (row: SlackImportRow | null) =>
  row && row.groups.length > 0
    ? m.slack_import_circles_description()
    : m.slack_import_circles_description_empty();

interface PeopleDescriptionOptions {
  readonly row: SlackImportRow | null;
  readonly everyoneHere: boolean;
}

const peopleDescription = ({ row, everyoneHere }: PeopleDescriptionOptions) => {
  const team = row?.slackTeamName ?? m.slack_import_people_team_fallback();
  if (everyoneHere) return m.slack_import_people_description_everyone_here({ team });

  return m.slack_import_people_description({
    people: m.slack_import_count_people({ count: row?.personCount ?? 0 }),
    team,
  });
};

export interface StepHeadingOptions {
  readonly step: SlackWizardStep;
  readonly row: SlackImportRow | null;
  readonly everyoneHere: boolean;
  readonly reviewing: boolean;
}

const CIRCLES_REVIEW_DESCRIPTIONS = {
  settled: m.slack_import_circles_review_description(),
  creating: m.slack_import_circles_review_saved_description(),
  failed: m.slack_import_circles_review_failed_description(),
} as const;

const circlesReviewHeading = (row: SlackImportRow | null): StepHeading => ({
  title: m.slack_import_circles_title(),
  description: CIRCLES_REVIEW_DESCRIPTIONS[circlesCreationPhase(row?.circlesStatus)],
});

const PARTNERS_HEADING = {
  title: m.slack_import_partners_title(),
  description: m.slack_import_partners_description(),
} as const;

const REVIEW_HEADINGS: Partial<Record<SlackWizardStep, StepHeading>> = {
  partners: {
    title: m.slack_import_partners_title(),
    description: m.slack_import_partners_review_description(),
  },
  people: {
    title: m.slack_import_people_title(),
    description: m.slack_import_people_review_description(),
  },
  announce: {
    title: m.slack_import_announce_title(),
    description: m.slack_import_announce_review_description(),
  },
  extras: {
    title: m.slack_import_extras_title(),
    description: m.slack_import_extras_review_description(),
  },
};

export const stepHeading = ({
  step,
  row,
  everyoneHere,
  reviewing,
}: StepHeadingOptions): StepHeading => {
  if (reviewing && step === "circles") return circlesReviewHeading(row);

  const review = reviewing ? REVIEW_HEADINGS[step] : undefined;

  if (review) return review;
  if (step === "connect") return { title: CONNECT_TITLE, description: CONNECT_DESCRIPTION };
  if (step === "circles")
    return { title: m.slack_import_circles_title(), description: circlesDescription(row) };
  if (step === "partners") return PARTNERS_HEADING;
  if (step === "people") {
    return {
      title: m.slack_import_people_title(),
      description: peopleDescription({ row, everyoneHere }),
    };
  }
  if (step === "announce") {
    return {
      title: m.slack_import_announce_title(),
      description: m.slack_import_announce_description(),
    };
  }
  if (step === "extras") {
    return {
      title: m.slack_import_extras_title(),
      description: m.slack_import_extras_description(),
    };
  }
  if (row?.source === "export") {
    return { title: m.slack_import_history_export_title(), description: EXPORT_IMPORTING_LINE };
  }

  return {
    title: m.slack_import_history_title(),
    description: m.slack_import_history_description(),
  };
};

export const HOME_CARD_TITLES = {
  awaitingExport: m.slack_import_home_title_awaiting_export(),
  uploading: m.slack_import_home_title_uploading(),
  inspecting: m.slack_import_home_title_inspecting(),
  importing: m.slack_import_home_title_importing(),
  files: m.slack_import_home_title_files(),
  remembering: m.slack_import_home_title_remembering(),
  done: m.slack_import_home_title_done(),
  doneWithoutHistory: m.slack_import_home_title_done_without_history(),
  failed: m.slack_import_home_title_failed(),
} as const;

export interface DoneSummary {
  readonly messages: number;
  readonly conversations: number;
  readonly customEmoji: number;
  readonly dmMessages: number;
  readonly channelsFolded: number;
  readonly windowDays: number;
}

interface DirectMessagesSummary {
  readonly dmMessages: number;
  readonly dmConversations: number;
}

interface CountedItem {
  readonly count: number;
  readonly label: string;
}

const joinList = (items: Array.NonEmptyReadonlyArray<string>) => {
  const [first, second, third] = items;
  if (second === undefined) return first;
  if (third === undefined) return m.slack_import_done_list_two({ first, second });

  return m.slack_import_done_list_three({ first, second, third });
};

interface PlacedSentenceOptions {
  readonly items: string;
  readonly single: boolean;
  readonly inWorkspace: boolean;
}

const placedSentence = ({ items, single, inWorkspace }: PlacedSentenceOptions) => {
  if (inWorkspace) {
    return single
      ? m.slack_import_done_in_workspace_single({ items })
      : m.slack_import_done_in_workspace({ items });
  }

  return single
    ? m.slack_import_done_in_circles_single({ items })
    : m.slack_import_done_in_circles({ items });
};

const noMessagesLine = (windowDays: number) =>
  m.slack_import_done_no_messages({ days: windowDays });

export const importedHistory = ({
  messages,
  conversations,
  dmMessages,
  channelsFolded,
}: DoneSummary) => messages > 0 || conversations > 0 || dmMessages > 0 || channelsFolded > 0;

export const directMessagesLine = ({ dmMessages, dmConversations }: DirectMessagesSummary) =>
  m.slack_import_done_direct_messages({
    messages: m.slack_import_count_direct_messages({ count: dmMessages }),
    conversations: m.slack_import_count_conversations({ count: dmConversations }),
  });

const placedLine = (summary: DoneSummary) => {
  const { messages, conversations, customEmoji, windowDays } = summary;
  const counted = Array.filter<CountedItem>(
    [
      { count: messages, label: m.slack_import_count_messages({ count: messages }) },
      {
        count: conversations,
        label: m.slack_import_count_conversations({ count: conversations }),
      },
      { count: customEmoji, label: m.slack_import_count_custom_emoji({ count: customEmoji }) },
    ],
    ({ count }) => count > 0,
  );

  return Array.match(counted, {
    onEmpty: () =>
      importedHistory(summary)
        ? ""
        : `${noMessagesLine(windowDays)} ${m.slack_import_done_nothing_changed()}`,
    onNonEmpty: (items) => {
      const sentence = placedSentence({
        items: joinList(Array.map(items, ({ label }) => label)),
        single: items.length === 1 && Array.headNonEmpty(items).count === 1,
        inWorkspace: customEmoji > 0,
      });

      return importedHistory(summary) ? sentence : `${sentence} ${noMessagesLine(windowDays)}`;
    },
  });
};

export const doneSummaryLine = (summary: DoneSummary) =>
  pipe(
    [
      placedLine(summary),
      summary.channelsFolded > 0
        ? m.slack_import_done_folded({ count: summary.channelsFolded })
        : "",
    ],
    Array.filter(String.isNonEmpty),
    Array.join(" "),
  );

export const emojiSkippedLine = (count: number) => m.slack_import_done_emoji_skipped({ count });

export const filesProgressLine = (downloaded: number, total: number) =>
  m.slack_import_files_progress({ downloaded, count: total });

export const rememberingProgressLine = (done: number, planned: number) =>
  planned === 0
    ? m.slack_import_progress_starting()
    : m.slack_import_progress_remembering({ done, count: planned });

export const memoriesLine = (count: number) => m.slack_import_done_memories({ count });

const STAGE_FAILURE_LINES: Record<SlackImportStage, string> = {
  oauth: m.slack_import_failure_stage_oauth(),
  snapshot: m.slack_import_failure_stage_snapshot(),
  proposal: m.slack_import_failure_stage_proposal(),
  circles: m.slack_import_failure_stage_circles(),
  export: m.slack_import_failure_stage_export(),
  messages: m.slack_import_failure_stage_messages(),
  extras: m.slack_import_failure_stage_extras(),
  files: m.slack_import_failure_stage_files(),
  finalize: m.slack_import_failure_stage_finalize(),
};

const FAILURE_CODE_LINES: Partial<Record<SlackImportFailureCode, string>> = {
  exportInvalid: m.slack_import_failure_export_invalid(),
  exportWorkspaceMismatch: m.slack_import_failure_export_workspace_mismatch(),
  exportTooLarge: m.slack_import_failure_export_too_large(),
  storageUnavailable: m.slack_import_failure_storage_unavailable(),
  slackAuthRevoked: m.slack_import_failure_slack_auth_revoked(),
  slackScopeMissing: RECONNECT_SCOPE_LINE,
  slackEnterpriseUnsupported: CONNECT_FAILURE_LINES.enterpriseUnsupported,
};

interface FailureLineOptions {
  readonly stage: SlackImportStage | null;
  readonly code: SlackImportFailureCode | null;
}

export const importFailureLine = ({ stage, code }: FailureLineOptions) =>
  (code ? FAILURE_CODE_LINES[code] : undefined) ??
  (stage ? STAGE_FAILURE_LINES[stage] : m.slack_import_failure_generic());

interface FailureDetailOptions {
  readonly stage: SlackImportStage | null;
  readonly messages: number;
}

export const importFailureDetail = ({ stage, messages }: FailureDetailOptions) => {
  if (stage === "circles") return CIRCLES_CREATE_FAILED_HINT;

  return messages > 0
    ? m.slack_import_failed_kept_messages({ count: messages })
    : m.slack_import_failed_nothing_lost();
};
