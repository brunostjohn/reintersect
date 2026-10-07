import type { ChatImportMethod, ChatImportProvider } from "$lib/components/chatImport/types";
import { m } from "@reintersect/copy/messages";
import { Option } from "effect";

interface CountInputs {
  readonly count: number;
}

interface LimitInputs extends CountInputs {
  readonly max: number;
}

interface CircleInputs {
  readonly circle: string;
}

interface ChannelInputs {
  readonly channel: string;
}

interface PrivateSourcesInputs extends CountInputs {
  readonly channels: string;
}

export interface SourceCopy {
  readonly staysIn: string;
  readonly leaveIn: string;
  readonly leaveSuggested: string;
  readonly channelPrivate: string;
  readonly privateChannelNote: Option.Option<string>;
  readonly privateSources: (inputs: PrivateSourcesInputs) => string;
  readonly widenNote: Option.Option<string>;
  readonly everyoneChannel: string;
  readonly archived: string;
  readonly circleExcluded: string;
  readonly circlesEmpty: string;
  readonly staying: (inputs: CountInputs) => string;
  readonly allStaying: (inputs: CountInputs) => string;
  readonly stayingWith: (inputs: CircleInputs) => string;
  readonly leftOne: (inputs: ChannelInputs) => string;
  readonly leftMany: (inputs: CountInputs) => string;
  readonly foldsOverLimit: (inputs: LimitInputs) => string;
}

export const SOURCE_COPY: Record<ChatImportProvider, SourceCopy> = {
  slack: {
    staysIn: m.chat_import_nav_stays_in_slack(),
    leaveIn: m.chat_import_leave_in_slack(),
    leaveSuggested: m.chat_import_suggestions_accept(),
    channelPrivate: m.chat_import_channel_private(),
    privateChannelNote: Option.some(m.chat_import_private_channel_note()),
    privateSources: m.chat_import_private_sources,
    widenNote: Option.none(),
    everyoneChannel: m.chat_import_evidence_everyone_channel(),
    archived: m.chat_import_skipped_reason_archived(),
    circleExcluded: m.chat_import_circle_excluded_note(),
    circlesEmpty: m.chat_import_circles_empty(),
    staying: m.chat_import_summary_stay,
    allStaying: m.chat_import_summary_all_stay,
    stayingWith: m.chat_import_destination_excluded,
    leftOne: m.chat_import_left_one,
    leftMany: m.chat_import_left_many,
    foldsOverLimit: m.chat_import_folds_over_limit,
  },
  discord: {
    staysIn: m.chat_import_nav_stays_in_discord(),
    leaveIn: m.chat_import_leave_in_discord(),
    leaveSuggested: m.chat_import_suggestions_accept_discord(),
    channelPrivate: m.chat_import_channel_private_discord(),
    privateChannelNote: Option.none(),
    privateSources: m.chat_import_private_sources_discord,
    widenNote: Option.none(),
    everyoneChannel: m.chat_import_evidence_everyone_channel_discord(),
    archived: m.chat_import_skipped_reason_archived_discord(),
    circleExcluded: m.chat_import_circle_excluded_note_discord(),
    circlesEmpty: m.chat_import_circles_empty_discord(),
    staying: m.chat_import_summary_stay_discord,
    allStaying: m.chat_import_summary_all_stay_discord,
    stayingWith: m.chat_import_destination_excluded_discord,
    leftOne: m.chat_import_left_one_discord,
    leftMany: m.chat_import_left_many_discord,
    foldsOverLimit: m.chat_import_folds_over_limit_discord,
  },
};

const DISCORD_EXPORT_COPY: SourceCopy = {
  ...SOURCE_COPY.discord,
  channelPrivate: m.chat_import_channel_private_unknown(),
  privateSources: m.chat_import_private_sources_unknown,
  widenNote: Option.some(m.chat_import_widen_unknown_note()),
};

export const sourceCopyFor = (provider: ChatImportProvider, method: ChatImportMethod) =>
  provider === "discord" && method === "export" ? DISCORD_EXPORT_COPY : SOURCE_COPY[provider];
