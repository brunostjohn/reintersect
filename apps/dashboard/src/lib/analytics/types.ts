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

export type ExecuteSource = "actions_bar" | "dropdown" | "reply_menu" | "run_menu";

export type ReactionSource = "reaction_chip" | "reaction_picker";

export type SearchFilter = "everything" | "conversations" | "people" | "circles";

export type AuthGuardRedirectReason =
  | "no_user"
  | "onboarding_incomplete"
  | "no_member"
  | "no_organization"
  | "no_subscription";

export type EmptyStateKind = "circles_sidebar" | "message_board" | "search_results";

export interface FrontendAnalyticsEventProperties {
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
  };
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
}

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
