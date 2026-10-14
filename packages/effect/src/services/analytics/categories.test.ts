import type { ConversationPhase, TeamKind } from "#schema/circleChat";
import type {
  BackendAnalyticsEventProperties,
  ChatImportProviderValue,
  DmCallDurationBucket,
} from "./types";
import { expectTypeOf, it } from "vitest";

it("does not accept arbitrary diagnostics as product failure categories", () => {
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["connection_failed"]["reason"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["connection_refresh_failed"]["reason"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["model_provider_connect_failed"]["reason"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["model_limit_schedule_changed"]["change"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["model_window_warmup_finished"]["outcome"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["decision_failed"]["failure_code"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["decision_failed"]["stage"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["agent_turn_failed"]["outcome"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["agent_turn_failed"]["provider_cause"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["agent_turn_wait_ended"]["reason"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["agent_turn_wait_ended"]["hold_kinds"][number]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["agent_task_outcome_recorded"]["outcome"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["agent_conversation_compacted"]["reason"]
  >();
  expectTypeOf<string>().not.toExtend<
    NonNullable<BackendAnalyticsEventProperties["circle_agent_turn_completed"]["failure_reason"]>
  >();
  expectTypeOf<string>().not.toExtend<
    NonNullable<
      BackendAnalyticsEventProperties["circle_agent_turn_completed"]["agent_unavailable_reason"]
    >
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["agent_history_event_skipped"]["reason"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["agent_history_event_skipped"]["event_kind"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["agent_history_event_skipped"]["load_purpose"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["agent_coding_sandbox_woken"]["outcome"]
  >();
  expectTypeOf<string>().not.toExtend<
    NonNullable<BackendAnalyticsEventProperties["agent_coding_sandbox_woken"]["failure_reason"]>
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["app_conversation_engaged"]["signal"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["import_started"]["source"]
  >();
  expectTypeOf<string>().not.toExtend<BackendAnalyticsEventProperties["import_failed"]["stage"]>();
  expectTypeOf<string>().not.toExtend<BackendAnalyticsEventProperties["import_failed"]["reason"]>();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["import_channel_folded"]["outcome"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["import_messages_completed"]["history_mode"]
  >();
});

it("keeps the import emoji import outcome to identifiers and counts", () => {
  expectTypeOf<BackendAnalyticsEventProperties["import_emoji_imported"]>().toEqualTypeOf<{
    import_id: string;
    provider: ChatImportProviderValue;
    imported: number;
    skipped: number;
  }>();
});

it("keeps the import emoji scoping and DM import outcomes to identifiers and counts", () => {
  expectTypeOf<BackendAnalyticsEventProperties["import_emoji_scoped"]>().toEqualTypeOf<{
    import_id: string;
    provider: ChatImportProviderValue;
    scoped: number;
    considered: number;
  }>();
  expectTypeOf<BackendAnalyticsEventProperties["import_dms_imported"]>().toEqualTypeOf<{
    import_id: string;
    provider: ChatImportProviderValue;
    conversations: number;
    messages: number;
  }>();
});

it("keeps the import memory seeding outcome to identifiers, counts and a boolean", () => {
  expectTypeOf<BackendAnalyticsEventProperties["import_memory_completed"]>().toEqualTypeOf<{
    import_id: string;
    provider: ChatImportProviderValue;
    units: number;
    posts: number;
    windows: number;
    memories_added: number;
    capped: boolean;
    duration_ms: number;
  }>();
});

it("keeps the import export retention outcome to identifiers, a boolean and a count", () => {
  expectTypeOf<BackendAnalyticsEventProperties["import_export_retention_changed"]>().toEqualTypeOf<{
    import_id: string;
    provider: ChatImportProviderValue;
    keep_export: boolean;
    parts_deleted: number;
  }>();
});

it("keeps the import channel fold outcome to identifiers, counts and a closed outcome", () => {
  expectTypeOf<BackendAnalyticsEventProperties["import_channel_folded"]>().toEqualTypeOf<{
    import_id: string;
    provider: ChatImportProviderValue;
    replies: number;
    bot_replies: number;
    outcome: "folded" | "over_cap" | "no_messages" | "still_live";
  }>();
});

it("keeps the share page banner to the call, a closed surface and a boolean", () => {
  expectTypeOf<BackendAnalyticsEventProperties["call_share_banner_shown"]>().toEqualTypeOf<{
    call_id: string;
    banner_surface: "recap" | "rsvp";
    other_workspace: boolean;
  }>();
});

it("keeps the limit schedule change to a closed change, counts and provider names", () => {
  expectTypeOf<BackendAnalyticsEventProperties["model_limit_schedule_changed"]>().toEqualTypeOf<{
    change: "enabled" | "disabled" | "updated";
    reset_minute: number;
    weekday_count: number;
    model_providers: readonly string[];
  }>();
});

it("keeps the window warm-up result to a provider, a closed outcome and a delay", () => {
  expectTypeOf<BackendAnalyticsEventProperties["model_window_warmup_finished"]>().toEqualTypeOf<{
    model_provider: string;
    outcome:
      | "started"
      | "already_running"
      | "no_session_window"
      | "needs_reconnect"
      | "limited"
      | "unverified"
      | "failed"
      | "missed";
    send_delay_seconds: number;
  }>();
});

it("keeps workspace access to closed categories, a domain and a boolean", () => {
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["workspace_created"]["access_via"]
  >();
  expectTypeOf<BackendAnalyticsEventProperties["invite_code_rejected"]>().toEqualTypeOf<{
    reason: "not_found" | "used_up" | "expired" | "own_workspace";
  }>();
  expectTypeOf<BackendAnalyticsEventProperties["invite_code_redeemed"]>().toEqualTypeOf<{
    code_kind: "admin" | "referral";
    referring_workspace_id?: string;
  }>();
  expectTypeOf<BackendAnalyticsEventProperties["waitlist_joined"]>().toEqualTypeOf<{
    email_domain?: string;
    has_landing_signup: boolean;
  }>();
});

it("keeps circle chat outcomes to identifiers, counts and closed categories", () => {
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["circle_chat_correction_made"]["kind"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["circle_chat_proactive_feedback"]["feedback"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["circle_chat_proactive_feedback"]["proactive_case"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["circle_chat_status_proposal_resolved"]["phase"]
  >();
  expectTypeOf<
    BackendAnalyticsEventProperties["circle_chat_custom_status_created"]
  >().toEqualTypeOf<{
    status_id: string;
    phase: ConversationPhase;
    has_icon: boolean;
  }>();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["circle_kind_changed"]["to_kind"]
  >();
  expectTypeOf<BackendAnalyticsEventProperties["circle_kind_changed"]["via"]>().toEqualTypeOf<
    "settings" | "connect"
  >();
  expectTypeOf<
    BackendAnalyticsEventProperties["circle_created"]["circle_kind"]
  >().toEqualTypeOf<TeamKind>();
  expectTypeOf<BackendAnalyticsEventProperties["circle_chat_message_sent"]>().toEqualTypeOf<{
    message_id: string;
    filed: boolean;
    has_inline_reply: boolean;
    attachment_count: number;
    quote_count: number;
  }>();
  expectTypeOf<BackendAnalyticsEventProperties["dm_sent"]>().toEqualTypeOf<{
    message_id: string;
    target_member_id: string;
    has_inline_reply: boolean;
    attachment_count: number;
  }>();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["dm_call_ring_outcome"]["outcome"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["dm_call_ended"]["duration_bucket"]
  >();
  expectTypeOf<BackendAnalyticsEventProperties["dm_call_started"]>().toEqualTypeOf<{
    call_id: string;
  }>();
  expectTypeOf<BackendAnalyticsEventProperties["dm_call_ended"]>().toEqualTypeOf<{
    call_id: string;
    duration_bucket: DmCallDurationBucket;
    off_record: boolean;
  }>();
});

it("keeps the activity and home events to closed categories", () => {
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["activity_item_done"]["reason"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["activity_item_done"]["via"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["activity_item_snoozed"]["preset"]
  >();
  expectTypeOf<BackendAnalyticsEventProperties["activity_item_snoozed"]["source"]>().toEqualTypeOf<
    "preset" | "typed"
  >();
  expectTypeOf<BackendAnalyticsEventProperties["member_status_set"]["source"]>().toEqualTypeOf<
    "preset" | "typed" | null
  >();
  expectTypeOf<BackendAnalyticsEventProperties["home_brief_feedback"]>().toEqualTypeOf<{
    useful: boolean;
  }>();
});

it("keeps profile updates to the closed list of field names, never their content", () => {
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["member_profile_updated"]["fields"][number]
  >();
  expectTypeOf<BackendAnalyticsEventProperties["member_profile_updated"]>().toEqualTypeOf<{
    fields: readonly ("banner" | "bio" | "links" | "phone" | "email" | "share_email")[];
  }>();
});
