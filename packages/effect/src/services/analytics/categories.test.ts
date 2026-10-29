import type { ModelProvider } from "@reintersect/database/browser";
import type { CircleAgentLevel } from "#schema/circleAgentLevel";
import type { CircleAgentNoteAudience, CircleAgentNoteKind } from "#schema/circleAgentNotepad";
import type { ConversationPhase, ProactiveCase, TeamKind } from "#schema/circleChat";
import type { ReactionEmojiKind } from "#schema/reactionKey";
import type {
  StoryAgentRunKind,
  StoryAudienceKind,
  StoryCorrectionKind,
  StoryPhase,
  StoryRevisionReason,
  StorySourceKind,
} from "#schema/stories";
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

it("tells a personal model connect from a workspace one in the connect funnel", () => {
  expectTypeOf<
    BackendAnalyticsEventProperties["model_provider_connect_started"]["owner"]
  >().toEqualTypeOf<"personal" | "workspace">();
  expectTypeOf<
    BackendAnalyticsEventProperties["model_provider_connect_failed"]["owner"]
  >().toEqualTypeOf<"personal" | "workspace">();
});

it("keeps workspace model pool outcomes to providers and closed categories", () => {
  expectTypeOf<
    BackendAnalyticsEventProperties["workspace_model_account_connected"]
  >().toEqualTypeOf<{
    model_provider: ModelProvider;
    flow_kind: "Paste" | "Device";
  }>();
  expectTypeOf<BackendAnalyticsEventProperties["workspace_model_account_shared"]>().toEqualTypeOf<{
    model_provider: ModelProvider;
    reserve_percent: 25 | 50 | 75;
  }>();
  expectTypeOf<
    BackendAnalyticsEventProperties["workspace_model_account_unshared"]["by"]
  >().toEqualTypeOf<"sharer" | "admin">();
  expectTypeOf<
    BackendAnalyticsEventProperties["workspace_model_account_lapsed"]["owner_kind"]
  >().toEqualTypeOf<"workspace" | "shared">();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["workspace_model_account_removed"]["model_provider"]
  >();
});

it("keeps circle agent turns and proactive posts to closed categories and counts", () => {
  expectTypeOf<
    BackendAnalyticsEventProperties["circle_agent_turn_completed"]["trigger"]
  >().toEqualTypeOf<
    | "explicit"
    | "implicit"
    | "checkBack"
    | "runReport"
    | "proactive"
    | "overlap"
    | "routine"
    | "watch"
  >();
  expectTypeOf<BackendAnalyticsEventProperties["circle_agent_run_reported"]>().toEqualTypeOf<{
    outcome: "complete" | "failed" | "waiting" | "undeclared";
    mentioned: boolean;
    fallback: boolean;
  }>();
  expectTypeOf<BackendAnalyticsEventProperties["circle_agent_run_steered"]>().toEqualTypeOf<{
    via: "auto" | "asked";
    from_owner: boolean;
  }>();
  expectTypeOf<
    NonNullable<BackendAnalyticsEventProperties["circle_agent_turn_completed"]["model_owner"]>
  >().toEqualTypeOf<"workspace" | "shared" | "member">();
  expectTypeOf<string>().not.toExtend<
    NonNullable<
      BackendAnalyticsEventProperties["circle_agent_turn_completed"]["pool_fallback_reason"]
    >
  >();
  expectTypeOf<
    BackendAnalyticsEventProperties["circle_chat_proactive_posted"]["lane"]
  >().toEqualTypeOf<"ambient" | "sweep" | "overlap">();
  expectTypeOf<
    BackendAnalyticsEventProperties["circle_chat_proactive_posted"]["effective_level"]
  >().toEqualTypeOf<CircleAgentLevel>();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["circle_chat_proactive_posted"]["proactive_case"]
  >();
  expectTypeOf<BackendAnalyticsEventProperties["circle_chat_proactive_scored"]>().toEqualTypeOf<{
    proactive_id: string;
    proactive_case: ProactiveCase;
    lane: "ambient" | "sweep" | "overlap";
    outcome: "acted" | "replied" | "dismissed" | "ignored";
    mention_count: number;
  }>();
  expectTypeOf<"overlap">().toExtend<
    BackendAnalyticsEventProperties["circle_chat_conversation_started"]["pass"]
  >();
});

