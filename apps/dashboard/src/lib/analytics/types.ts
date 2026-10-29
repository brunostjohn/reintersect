import type { ConversationType } from "@reintersect/database/browser";
import type { CodingReviewScope } from "@reintersect/effect/codingReview";
import type {
  PublicLinkEntry,
  PublicLinkKind,
  PublicLinkListKind,
} from "@reintersect/effect/publicLinks";
import type {
  ConnectChatProvider,
  ConnectorResourceProviderValue,
  ConnectPeerKind,
  NotificationAnalyticsType,
  NotificationChannel,
  ReferenceProviderSlug,
} from "@reintersect/effect/schema";
import type { EmbedProvider } from "@reintersect/effect/schema/embeds";
import type { FilePreviewKind } from "@reintersect/effect/types";
import type {
  PassportBand,
  PassportGraphSize,
  PassportNodeType,
  PassportStorySegment,
  PassportStorySource,
} from "@reintersect/passport-svelte";
import type { RecapSummaryKind } from "@reintersect/recap-svelte";
import type { AuthGuardRedirectTarget } from "$lib/components/authGuard/types";
import type { ChatImportProvider, ChatImportWizardStep } from "$lib/components/chatImport/types";
import type { CircleAboutSource } from "$lib/components/circleChat/pane/types";
import type { CircleChatView } from "$lib/components/circleChat/shell/types";
import type { SidebarSectionKey } from "$lib/preferences/types";
import type { SearchMode } from "$lib/search/types";
import type {
  AppUpdateProperties,
  AppUpdateSeverity,
  ZeroUpdateReasonType,
} from "$lib/updates/types";

export type AnalyticsPropertyValue =
  | string
  | number
  | boolean
  | null
  | Date
  | readonly AnalyticsPropertyValue[]
  | { readonly [key: string]: AnalyticsPropertyValue | undefined }
  | undefined;

export interface AnalyticsSpecialProperties {
  onboarding_flow_id?: string;
  $set?: Record<string, AnalyticsPropertyValue>;
  $set_once?: Record<string, AnalyticsPropertyValue>;
}

export type AgentAttachmentMediaCategory = "audio" | "document" | "image" | "other" | "video";

export type AgentAttachmentSource = "picker" | "drop" | "clipboard" | "long_text" | "screenshot";

export type SignInMethod = "email_otp" | "google";

export type ComposerEntrypoint =
  | "circle_post_box"
  | "circle_topbar"
  | "drafts_page"
  | "saved_draft"
  | "palette"
  | "agent_block"
  | "unknown";

export type ReactionAction = "add" | "remove";

export type ExecuteSource =
  | "actions_bar"
  | "dropdown"
  | "reply_menu"
  | "run_menu"
  | "nudge"
  | "call_request"
  | "call_item"
  | "proactive_triage"
  | "voice_memo_item"
  | "recap_item";

export type ReactionSource =
  | "reaction_chip"
  | "reaction_picker"
  | "selection_toolbar"
  | "context_menu"
  | "text_card";

export type TextReactionSnap = "none" | "word" | "existing";

export type MentionShareSurface = "post" | "reply" | "thread" | "agent";

export type ReintersectMentionSurface =
  | "conversation"
  | "reply"
  | "circle_chat"
  | "circle_chat_pane"
  | "dm";

export type SearchSurface = "palette" | "agent_conversations";

export type AgentActivitySurface = "activity" | "subagent";

export type AgentActivitySource = "menu" | "transcript" | "activity";

export type AgentPreviewSource = "agent" | "card" | "picker" | "menu";

export type AgentPreviewTabKind = "browser" | "app";

export type CircleBookmarkSurface = "sidebar" | "chips" | "about" | "header";

export type ReplyHintSurface = "post" | "chat" | "pane";

export type SearchFilter =
  | "everything"
  | "conversations"
  | "people"
  | "circles"
  | "decisions"
  | "stories"
  | "files"
  | "calls"
  | "links"
  | "agent_chats"
  | "agent_conversations";

export type SearchPaletteEntrypoint = "keyboard_shortcut" | "sidebar" | "top_bar" | "app_shortcut";

export type SidebarSectionMoveVia = "drag" | "menu" | "keyboard";

export type SidebarResizeVia = "drag" | "keyboard" | "reset";

