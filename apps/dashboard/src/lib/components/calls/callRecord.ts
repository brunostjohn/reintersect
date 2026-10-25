import type { QueryResultType } from "@reintersect/database/zero";
import type { queries } from "@reintersect/zero";
import type { FrontendAnalyticsEventProperties } from "$lib/analytics/types";
import { m } from "@reintersect/copy/messages";
import { conversationTitleLabel } from "@reintersect/tiptap-svelte";

export type CallRecord = QueryResultType<typeof queries.calls.forPost>[number];

export type CallRecordParticipant = CallRecord["participants"][number];

export type CallEntrySource = Exclude<
  FrontendAnalyticsEventProperties["call_join_requested"]["source"],
  "guest_link" | "direct"
>;

export type CallLinkSource = FrontendAnalyticsEventProperties["call_link_copied"]["source"];

export interface CallEntryState {
  skipPreview: boolean;
  source: CallEntrySource;
  room?: boolean;
}

export type CallRsvpResponse = NonNullable<CallRecordParticipant["rsvp"]>;

interface TitledCall {
  readonly title: string | null;
}

const ownTitle = (call: TitledCall) => call.title?.trim() || undefined;

export const callTitle = (call: TitledCall, conversationTitle: string) =>
  ownTitle(call) ?? conversationTitle;

export const callSubtitle = (call: TitledCall, conversationTitle: string) =>
  ownTitle(call) === undefined ? undefined : conversationTitle;

export const plainPostTitle = (title: unknown, aiGeneratedTitle?: string | null) => {
  try {
    return conversationTitleLabel(
      { title, aiGeneratedTitle },
      m.common_labels_untitled_conversation(),
    );
  } catch {
    return m.common_labels_untitled_conversation();
  }
};
