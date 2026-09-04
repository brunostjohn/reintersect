import type { SidebarSectionKey } from "$lib/preferences/types";
import type { AppUpdateSeverity, AppUpdateTrigger, ZeroUpdateReasonType } from "$lib/updates/types";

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
  $set?: Record<string, AnalyticsPropertyValue>;
  $set_once?: Record<string, AnalyticsPropertyValue>;
}

export type AgentAttachmentMediaCategory = "audio" | "document" | "image" | "other" | "video";

export type AgentAttachmentSource = "picker" | "drop" | "clipboard" | "long_text" | "screenshot";

export type ComposerEntrypoint =
  | "app_shortcut"
  | "keyboard_shortcut"
  | "home_post_box"
  | "circle_post_box"
  | "circle_topbar"
  | "drafts_page"
  | "saved_draft"
  | "sidebar"
  | "unknown";

export type ReactionAction = "add" | "remove";

export type ExecuteSource = "actions_bar" | "dropdown" | "reply_menu" | "run_menu" | "nudge";

export type ReactionSource = "reaction_chip" | "reaction_picker";

export type SearchFilter = "everything" | "conversations" | "people" | "circles";

export type AuthGuardRedirectReason =
  | "no_user"
  | "onboarding_incomplete"
  | "domain_join_offer"
  | "no_member"
  | "no_organization"
  | "no_subscription";

export type EmptyStateKind =
  | "agents_new_conversation"
  | "circles_sidebar"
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

export type ConversationNudgeKind = "decide" | "execute";

export interface ConversationNudgeEventProperties {
  nudge: ConversationNudgeKind;
  post_id: string;
  circle_id: string;
  reply_count: number;
  top_commenter_count: number;
  blocked_reason?: "none" | "stale" | "missingForModel";
}

export interface FrontendAnalyticsEventProperties {
  agent_message_send_failed: {
    conversation_id: string;
    message_id: string;
    stage: "attachments" | "submission";
    send_kind: "start" | "queue" | "steer";
    elapsed_ms: number;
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
    surface: AppSurface;
  };
  auth_guard_redirected: {
    reason: AuthGuardRedirectReason;
    target_path: string;
    source_path?: string;
  };
  composer_opened: {
    entrypoint: ComposerEntrypoint;
    circle_id?: string;
  };
  composer_abandoned: {
    circle_id?: string;
  };
  post_create_failed: {
    circle_id?: string;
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
  error_boundary_shown: {
    error_message?: string;
    error_name: string;
    route?: string;
  };
  past_due_banner_shown: {
    is_admin_or_owner: boolean;
    location: "sidebar";
  };
  post_reaction_selected: {
    post_id: string;
    circle_id?: string;
    emoji: string;
    action: ReactionAction;
    source: ReactionSource;
  };
  post_execute_started: {
    post_id: string;
    circle_id: string;
    conversation_id: string;
    model_id: string;
    model_provider: string;
    skipped_dialog: boolean;
    source: ExecuteSource;
  };
  comment_reaction_selected: {
    comment_id: string;
    post_id?: string;
    circle_id?: string;
    emoji: string;
    action: ReactionAction;
    source: ReactionSource;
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
  };
  similar_conversations_shown: {
    circle_id?: string;
    result_count: number;
    results: readonly {
      post_id: string;
      post_circle_id: string;
      rank: number;
      ranking_score: number;
      weighted_ranking_score?: number;
    }[];
  };
  similar_conversations_search_outcome: {
    circle_id?: string;
    outcome: "failed" | "no_results" | "not_run" | "pending" | "results";
    post_id: string;
    query_count: number;
    result_count: number;
  };
  similar_conversation_opened: {
    circle_id?: string;
    post_id: string;
    post_circle_id: string;
    rank: number;
    ranking_score: number;
    result_count: number;
    weighted_ranking_score?: number;
  };
  zero_closed_shown: {
    connection_state: "closed";
    reason?: string;
  };
  zero_error_shown: {
    connection_state: "error" | "needs-auth";
    reason?: string;
  };
  zero_offline_shown: {
    connection_state: "disconnected";
    reason?: string;
  };
  app_update_prompted: {
    severity: AppUpdateSeverity;
    sw_waiting: boolean;
    kit_updated: boolean;
    zero_reason?: ZeroUpdateReasonType;
  };
  app_update_applied: {
    trigger: AppUpdateTrigger;
    severity: AppUpdateSeverity;
    sw_waiting: boolean;
    kit_updated: boolean;
    zero_reason?: ZeroUpdateReasonType;
  };
  zero_update_needed: {
    reason: ZeroUpdateReasonType;
  };
  zero_client_rotated: {
    rotation_count: number;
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
    reason: string;
  };
  onboarding_browse_connectors_clicked: {
    scope: "workspace" | "member";
  };
  onboarding_github_repositories_shown: {
    count: number;
  };
  onboarding_github_repo_setup_clicked: {
    repository: string;
  };
  onboarding_plan_provider_selected: {
    provider: string;
  };
  onboarding_plan_connected: {
    provider: string;
  };
  setup_checklist_shown: {
    surface: "home" | "sidebar";
    open_items: number;
  };
  setup_checklist_completed: {
    surface: "home" | "sidebar";
  };
  domain_join_offer_shown: {
    workspace_id: string;
  };
  domain_join_offer_accepted: {
    workspace_id: string;
  };
  domain_join_offer_snoozed: {
    workspace_id: string;
  };
  decision_requested: {
    post_id: string;
    circle_id?: string;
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
    circle_id?: string;
    is_resolver: boolean;
    is_participant: boolean;
  };
  agent_shared_conversation_opened: {
    conversation_id: string;
    share_kind: "member" | "circle";
    is_owner: boolean;
  };
  agent_coding_pull_request_link_clicked: {
    conversation_id: string;
    repository_full_name: string;
    pull_request_number: number;
  };
  invite_link_opened: {
    is_signed_in: boolean;
  };
  notification_opened: {
    notification_type?: string;
    channel: "in_app";
    conversation_id?: string;
    post_id?: string;
  };
  favorite_added: FavoriteEventProperties;
  favorite_removed: FavoriteEventProperties;
  favorite_moved: FavoriteEventProperties & {
    method: FavoriteMoveMethod;
    from_index: number;
    to_index: number;
  };
  sidebar_section_toggled: {
    section: SidebarSectionKey;
    collapsed: boolean;
  };
}

export type DecisionSource =
  | "resolve_dialog"
  | "alt_click"
  | "post_dropdown"
  | "reply_and_resolve"
  | "reply_menu"
  | "update_dialog"
  | "retry"
  | "nudge";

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