export type AuthGuardRedirectReason =
  | "no_user"
  | "onboarding_incomplete"
  | "domain_join_offer"
  | "no_member"
  | "no_organization"
  | "no_subscription";

export type EmptyStateKind =
  | "agents_new_conversation"
  | "app_stream_conversations"
  | "app_streams"
  | "circles_sidebar"
  | "connections"
  | "message_board"
  | "search_results";

export type AgentSuggestionSource = "continuity" | "starter";

export type AgentSuggestionReason =
  | "running"
  | "failed"
  | "unreadReply"
  | "openPullRequest"
  | "openTodos"
  | "recent";

export type AgentStarterCategory = "discuss" | "decide" | "do" | "generic";

export interface AgentSuggestionProperties {
  source: AgentSuggestionSource;
  position: number;
  starter_key?: string;
  category?: AgentStarterCategory;
  conversation_id?: string;
  reason?: AgentSuggestionReason;
}

export type AgentMemoryScope = "personal" | "circle" | "workspace";

export type AgentMemorySummaryKind = "model" | "fallback";

export type AppSurface = "web" | "pwa" | "desktop";

export type FavoriteTargetKind = "team" | "person" | "conversation";

export type FavoriteMoveMethod = "drag" | "menu";

export interface FavoriteEventProperties {
  target_kind: FavoriteTargetKind;
  target_id: string;
  favorite_count: number;
}

export interface OnboardingStepEventProperties {
  step: string;
  flow: "owner" | "joiner";
  step_index: number;
}

export interface OnboardingToolEventProperties {
  tool: string;
  kind: "integration" | "connector";
  scope: "workspace" | "member";
}

export type ChatImportEntry = "onboarding" | "settings";

export type SlackExportDeferEntry = "handoff";

export type SlackExportUploadFailureReason =
  | "not_zip"
  | "empty"
  | "too_large"
  | "reserve"
  | "upload"
  | "complete";

export type ChatArchiveOpenSource =
  | "circle_entry"
  | "post_marker"
  | "home_card"
  | "settings"
  | "search";

export type ConversationNudgeKind = "decide" | "execute";

export interface ConversationNudgeEventProperties {
  nudge: ConversationNudgeKind;
  post_id: string;
  target_circle_id: string;
  reply_count: number;
  top_commenter_count: number;
  blocked_reason?: "none" | "stale" | "missingForModel" | "missingForAgent";
}

export type CallParticipantKind = "member" | "guest" | "external" | "voice";

export type CallControlVia = "control_bar" | "shortcut";

export type ReferenceDisplay = "link" | "chip" | "block";

export type VideoSurface = "post" | "reply" | "agent_chat" | "other";

export type VideoUploadEditorSurface = "posts" | "comments" | "messages" | "unknown";

export type VideoUploadFailureCategory =
  | "create_rejected"
  | "network"
  | "upload_rejected"
  | "complete_failed"
  | "unknown";

export type VideoUploadSizeBucket = "lt_100mb" | "lt_500mb" | "lt_1gb" | "lt_2gb";

export type VoiceMemoDurationBucket = "lt_3s" | "3s_10s" | "10s_1m" | "1m_5m" | "gte_5m";

export type VoiceMemoCancelReason = "esc" | "button" | "permission" | "navigation";

