import type { ConversationType } from "@reintersect/database/browser";
import type { CodingReviewScope } from "@reintersect/effect/codingReview";
import type {
  PublicLinkEntry,
  PublicLinkKind,
  PublicLinkListKind,
} from "@reintersect/effect/publicLinks";
import type { CircleView, NotificationAnalyticsType } from "@reintersect/effect/schema";
import type { FilePreviewKind } from "@reintersect/effect/types/filePreviewKind";
import type { PinnedKind, TabBarSection, TabDestinationKey } from "@/lib/tabBar/types";
import { posthog } from "@/lib/posthog";

interface MobileAnalyticsContext {
  member_id: string;
  user_id: string;
  workspace_id: string;
}

const analyticsContext: { current: MobileAnalyticsContext | null } = { current: null };

export const setMobileAnalyticsContext = (context: MobileAnalyticsContext) => {
  analyticsContext.current = context;
};

export const clearMobileAnalyticsContext = () => {
  analyticsContext.current = null;
};

interface OnboardingStepEvent {
  flow: "owner" | "joiner";
  step: string;
  step_index: number;
}

export interface MobileAnalyticsEvents {
  domain_join_offer_shown: {
    target_workspace_id: string;
  };
  domain_join_offer_snoozed: {
    target_workspace_id: string;
  };
  domain_join_offer_accepted: {
    target_workspace_id: string;
  };
  agent_shared_conversation_opened: {
    conversation_id: string;
    share_kind: "member" | "circle";
    is_owner: boolean;
  };
  agent_activity_opened: {
    conversation_id: string;
    agent_kind: ConversationType;
    activity_surface: "activity" | "subagent";
    source: "menu" | "transcript" | "activity";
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
    source: "agent" | "card" | "picker";
  };
  agent_transport_error_shown: {
    conversation_id?: string;
    reason: "lost_connection" | "network" | "server";
  };
  post_create_failed: {
    target_circle_id: string;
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
  post_execute_submitted: {
    post_id: string;
    target_circle_id: string;
    conversation_id: string;
    model_id: string;
    model_provider: string;
    agent_kind: ConversationType;
    skipped_dialog: boolean;
    source: "actions_bar" | "dropdown" | "reply_menu" | "run_menu" | "nudge";
  };
  circle_core_facts_shown: {
    target_circle_id: string;
    line_count: number;
    kinds: string[];
  };
  circle_catch_up_shown: {
    target_circle_id: string;
    line_count: number;
    kinds: string[];
  };
  circle_catch_up_clicked: {
    target_circle_id: string;
    kind: string;
  };
  circle_catch_up_dismissed: {
    target_circle_id: string;
    line_count: number;
  };
  agent_message_reaction_selected: {
    action: "add" | "remove";
    conversation_id: string;
    message_id: string;
    emoji: string;
    source: "reaction_chip" | "reaction_picker";
  };
  app_streams_opened: {
    target_circle_id: string;
    stream_count: number;
    subscribed_count: number;
    unseen_count: number;
  };
  decision_viewed: {
    decision_id: string;
    post_id: string;
    target_circle_id: string;
    is_resolver: boolean;
    is_participant: boolean;
    decision_surface: "timeline" | "post";
  };
  granola_connect_step: {
    step: "key" | "folders" | "sync";
    outcome: "verified" | "rejected" | "linked" | "registered" | "plan" | "scope" | "skipped";
  };
  agent_memory_page_viewed: {
    scope: "personal" | "workspace" | "circle";
    target_circle_id?: string;
    has_profile: boolean;
    summary_kind?: "model" | "fallback";
  };
  search_agent_asked: {
    query_length: number;
    question_detected: boolean;
    search_mode: "instant" | "keyword" | "hybrid";
  };
  search_answer_shown: {
    query_length: number;
    search_surface: "palette";
    citation_count: number;
    memory_citation_count: number;
    conversation_citation_count: number;
    link_citation_count: number;
    latency_ms: number;
    model_provider: string;
    prompt_version: string;
  };
  search_answer_clicked: {
    citation_kind: "memory" | "decision" | "conversation" | "link";
    position: number;
    query_length: number;
    search_surface: "palette";
  };
  decision_request_submitted: {
    post_id: string;
    target_circle_id?: string;
    source:
      | "resolve_dialog"
      | "alt_click"
      | "post_dropdown"
      | "reply_and_resolve"
      | "reply_menu"
      | "update_dialog"
      | "retry"
      | "nudge";
    mode: "resolve" | "reply_and_resolve" | "update" | "retry";
    has_resolution_note: boolean;
    is_update: boolean;
  };
  video_played: {
    file_upload_id: string;
    video_surface: "post" | "reply" | "agent_chat" | "other";
    start_source: "controls" | "moment_chip" | "permalink" | "transcript";
    duration_ms: number | null;
  };
  video_transcript_opened: {
    file_upload_id: string;
    video_surface: "post" | "reply" | "agent_chat" | "other";
    cue_count: number;
  };
  video_moment_reaction_selected: {
    file_upload_id: string;
    emoji: string;
    action: "add" | "remove";
    source: "overlay_quick" | "overlay_picker" | "marker_panel";
  };
  video_moment_reply_started: {
    file_upload_id: string;
    post_id?: string;
    message_id?: string;
    target: "post_composer" | "thread_composer" | "chat_composer";
    time_ms: number;
    source: "overlay" | "transcript_quote" | "transcript_reply";
  };
  onboarding_step_viewed: OnboardingStepEvent;
  onboarding_step_completed: OnboardingStepEvent;
  onboarding_step_skipped: OnboardingStepEvent;
  onboarding_finish_later_clicked: OnboardingStepEvent;
  onboarding_completed: {
    flow: "owner" | "joiner";
    skipped_steps: number;
    total_steps: number;
  };
  similar_conversations_shown: {
    target_circle_id?: string;
    result_count: number;
    newly_shown_count: number;
    best_ranking_score: number;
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
  call_debrief_viewed: {
    call_id: string;
  };
  gif_inserted: {
    provider: "klipy";
  };
  reintersect_mention_inserted: {
    mention_surface: "conversation" | "reply" | "circle_chat" | "circle_chat_pane" | "dm";
    editing: boolean;
    method: "picked";
    model_ready: boolean;
  };
  agent_conversation_mention_share_gate_resolved: {
    conversation_count: number;
    decision: "shared" | "posted_without_sharing";
    share_surface: "reply";
  };
  import_archive_opened: {
    provider: "slack" | "discord";
    source: "circle_entry" | "post_marker" | "search";
  };
  call_join_requested: {
    post_id?: string;
    target_circle_id?: string;
    call_id: string;
    mode: "instant" | "scheduled";
    source:
      | "actions_bar"
      | "floating_header"
      | "calls_block"
      | "home"
      | "direct"
      | "dm_header"
      | "dm_ring"
      | "dm_chat"
      | "circle_chat";
    preview_skipped: boolean;
    mic_enabled: boolean;
    camera_enabled: boolean;
    participant_kind: "member" | "external";
  };
  call_join_failed: {
    call_id: string;
    participant_kind: "member" | "external";
    reason: "token" | "connect" | "network";
  };
  call_left: {
    call_id: string;
    participant_kind: "member" | "external";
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
  call_reconnect_finished: {
    call_id: string;
    outcome: "recovered" | "dropped";
    duration_ms: number;
  };
  call_panel_opened: {
    call_id: string;
    tab: "people";
    via: "control_bar";
  };
  post_reaction_selected: {
    post_id: string;
    target_circle_id?: string;
    emoji: string;
    action: "add" | "remove";
    source: TextReactionSource | "reaction_chip" | "reaction_picker";
    snap?: TextReactionSnap;
  };
  comment_reaction_selected: {
    comment_id: string;
    post_id?: string;
    target_circle_id?: string;
    emoji: string;
    action: "add" | "remove";
    source: TextReactionSource | "reaction_chip" | "reaction_picker";
    snap?: TextReactionSnap;
  };
  conversation_nudge_shown: ConversationNudgeEventProperties;
  conversation_nudge_clicked: ConversationNudgeEventProperties;
  conversation_nudge_dismissed: ConversationNudgeEventProperties;
  post_hint_shown: {
    post_id: string | null;
    reply_id: string;
    citation_count: number;
    hint_surface?: ReplyHintSurface;
  };
  post_hint_clicked: {
    post_id: string | null;
    reply_id: string;
    kind: "decision" | "memory";
    hint_surface?: ReplyHintSurface;
  };
  post_hint_dismissed: {
    post_id: string | null;
    reply_id: string;
    hint_surface?: ReplyHintSurface;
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
  decision_resource_clicked: {
    decision_id: string;
    post_id: string;
    provider: string;
    cited: boolean;
  };
  decision_resource_citations_viewed: {
    decision_id: string;
    post_id: string;
    provider: string;
    citation_count: number;
    statement_count: number;
  };
  empty_state_shown: {
    kind: "agents_new_conversation";
    continuity_count: number;
    starter_count: number;
  };
  agent_suggestion_clicked: AgentSuggestionEventProperties;
  agent_suggestion_dismissed: AgentSuggestionEventProperties;
  search_performed: {
    filter: "agent_conversations";
    query_length: number;
    result_count: number;
    search_mode: "instant" | "keyword" | "hybrid";
    search_surface: "agent_conversations";
  };
  custom_emoji_picked: {
    picked_from: "reaction" | "composer" | "status";
    source: "workspace" | "circle";
  };
  notification_opened: {
    notification_id: string;
    notification_type: NotificationAnalyticsType;
    channel: "notification_center";
  };
  referral_link_copied: {
    copied: "link" | "code";
  };
  public_link_dialog_opened: {
    link_kind: PublicLinkKind;
    entry: PublicLinkEntry;
    has_link: boolean;
  };
  public_link_copied: PublicLinkShareEventProperties;
  public_link_shared: PublicLinkShareEventProperties;
  circle_chat_view_opened: {
    target_circle_id: string;
    view: CircleView;
  };
  circle_chat_conversation_opened: {
    target_circle_id: string;
    from: CircleChatConversationSource;
  };
  circle_chat_focus_used: {
    target_circle_id: string;
    via: "label" | "tag" | "loop_strip";
  };
  circle_bookmark_opened: {
    target_circle_id: string;
    bookmark_id: string;
    bookmark_surface: "header" | "about";
  };
  circle_about_opened: {
    target_circle_id: string;
    from: "header" | "hover_card" | "url";
  };
  connect_invite_link_copied: {
    target_connection_id: string;
  };
  home_brief_shown: {
    away_hours: number;
    sentences: number;
    fallback: boolean;
  };
  activity_opened: {
    from: "tab_bar" | "home_needs_line" | "home_brief" | "push";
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
  tab_bar_item_moved: {
    item: TabDestinationKey | PinnedKind;
    from_section: TabBarSection;
    to_section: TabBarSection;
    from_position: number;
    to_position: number;
    via: "drag" | "accessibility";
  };
  conversation_text_copied: {
    source: "post" | "reply";
  };
  image_gallery_opened: {
    image_count: number;
    source: "circle_chat";
  };
  file_preview_opened: {
    kind: FilePreviewKind;
    source: "circle_chat";
    trigger: "click";
  };
  dm_context_panel_opened: {
    placement: "side" | "drawer";
  };
}

export type ReplyHintSurface = "post" | "chat" | "pane";

export type CircleChatConversationSource =
  | "label"
  | "tag"
  | "anchor"
  | "reply_line"
  | "message_action"
  | "conversations_list"
  | "pane_link"
  | "proactive"
  | "agreed_nudge"
  | "app_log";

export interface PublicLinkShareEventProperties {
  link_kind: PublicLinkListKind;
  target_link_id: string;
  link_surface: "dialog" | "settings_personal" | "settings_workspace";
}

export type TextReactionSource = "context_menu" | "text_card";

export type TextReactionSnap = "none" | "word" | "existing";

export type ConversationNudgeKind = "decide" | "execute";

export interface ConversationNudgeEventProperties {
  nudge: ConversationNudgeKind;
  post_id: string;
  target_circle_id: string;
  reply_count: number;
  top_commenter_count: number;
}

export interface AgentSuggestionEventProperties {
  source: "continuity" | "starter";
  position: number;
  starter_key?: string;
  category?: "discuss" | "decide" | "do" | "generic";
  conversation_id?: string;
  reason?: "running" | "failed" | "unreadReply" | "openPullRequest" | "openTodos" | "recent";
}

export const captureMobileEvent = <Name extends keyof MobileAnalyticsEvents>(
  name: Name,
  properties: MobileAnalyticsEvents[Name],
) => {
  try {
    posthog.capture(name, {
      ...properties,
      ...(analyticsContext.current ?? {}),
      product: "mobile",
      surface: "frontend",
    });
  } catch {
    return;
  }
};