it("keeps notepad, routine, watch and level outcomes free of note text", () => {
  expectTypeOf<BackendAnalyticsEventProperties["circle_agent_note_written"]>().toEqualTypeOf<{
    kind: CircleAgentNoteKind;
    audience: CircleAgentNoteAudience;
    anchored: boolean;
    expires: boolean;
    trigger: BackendAnalyticsEventProperties["circle_agent_turn_completed"]["trigger"];
  }>();
  expectTypeOf<BackendAnalyticsEventProperties["circle_agent_note_deleted"]>().toEqualTypeOf<
    BackendAnalyticsEventProperties["circle_agent_note_edited"]
  >();
  expectTypeOf<BackendAnalyticsEventProperties["circle_agent_note_edited"]>().toEqualTypeOf<{
    kind: CircleAgentNoteKind;
    audience: CircleAgentNoteAudience;
    author_kind: "agent" | "member";
    note_surface: "about_panel" | "circle_settings" | "workspace_settings";
  }>();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["circle_agent_routine_created"]["cadence"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["circle_agent_routine_fired"]["outcome"]
  >();
  expectTypeOf<
    BackendAnalyticsEventProperties["circle_agent_watch_cancelled"]["via"]
  >().toEqualTypeOf<"agent" | "dashboard">();
  expectTypeOf<BackendAnalyticsEventProperties["circle_agent_level_changed"]>().toEqualTypeOf<{
    level: CircleAgentLevel;
    previous_level: CircleAgentLevel | null;
  }>();
  expectTypeOf<
    BackendAnalyticsEventProperties["circle_agent_proactive_read_toggled"]["source"]
  >().toEqualTypeOf<"composio" | "mcp" | "integration">();
  expectTypeOf<
    BackendAnalyticsEventProperties["circle_agent_reply_delivered_privately"]
  >().toEqualTypeOf<{ reason: "dm_participants" }>();
});

it("keeps story outcomes to identifiers, counts and closed categories", () => {
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["story_created"]["created_by"]
  >();
  expectTypeOf<
    BackendAnalyticsEventProperties["story_created"]["audience_kind"]
  >().toEqualTypeOf<StoryAudienceKind>();
  expectTypeOf<BackendAnalyticsEventProperties["story_created"]["unit_kinds"]>().toEqualTypeOf<
    readonly StorySourceKind[]
  >();
  expectTypeOf<
    BackendAnalyticsEventProperties["story_detection_ran"]["room_kind"]
  >().toEqualTypeOf<StoryAudienceKind>();
  expectTypeOf<
    BackendAnalyticsEventProperties["story_updated"]["reason"]
  >().toEqualTypeOf<StoryRevisionReason>();
  expectTypeOf<BackendAnalyticsEventProperties["story_phase_changed"]>().toEqualTypeOf<{
    story_id: string;
    from_phase: StoryPhase;
    to_phase: StoryPhase;
    cause: "machine" | "person" | "sweep";
  }>();
  expectTypeOf<BackendAnalyticsEventProperties["story_steer_applied"]>().toEqualTypeOf<
    BackendAnalyticsEventProperties["story_agent_segment_written"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["story_agent_segment_written"]["outcome"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["story_agent_segment_written"]["gate_kind"]
  >();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["story_edit_recorded"]["region"]
  >();
  expectTypeOf<BackendAnalyticsEventProperties["story_corrected"]>().toEqualTypeOf<{
    story_id: string;
    kind: StoryCorrectionKind;
    source_kind?: StorySourceKind;
  }>();
  expectTypeOf<
    BackendAnalyticsEventProperties["story_reaction_added"]["emoji_kind"]
  >().toEqualTypeOf<ReactionEmojiKind>();
  expectTypeOf<BackendAnalyticsEventProperties["story_phase_set"]>().toEqualTypeOf<{
    story_id: string;
    phase: StoryPhase;
    from_phase: StoryPhase;
  }>();
  expectTypeOf<
    BackendAnalyticsEventProperties["story_run_undone"]["kind"]
  >().toEqualTypeOf<StoryAgentRunKind>();
  expectTypeOf<string>().not.toExtend<
    BackendAnalyticsEventProperties["story_run_undone"]["outcome"]
  >();
  expectTypeOf<BackendAnalyticsEventProperties["story_update_requested"]>().toEqualTypeOf<{
    story_id: string;
  }>();
});