export interface FrontendAnalyticsEventProperties {
  gif_inserted: { provider: "klipy" };
  image_link_paste_completed: {
    source: "direct" | "giphy" | "tenor" | "klipy";
    result: "inserted" | "fallback";
  };
  external_reference_inserted: {
    provider: ReferenceProviderSlug;
    source: "paste_url" | "paste_identifier" | "paste_recap" | "search" | "resource_ledger";
    display: ReferenceDisplay;
    method?: "keyboard" | "pointer" | "typing" | "away" | "escape" | "outside" | "typed_through";
    embed?: EmbedProvider;
  };
  reference_display_changed: {
    provider: ReferenceProviderSlug;
    from: ReferenceDisplay;
    to: ReferenceDisplay;
    embed?: EmbedProvider;
  };
  reference_embed_played: {
    embed: EmbedProvider;
  };
  reference_preview_opened: {
    provider: ReferenceProviderSlug;
    opened_from: "chip" | "link_mark" | "cite" | "web_search" | "ledger" | "answer";
  };
  sign_in_session_failed: {
    method: SignInMethod;
    reason: "missing_session" | "session_error";
  };
  image_gallery_opened: {
    image_count: number;
    source: "read_only" | "editor" | "agent_chat" | "circle_chat";
  };
  image_gallery_navigated: {
    image_count: number;
    source: "read_only" | "editor" | "agent_chat" | "circle_chat";
  };
  image_gallery_zoomed: {
    source: "read_only" | "editor" | "agent_chat" | "circle_chat";
  };
  image_gallery_failed: {
    source: "read_only" | "editor" | "agent_chat" | "circle_chat";
    reason: "viewer_load" | "image_load" | "download";
  };
  post_reply_target_changed: {
    post_id: string;
    target: "post" | "thread";
    has_draft: boolean;
  };
  post_reply_composer_expanded: {
    post_id: string;
  };
  post_reply_edit_requested: {
    post_id: string;
  };
  post_thread_follow_requested: {
    post_id: string;
    source: "reply" | "target_pill" | "scroll_return";
  };
  post_sent_reply_reveal_offered: {
    post_id: string;
    reply_id: string;
  };
  post_sent_reply_reveal_requested: {
    post_id: string;
    reply_id: string;
  };
  file_preview_opened: {
    kind: FilePreviewKind;
    source: "read_only" | "editor" | "agent_chat" | "circle_chat";
    trigger: "auto" | "click" | "citation" | "deep_link";
  };
  file_preview_failed: {
    kind: FilePreviewKind;
    source: "read_only" | "editor" | "agent_chat" | "circle_chat";
    reason: "fetch" | "decode" | "render" | "library_load" | "worker" | "download";
  };
  video_played: {
    file_upload_id: string;
    video_surface: VideoSurface;
    start_source: "controls" | "moment_chip" | "permalink" | "transcript";
    duration_ms: number | null;
  };
  video_moment_reply_started: {
    file_upload_id: string;
    post_id?: string;
    target: "post_composer" | "thread_composer" | "chat_composer";
    time_ms: number;
    source: "overlay" | "transcript_quote" | "transcript_reply";
  };
  video_moment_reaction_selected: {
    file_upload_id: string;
    emoji: string;
    action: ReactionAction;
    source: "overlay_quick" | "overlay_picker" | "marker_panel";
  };
  video_transcript_opened: {
    file_upload_id: string;
    video_surface: VideoSurface;
    cue_count: number;
  };
  voice_memo_recording_cancelled: {
    duration_bucket: VoiceMemoDurationBucket;
    reason: VoiceMemoCancelReason;
  };
  video_upload_failed: {
    editor_surface: VideoUploadEditorSurface;
    failure_category: VideoUploadFailureCategory;
    retryable: boolean;
    size_bucket: VideoUploadSizeBucket;
  };
  post_navigation_requested: {
    post_id: string;
    destination: "previous" | "next" | "reply" | "top";
  };
  unread_reply_navigation_requested: {
    post_id: string;
    reply_id: string;
    direction: "above" | "below" | "first";
    unread_count: number;
  };
  agent_message_send_failed: {
    conversation_id: string;
    message_id: string;
    stage: "attachments" | "submission";
    send_kind: "start" | "queue" | "steer";
    agent_kind: ConversationType;
    elapsed_ms: number;
  };
  agent_transport_error_shown: {
    conversation_id?: string;
    reason: "lost_connection" | "network" | "server";
  };
  agent_attachment_added: {
    conversation_id: string;
    source: AgentAttachmentSource;
    attachment_count: number;
    total_bytes: number;
    media_categories: readonly AgentAttachmentMediaCategory[];
  };
  agent_attachment_upload_failed: {
    conversation_id: string;
    source: AgentAttachmentSource;
    media_category: AgentAttachmentMediaCategory;
    retryable: boolean;
    failure_category: "cancelled" | "network" | "rejected" | "storage" | "unknown";
  };
  app_opened: {
    app_surface: AppSurface;
  };
  app_streams_opened: {
    target_circle_id: string;
    stream_count: number;
    subscribed_count: number;
    unseen_count: number;
  };
  auth_guard_redirected: {
    reason: AuthGuardRedirectReason;
    target_route: AuthGuardRedirectTarget;
  };
  composer_opened: {
    entrypoint: ComposerEntrypoint;
    target_circle_id?: string;
  };
  composer_abandoned: {
    target_circle_id?: string;
  };
  post_create_failed: {
    target_circle_id?: string;
  };
  empty_state_shown: {
    kind: EmptyStateKind;
    filter?: SearchFilter;
    is_admin?: boolean;
    query_length?: number;
    continuity_count?: number;
    starter_count?: number;
  };
  agent_suggestion_clicked: AgentSuggestionProperties;
  agent_suggestion_dismissed: AgentSuggestionProperties;
  agent_memory_page_viewed: {
    scope: AgentMemoryScope;
    target_circle_id?: string;
    has_profile: boolean;
    summary_kind?: AgentMemorySummaryKind;
  };
  circle_chat_view_opened: {
    target_circle_id: string;
    view: CircleChatView;
  };
  circle_about_opened: {
    target_circle_id: string;
    from: CircleAboutSource;
  };
  circle_chat_focus_used: {
    target_circle_id: string;
    via: "label" | "tag" | "loop_strip";
  };
  circle_conversations_display_changed: {
    target_circle_id: string;
    display: "list" | "table" | "board";
  };
  circle_chat_conversation_opened: {
    target_circle_id: string;
    from:
      | "label"
      | "tag"
      | "anchor"
      | "reply_line"
      | "message_action"
      | "conversations_list"
      | "recent_rail"
      | "pane_link"
      | "proactive"
      | "agreed_nudge"
      | "app_log"
      | "voice_memo_topic";
  };
  circle_catch_up_shown: {
    target_circle_id: string;
    line_count: number;
    kinds: readonly string[];
  };
  circle_catch_up_clicked: {
    target_circle_id: string;
    kind: string;
    source: "conversation" | "call";
  };
  circle_catch_up_dismissed: {
    target_circle_id: string;
    line_count: number;
  };
  circle_bookmark_opened: {
    target_circle_id: string;
    bookmark_id: string;
    bookmark_surface: CircleBookmarkSurface;
  };
  circle_core_facts_shown: {
    target_circle_id: string;
    line_count: number;
    kinds: readonly string[];
  };
  mention_memory_facts_shown: {
    entity_kind: "member" | "circle";
    fact_count: number;
  };
  agent_conversation_mention_inserted: Record<string, never>;
  agent_conversation_mention_share_gate_resolved: {
    conversation_count: number;
    decision: "shared" | "posted_without_sharing";
    share_surface: MentionShareSurface;
  };
  reintersect_mention_inserted: {
    mention_surface: ReintersectMentionSurface;
    editing: boolean;
    model_ready: boolean;
    method: "picked" | "typed";
  };
  error_boundary_shown: {
    failure_category: "render";
  };
  past_due_banner_shown: {
    is_admin_or_owner: boolean;
    location: "sidebar";
  };
  post_reaction_selected: {
    post_id: string;
    target_circle_id?: string;
    emoji: string;
    action: ReactionAction;
    source: ReactionSource;
    snap?: TextReactionSnap;
  };
  post_execute_submitted: {
    post_id: string;
    target_circle_id: string;
    conversation_id: string;
    model_id: string;
    model_provider: string;
    agent_kind: ConversationType;
    skipped_dialog: boolean;
    source: ExecuteSource;
    call_id?: string;
    voice_memo_id?: string;
  };
  conversation_text_copied: {
    source: "post" | "reply";
  };
  post_resources_shown: {
    post_id: string;
    linked_count: number;
    related_count: number;
    mention_count: number;
    related_post_count: number;
  };
  post_resource_clicked: {
    post_id: string;
    group: "linked" | "related";
    provider: string;
  };
  post_link_inserted: {
    kind: "post" | "agent_conversation";
    source: "resource_ledger" | "agent_runs";
  };
  post_hint_shown: {
    post_id: string | null;
    reply_id: string;
    citation_count: number;
    hint_surface: ReplyHintSurface;
  };
  post_hint_clicked: {
    post_id: string | null;
    reply_id: string;
    kind: "decision" | "memory";
    hint_surface: ReplyHintSurface;
  };
  post_hint_dismissed: {
    post_id: string | null;
    reply_id: string;
    hint_surface: ReplyHintSurface;
  };
  comment_reaction_selected: {
    comment_id: string;
    post_id?: string;
    target_circle_id?: string;
    emoji: string;
    action: ReactionAction;
    source: ReactionSource;
    snap?: TextReactionSnap;
  };
  custom_emoji_picked: {
    picked_from: "reaction" | "composer" | "status";
    source: "workspace" | "circle";
  };
  agent_message_reaction_selected: {
    conversation_id: string;
    message_id: string;
    emoji: string;
    action: ReactionAction;
    source: ReactionSource;
  };
  search_performed: {
    query_length: number;
    filter: SearchFilter;
    result_count: number;
    search_mode: SearchMode;
    search_surface: SearchSurface;
  };
  search_palette_opened: {
    entrypoint: SearchPaletteEntrypoint;
    palette_category: SearchFilter;
  };
  search_agent_asked: {
    query_length: number;
    question_detected: boolean;
    search_mode: SearchMode;
  };
  search_answer_shown: {
    query_length: number;
    search_surface: SearchSurface;
    citation_count: number;
    memory_citation_count: number;
    conversation_citation_count: number;
    call_citation_count: number;
    link_citation_count: number;
    latency_ms: number;
    model_provider: string;
    prompt_version: string;
  };
  search_answer_clicked: {
    citation_kind: "memory" | "conversation" | "decision" | "call" | "link";
    position: number;
    query_length: number;
    search_surface: SearchSurface;
  };
  similar_conversations_shown: {
    target_circle_id?: string;
    result_count: number;
    newly_shown_count: number;
    best_ranking_score: number;
  };
  similar_conversations_search_outcome: {
    target_circle_id?: string;
    outcome: "failed" | "no_results" | "not_run" | "pending" | "results";
    post_id: string;
    query_count: number;
    result_count: number;
  };
  similar_conversation_opened: {
    target_circle_id?: string;
    rank: number;
    ranking_score: number;
    result_count: number;
    weighted_ranking_score?: number;
  };
  before_post_shown: {
    target_circle_id?: string;
    decision_count: number;
    owner_count: number;
  };
  before_post_clicked: {
    target_circle_id?: string;
    kind: "decision" | "owner";
  };
  before_post_dismissed: {
    target_circle_id?: string;
    section: "decisions" | "owners";
    decision_count: number;
    owner_count: number;
  };
  granola_connect_step: {
    step: "key" | "folders" | "sync";
    outcome: "verified" | "rejected" | "linked" | "registered" | "plan" | "scope" | "skipped";
  };
  zero_closed_shown: {
    connection_state: "closed";
  };
  zero_error_shown: {
    connection_state: "error" | "needs-auth";
  };
  zero_offline_shown: {
    connection_state: "disconnected";
  };
  app_update_prompted: {
    severity: AppUpdateSeverity;
    sw_waiting: boolean;
    kit_updated: boolean;
    zero_reason?: ZeroUpdateReasonType;
  };
  app_update_applied: AppUpdateProperties;
  app_update_failed: {
    reason: "install-failed" | "timeout";
  };
  zero_update_needed: {
    reason: ZeroUpdateReasonType;
  };
  zero_client_rotated: {
    rotation_count: number;
  };
  app_startup_revealed: {
    reason: "ready" | "timeout" | "offline";
    duration_ms: number;
  };
  onboarding_step_viewed: OnboardingStepEventProperties;
  onboarding_step_completed: OnboardingStepEventProperties;
  onboarding_step_skipped: OnboardingStepEventProperties;
  setup_checklist_item_clicked: {
    item: string;
  };
  setup_checklist_dismissed: {
    open_items: number;
  };
  setup_checklist_item_skipped: {
    item: string;
  };
  setup_checklist_restored: {
    source: "user_menu";
  };
  onboarding_back_clicked: OnboardingStepEventProperties;
  onboarding_finish_later_clicked: OnboardingStepEventProperties;
  onboarding_completed: {
    flow: "owner" | "joiner";
    skipped_steps: number;
    total_steps: number;
  };
  onboarding_domain_claimed: {
    auto_join: boolean;
  };
  onboarding_domain_claim_failed: {
    reason: "public" | "claimed" | "invalid" | "unclaimed" | "unknown";
  };
  onboarding_invites_sent: {
    count: number;
    failed: number;
  };
  onboarding_tool_connect_clicked: OnboardingToolEventProperties;
  onboarding_tool_connected: OnboardingToolEventProperties;
  onboarding_tool_connect_failed: OnboardingToolEventProperties & {
    reason: "begin" | "failed" | "timeout";
  };
  onboarding_browse_connectors_clicked: {
    scope: "workspace" | "member";
  };
  onboarding_github_repositories_shown: {
    count: number;
  };
  onboarding_github_repo_setup_clicked: {
    repository_id: string;
  };
  onboarding_plan_provider_selected: {
    provider: string;
  };
  onboarding_plan_connected: {
    provider: string;
  };
  setup_checklist_shown: {
    checklist_surface: "home" | "sidebar";
    open_items: number;
  };
  domain_join_offer_shown: {
    target_workspace_id: string;
  };
  domain_join_offer_accepted: {
    target_workspace_id: string;
  };
  domain_join_offer_snoozed: {
    target_workspace_id: string;
  };
  decision_request_submitted: {
    post_id: string;
    target_circle_id?: string;
    source: DecisionSource;
    mode: DecisionMode;
    has_resolution_note: boolean;
    is_update: boolean;
  };
  decision_request_blocked: {
    post_id: string;
    source: DecisionSource;
  };
  conversation_nudge_shown: ConversationNudgeEventProperties;
  conversation_nudge_clicked: ConversationNudgeEventProperties;
  conversation_nudge_dismissed: ConversationNudgeEventProperties;
  decision_viewed: {
    decision_id: string;
    post_id: string;
    target_circle_id?: string;
    is_resolver: boolean;
    is_participant: boolean;
    decision_surface: "post" | "timeline";
  };
  call_join_requested: {
    post_id?: string;
    target_circle_id?: string;
    call_id: string;
    mode: "instant" | "scheduled";
    source:
      | "actions_bar"
      | "floating_header"
      | "dropdown"
      | "calls_block"
      | "guest_link"
      | "direct"
      | "home"
      | "connected_card"
      | "circle_chat"
      | "dm_header"
      | "dm_ring"
      | "dm_chat"
      | "activity";
    preview_skipped: boolean;
    mic_enabled: boolean;
    camera_enabled: boolean;
    participant_kind: CallParticipantKind;
  };
  call_join_failed: {
    call_id: string;
    participant_kind: CallParticipantKind;
    reason: "media_permission" | "token" | "connect" | "network" | "unsupported_browser";
  };
  call_left: {
    call_id: string;
    participant_kind: CallParticipantKind;
    duration_seconds: number;
    left_via:
      | "button"
      | "navigation"
      | "unload"
      | "removed"
      | "ended_by_host"
      | "ended_as_last_member"
      | "connection_lost";
  };
  call_screen_share_toggled: {
    call_id: string;
    enabled: boolean;
    via: CallControlVia;
  };
  call_panel_opened: {
    call_id: string;
    tab: "chat" | "people" | "context";
    via: CallControlVia;
  };
  call_context_shown: {
    call_id: string;
    settled_count: number;
    owner_count: number;
    open_count: number;
    has_last_call: boolean;
  };
  call_context_clicked: {
    call_id: string;
    kind:
      | "decision"
      | "owner"
      | "commitment"
      | "last_call"
      | "action_item"
      | "agenda_question"
      | "agenda_promise"
      | "agenda_point";
  };
  call_link_copied: {
    call_id: string;
    post_id: string;
    source: "menu" | "card";
  };
  call_summary_opened: {
    call_id: string;
    target_call_mirror_id?: string;
    post_id: string;
    target_circle_id: string;
    source: "card" | "timeline" | "notification" | "citation" | "search" | "share";
  };
  call_recap_filtered: {
    call_id: string;
    target_call_mirror_id?: string;
    kind: RecapSummaryKind;
    recap_surface: "member" | "guest" | "share";
  };
  call_recap_panel_opened: {
    call_id: string;
    view: "transcript" | "chat";
    via: "button" | "timestamp" | "permalink";
    recap_surface: "member";
  };
  call_schedule_failed: {
    post_id: string;
    target_circle_id: string;
    reason: "past_time" | "missing_time" | "mutation";
  };
  call_audio_unblocked: {
    call_id: string;
  };
  call_reconnect_finished: {
    call_id: string;
    outcome: "recovered" | "dropped";
    duration_ms: number;
  };
  call_lobby_waited: {
    call_id: string;
    wait_seconds: number;
    outcome: "joined" | "abandoned" | "ended";
  };
  call_rewind_opened: {
    call_id: string;
    viewer: CallParticipantKind;
  };
  call_captions_toggled: {
    call_id: string;
    on: boolean;
    viewer: CallParticipantKind;
  };
  call_echo_opened: {
    call_id: string;
    kind:
      | "decision"
      | "commitment"
      | "pastCall"
      | "kept"
      | "missing"
      | "guest"
      | "request"
      | "figure"
      | "consistency";
  };
  call_person_card_opened: {
    call_id: string;
    kind: "member" | "guest";
  };
  call_relationship_shown: {
    relationship_surface: "schedule" | "doorway";
    line_count: number;
    overdue: boolean;
  };
  call_record_opened: {
    call_id: string;
    via: "key" | "menu";
  };
  call_stepped_out: {
    call_id: string;
    minutes: number;
  };
  call_returned: {
    call_id: string;
    away_seconds: number;
  };
  call_catch_up_shown: {
    call_id: string;
    catch_up_surface: "doorway" | "stage";
    line_count: number;
  };
  call_catch_up_opened: {
    call_id: string;
    kind: "note" | "action" | "ask" | "agreement";
  };
  call_nudge_requested: {
    call_id: string;
  };
  call_related_opened: {
    call_id: string;
    kind: "decision" | "commitment" | "conversation" | "reply" | "call";
  };
  call_popped_out: {
    call_id: string;
    via: "sidebar";
    picture_in_picture: "document" | "video" | "none";
  };
  call_debrief_viewed: {
    call_id: string;
  };
  call_debrief_source_opened: {
    call_id: string;
    kind: "transcript" | "call" | "conversation" | "decision" | "connector";
  };
  call_followup_requested: {
    call_id: string;
  };
  call_decision_requested: {
    call_id: string;
    mode: "make" | "update";
  };
  decision_resource_citations_viewed: {
    decision_id: string;
    post_id: string;
    provider: ConnectorResourceProviderValue;
    citation_count: number;
    statement_count: number;
  };
  decision_resource_statement_viewed: {
    decision_id: string;
    post_id: string;
    provider: ConnectorResourceProviderValue;
  };
  decision_resource_clicked: {
    decision_id: string;
    post_id: string;
    provider: string;
    cited: boolean;
  };
  agent_activity_opened: {
    conversation_id: string;
    agent_kind: ConversationType;
    activity_surface: AgentActivitySurface;
    source: AgentActivitySource;
  };
  agent_review_opened: {
    conversation_id: string;
    agent_kind: ConversationType;
  };
  agent_review_comment_added: {
    conversation_id: string;
    agent_kind: ConversationType;
    review_scope: CodingReviewScope;
    line_side: "additions" | "deletions";
    line_count: number;
    sandbox_asleep: boolean;
  };
  agent_review_comments_sent: {
    conversation_id: string;
    agent_kind: ConversationType;
    comment_count: number;
  };
  agent_preview_tab_opened: {
    conversation_id: string;
    agent_kind: ConversationType;
    tab_kind: AgentPreviewTabKind;
    source: AgentPreviewSource;
  };
  agent_shared_conversation_opened: {
    conversation_id: string;
    share_kind: "member" | "circle";
    is_owner: boolean;
  };
  circle_agent_chat_card_opened: {
    conversation_id: string;
  };
  agent_coding_pull_request_link_clicked: {
    conversation_id: string;
    pull_request_number: number;
  };
  repository_card_shown: {
    repository_id: string;
    fact_count: number;
    has_narrative: boolean;
  };
  invite_link_opened: {
    is_signed_in: boolean;
  };
  activity_opened: {
    from: "sidebar" | "home_needs_line" | "home_caught_up" | "home_brief" | "push" | "keyboard";
  };
  dm_context_panel_opened: {
    placement: "side" | "drawer";
  };
  home_brief_shown: {
    away_hours: number;
    sentences: number;
    fallback: boolean;
  };
  notification_toast_presented: {
    notification_id: string;
    notification_type: NotificationAnalyticsType;
    push_subscribed: boolean;
  };
  notification_opened: {
    notification_id: string;
    notification_type: NotificationAnalyticsType;
    channel: NotificationChannel;
    conversation_id?: string;
    post_id?: string;
  };
  sidebar_activity_navigation_requested: {
    direction: "above" | "below";
    strength: "unread" | "ambient";
  };
  sidebar_section_toggled: {
    section: SidebarSectionKey;
    collapsed: boolean;
  };
  sidebar_active_toggled: {
    hidden: boolean;
  };
  circles_bulk_action: {
    action: "mute" | "mark_read" | "leave";
    count: number;
  };
  people_bulk_action: {
    action: "mute" | "unmute" | "mark_read";
    count: number;
  };
  circle_create_redirected: {
    target_circle_id: string;
  };
  sidebar_section_moved: {
    section: SidebarSectionKey;
    from_position: number;
    to_position: number;
    via: SidebarSectionMoveVia;
  };
  sidebar_resized: {
    width: number;
    via: SidebarResizeVia;
  };
  import_step_viewed: {
    provider: ChatImportProvider;
    step: ChatImportWizardStep;
    entry: ChatImportEntry;
  };
  import_export_deferred: {
    provider: ChatImportProvider;
    entry: SlackExportDeferEntry;
  };
  import_export_upload_failed: {
    provider: ChatImportProvider;
    reason: SlackExportUploadFailureReason;
    part_count: number;
  };
  import_archive_opened: {
    provider: ChatImportProvider;
    source: ChatArchiveOpenSource;
  };
  connect_invite_link_copied: {
    target_connection_id: string;
  };
  connect_join_opened: {
    target_connection_id: string;
    path: ConnectJoinSurface;
    provider: ConnectChatProvider;
  };
  connect_join_path_chosen: {
    target_connection_id: string;
    path: "reintersect";
  };
  connect_roster_mention_picked: {
    provider: ConnectPeerKind;
    target_peer_id: string;
    target_kind: "person" | "app" | "group";
  };
  referral_link_copied: {
    copied: "link" | "code";
  };
  public_link_dialog_opened: {
    link_kind: PublicLinkKind;
    entry: PublicLinkEntry;
    has_link: boolean;
  };
  public_link_copied: {
    link_kind: PublicLinkListKind;
    target_link_id: string;
    link_surface: "dialog" | "settings_personal" | "settings_workspace";
  };
  public_link_embed_copied: {
    link_kind: PublicLinkKind;
    target_link_id: string;
  };
  passport_story_started: {
    source: PassportStorySource;
    chapter_count: number;
    graph_size: PassportGraphSize;
  };
  passport_story_completed: {
    ended_by: "finished" | "skipped";
    last_segment: PassportStorySegment;
    duration_ms: number;
  };
  passport_map_focused: {
    node_type: PassportNodeType;
    band: PassportBand;
    via: "pointer" | "keyboard" | "card";
    focus_ordinal: number;
  };
  stories_view_changed: {
    view: "timeline" | "list";
  };
  stories_timeline_zoomed: {
    zoom: "twoWeeks" | "month" | "quarter" | "year" | "custom";
    span_days: number;
  };
  story_opened: {
    story_id: string;
    from: "list" | "timeline" | "pane" | "reference" | "brief" | "search";
  };
  story_context_opened: {
    story_id: string;
    via: "tab" | "link";
  };
  story_citation_opened: {
    story_id: string;
    source_kinds: ReadonlyArray<
      | "message"
      | "reply"
      | "chatMessage"
      | "dmMessage"
      | "decision"
      | "call"
      | "agentMessage"
      | "conversation"
      | "codingSession"
      | "resource"
    >;
  };
}

export type ConnectJoinSurface = "picker";

export type DecisionSource =
  | "resolve_dialog"
  | "alt_click"
  | "post_dropdown"
  | "reply_and_resolve"
  | "reply_menu"
  | "update_dialog"
  | "retry"
  | "nudge"
  | "call_recap";

export type DecisionMode = "resolve" | "reply_and_resolve" | "update" | "retry";

export type FrontendAnalyticsEvent = keyof FrontendAnalyticsEventProperties;

export type FrontendAnalyticsProperties<E extends FrontendAnalyticsEvent> =
  FrontendAnalyticsEventProperties[E] & AnalyticsSpecialProperties;

type RequiredKeys<T> = {
  [K in keyof T]-?: Record<string, never> extends Pick<T, K> ? never : K;
}[keyof T];

export type CaptureArgs<E extends FrontendAnalyticsEvent> =
  RequiredKeys<FrontendAnalyticsEventProperties[E]> extends never
    ? [properties?: FrontendAnalyticsProperties<E>]
    : [properties: FrontendAnalyticsProperties<E>];

export interface FrontendAnalyticsContext {
  userId?: string;
  workspaceId?: string;
  memberId?: string;
}

export type NormalizedAnalyticsValue =
  | string
  | number
  | boolean
  | null
  | NormalizedAnalyticsValue[]
  | { [key: string]: NormalizedAnalyticsValue };
