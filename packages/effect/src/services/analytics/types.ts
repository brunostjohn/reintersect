import type { Effect } from "effect";

export type AnalyticsPropertyValue =
  | string
  | number
  | boolean
  | null
  | Date
  | readonly AnalyticsPropertyValue[]
  | { readonly [key: string]: AnalyticsPropertyValue | undefined }
  | undefined;

export interface AnalyticsProperties {
  [key: string]: AnalyticsPropertyValue;
  $set?: Record<string, AnalyticsPropertyValue>;
  $set_once?: Record<string, AnalyticsPropertyValue>;
}

export interface AnalyticsSpecialProperties {
  $insert_id?: string;
  $set?: Record<string, AnalyticsPropertyValue>;
  $set_once?: Record<string, AnalyticsPropertyValue>;
}

export type AgentAttachmentMediaCategory = "audio" | "document" | "image" | "other" | "video";

export type AgentAttachmentSource =
  | "picker"
  | "drop"
  | "clipboard"
  | "long_text"
  | "screenshot"
  | "agent";

export interface BackendAnalyticsEventProperties {
  agent_attachment_upload_completed: {
    attachment_id: string;
    conversation_id: string;
    byte_size: number;
    media_category: AgentAttachmentMediaCategory;
    source: AgentAttachmentSource;
  };
  agent_message_sent_with_attachments: {
    conversation_id: string;
    user_message_id: string;
    attachment_count: number;
    total_bytes: number;
    sources: readonly AgentAttachmentSource[];
    image_count: number;
    document_count: number;
    audio_count: number;
    video_count: number;
    other_count: number;
  };
  agent_attachments_included_in_model_input: {
    conversation_id: string;
    user_message_id: string;
    model_provider: string;
    model_id: string;
    native_image_count: number;
    native_pdf_count: number;
    native_text_count: number;
    omitted_count: number;
    selection_after_compaction: boolean;
  };
  agent_files_published: {
    conversation_id: string;
    assistant_message_id: string;
    attachment_count: number;
    total_bytes: number;
    image_count: number;
    document_count: number;
    audio_count: number;
    video_count: number;
    other_count: number;
  };
  agent_attachment_downloaded: {
    conversation_id: string;
    message_role: "user" | "assistant";
    attachment_id: string;
    media_category: AgentAttachmentMediaCategory;
  };
  agent_message_regenerated: {
    conversation_id: string;
    message_id: string;
  };
  agent_message_edited: {
    conversation_id: string;
    message_id: string;
  };
  agent_message_feedback: {
    conversation_id: string;
    message_id: string;
    rating: "Up" | "Down";
    reason?: string;
    $ai_trace_id?: string;
  };
  agent_message_feedback_cleared: {
    conversation_id: string;
    message_id: string;
    $ai_trace_id?: string;
  };
  agent_conversation_shared: {
    conversation_id: string;
    target_member_id: string;
  };
  agent_conversation_shared_with_circle: {
    conversation_id: string;
    circle_id: string;
  };
  agent_execute_started: {
    conversation_id: string;
    post_id: string;
    circle_id: string;
  };
  agent_conversation_unshared: {
    conversation_id: string;
    target_member_id: string;
  };
  agent_conversation_unshared_from_circle: {
    conversation_id: string;
    circle_id: string;
  };
  agent_conversation_left: {
    conversation_id: string;
  };
  agent_conversation_copied: {
    conversation_id: string;
    source_conversation_id: string;
  };
  agent_message_reaction_added: {
    conversation_id: string;
    emoji: string;
  };
  workspace_created: {
    workspace_id: string;
    workspace_slug: string;
  };
  workspace_image_updated: Record<never, never>;
  user_onboarded: {
    has_profile_image: boolean;
  };
  circle_created: {
    circle_id: string;
    circle_visibility: string;
  };
  circle_banner_updated: {
    circle_id: string;
  };
  circle_deleted: {
    circle_id: string;
  };
  circle_member_added: {
    circle_id: string;
    role: string;
    target_member_id: string;
  };
  circle_member_removed: {
    circle_id: string;
    target_member_id: string;
  };
  circle_member_left: {
    circle_id: string;
  };
  circle_member_role_updated: {
    circle_id: string;
    role: string;
    target_member_id: string;
  };
  message_board_post_created: {
    post_id: string;
    from_draft?: boolean;
  };
  message_board_post_deleted: {
    post_id: string;
  };
  message_board_post_comment_created: {
    comment_id: string;
    post_id: string;
  };
  dm_sent: {
    message_id: string;
    target_member_id: string;
  };
  post_reaction_added: {
    emoji: string;
    post_id: string;
  };
  comment_reaction_added: {
    comment_id: string;
    emoji: string;
    post_id: string;
  };
  workspace_member_invited: {
    invite_kind: "new_member" | "reactivation" | "recreated_invite";
    role: string;
    target_member_id?: string;
  };
  workspace_member_accepted: {
    target_member_id: string;
    time_to_accept_ms?: number;
  };
  workspace_member_reactivated: {
    target_member_id: string;
  };
  workspace_member_removed: {
    target_member_id: string;
  };
  workspace_member_role_updated: {
    role: string;
    target_member_id: string;
  };
  workspace_member_image_updated: Record<never, never>;
  user_profile_image_updated: {
    onboarding: boolean;
  };
  user_signed_up: {
    signup_method: string;
    email_domain: string;
  };
  user_logged_in: Record<never, never>;
  workspace_deleted: {
    workspace_id: string;
  };
  agent_turn_started: {
    conversation_id: string;
    stream_id: string;
    model_id: string;
    model_provider: string;
    turn_trigger: AgentTurnTrigger;
    conversation_purpose: AgentConversationPurpose;
  };
  agent_turn_completed: {
    conversation_id: string;
    stream_id: string;
    model_id: string;
    model_provider: string;
    duration_ms: number;
    conversation_purpose: AgentConversationPurpose;
    turn_trigger: AgentTurnTrigger;
  };
  agent_turn_failed: {
    conversation_id: string;
    stream_id: string;
    model_id: string;
    model_provider: string;
    duration_ms: number;
    outcome: "cancelled" | "failed";
    conversation_purpose: AgentConversationPurpose;
    turn_trigger: AgentTurnTrigger;
  };
  connection_created: {
    toolkit_slug: string;
    scope: ConnectionScope;
  };
  connection_failed: {
    toolkit_slug: string;
    scope: ConnectionScope;
    reason: string;
  };
  connection_removed: {
    toolkit_slug: string;
    scope: ConnectionScope;
  };
  decision_created: {
    post_id: string;
    decision_run_id: string;
    has_resolution_note?: boolean;
    has_anchor_reply?: boolean;
  };
  decision_removed: {
    post_id: string;
  };
  trial_started: {
    plan: string;
    workspace_id: string;
    billing_interval?: string | null;
    seats?: number | null;
  };
  subscription_created: {
    plan: string;
    workspace_id: string;
    billing_interval?: string | null;
    seats?: number | null;
  };
  subscription_converted: {
    plan: string;
    workspace_id: string;
    billing_interval?: string | null;
    seats?: number | null;
  };
  subscription_cancelled: {
    plan: string;
    workspace_id: string;
    cancel_at_period_end: boolean;
  };
  workspace_domain_claimed: {
    domain: string;
    auto_join: boolean;
  };
  workspace_domain_released: {
    domain: string;
  };
  workspace_domain_auto_join_toggled: {
    domain: string;
    enabled: boolean;
  };
  workspace_member_auto_joined: {
    join_kind: "signup" | "prompt";
    target_member_id: string;
    $set_once: {
      first_workspace_member_created_at: Date;
    };
  };
  domain_join_offer_dismissed: {
    workspace_id: string;
  };
  domain_join_offer_dismissal_cleared: {
    workspace_id: string;
  };
  agent_coding_pull_request_opened: CodingPullRequestProperties &
    CodingCommitAttributionProperties & {
      commits_published: number;
      workspace_configuration_offered: boolean;
      salvage: boolean;
    };
  agent_coding_pull_request_updated: CodingPullRequestProperties &
    CodingCommitAttributionProperties & {
      commits_published: number;
      salvage: boolean;
    };
  agent_coding_pull_request_merged: CodingPullRequestProperties;
  agent_coding_configuration_pull_request_opened: CodingPullRequestProperties &
    CodingCommitAttributionProperties;
  agent_coding_command_completed: {
    conversation_id: string;
    command_id: string;
    repository_id?: string;
    mode: string;
    outcome: CodingCommandOutcome;
    exit_code?: number;
    duration_ms?: number;
    output_bytes?: number;
  };
  agent_coding_repository_opened: {
    conversation_id: string;
    repository_id: string;
    repository_full_name: string;
    branch_name: string;
    setup_duration_ms?: number;
    setup_warning_count?: number;
  };
  agent_coding_setup_failed: {
    conversation_id: string;
    repository_id: string;
    failing_stage: AgentCodingSetupStage;
  };
  agent_execute_completed: {
    conversation_id: string;
    stream_id: string;
    outcome: AgentTaskOutcome;
    post_id?: string;
    duration_ms: number;
    model_id: string;
    model_provider: string;
  };
  agent_conversation_foreign_turn: {
    conversation_id: string;
    owner_member_id: string;
    first_foreign_turn: boolean;
  };
  agent_client_tool_resolved: {
    conversation_id: string;
    message_id: string;
    tool_call_id: string;
    tool_name: string;
    resolution: "answered" | "rejected";
  };
  agent_queued_message_delivered: {
    conversation_id: string;
    queued_message_id: string;
    wait_ms?: number;
  };
  agent_queue_resumed: {
    conversation_id: string;
  };
  agent_steer_delivered: {
    conversation_id: string;
    stream_id: string;
    steer_count: number;
  };
  agent_conversation_compacted: {
    conversation_id: string;
    system_event_id: string;
    outcome: "compacted" | "abandoned" | "already_settled";
    tokens_before?: number;
    trigger: "manual";
  };
  agent_todo_list_completed: {
    conversation_id: string;
    todo_count: number;
  };
  agent_shared_conversation_opened: {
    conversation_id: string;
    share_kind: "member" | "circle";
    owner_member_id: string;
    circle_id?: string;
  };
  decision_published: {
    post_id: string;
    decision_run_id: string;
    decision_id?: string;
    latency_ms: number;
    delivery_incomplete: boolean;
    participant_count?: number;
    action_owner_count?: number;
  };
  decision_failed: {
    post_id: string;
    decision_run_id: string;
    failure_code: string;
    stage?: string;
  };
  decision_insufficient: {
    post_id: string;
    decision_run_id: string;
  };
  decision_superseded: {
    post_id: string;
    decision_run_id: string;
    reason: "restarted" | "stale_pointer" | "publish_fence";
  };
  decision_run_cancelled: {
    post_id: string;
  };
  connection_started: {
    toolkit_slug: string;
    scope: ConnectionScope;
  };
  connection_refresh_failed: {
    toolkit_slug: string;
    scope: ConnectionScope;
    reason: string;
  };
  model_provider_connect_started: {
    model_provider: string;
    flow_kind: string;
  };
  model_provider_connected: {
    model_provider: string;
    flow_kind: string;
    email_domain?: string;
    $set_once?: {
      first_model_provider_connected_at: Date;
    };
  };
  model_provider_connect_failed: {
    model_provider: string;
    flow_kind: string;
    reason: string;
  };
  model_provider_disconnected: {
    model_provider: string;
  };
  mcp_client_connected: {
    mcp_client_id: string;
    workspace_id: string;
    is_rebind: boolean;
  };
  mcp_client_disconnected: {
    mcp_client_id: string;
  };
  api_key_created: {
    expires_in?: string;
    access?: string;
  };
  api_key_revoked: Record<never, never>;
  notification_delivered: {
    notification_type: string;
    recipient_count: number;
    conversation_id?: string;
    post_id?: string;
  };
  notification_opened: {
    notification_type: string;
    channel: "web_push" | "in_app";
    conversation_id?: string;
    post_id?: string;
  };
  search_result_opened: {
    query_length: number;
    result_type: string;
    post_id?: string;
    circle_id?: string;
    target_member_id?: string;
  };
  post_draft_saved: {
    draft_id: string;
    circle_id?: string;
  };
  post_draft_discarded: {
    draft_id: string;
    circle_id?: string;
  };
  file_uploaded: {
    file_id: string;
    content_type?: string;
    byte_size?: number;
  };
  file_downloaded: {
    file_id: string;
  };
  invite_accepted_for_inviter: {
    target_member_id: string;
  };
}

interface CodingPullRequestProperties {
  conversation_id: string;
  repository_id: string;
  repository_full_name: string;
  pull_request_number: number;
  pull_request_url: string;
  branch_name?: string;
}

export type CodingCommandOutcome =
  | "completed"
  | "failed"
  | "cancelled"
  | "timed_out"
  | "output_limit_exceeded"
  | "lost";

export type AgentCodingSetupStage =
  | "provision_tool"
  | "install_system_packages"
  | "run_toolchain_setup"
  | "start_docker"
  | "pull_docker_image"
  | "initialize_workspace"
  | "validate_tools"
  | "validate_native_pins"
  | "workspace_setup"
  | "other";

export type AgentTaskOutcome = "complete" | "failed" | "no_declaration";

export type AgentConversationPurpose = "chat" | "execute";

export type AgentTurnTrigger =
  | "user"
  | "client_tool_result"
  | "queued_message"
  | "coding_continuation";

export type ConnectionScope = "member" | "workspace";

export type BackendAnalyticsEvent = keyof BackendAnalyticsEventProperties;

export type AnalyticsEventProperties<E extends BackendAnalyticsEvent> =
  BackendAnalyticsEventProperties[E] & AnalyticsSpecialProperties;

export type CaptureArgs<E extends BackendAnalyticsEvent> =
  keyof BackendAnalyticsEventProperties[E] extends never
    ? [properties?: AnalyticsEventProperties<E>, options?: CaptureOptions]
    : [properties: AnalyticsEventProperties<E>, options?: CaptureOptions];

export interface AnalyticsSubject {
  userId: string;
  orgId?: string;
  memberId?: string;
  circleId?: string;
}

export interface AnalyticsSubjectExtras {
  circleId?: string;
}

export interface ZeroMutationCtxLike {
  userId: string;
  orgId: string;
  memberId: string;
}

export interface CurrentAuthLike {
  user: {
    id: string;
  };
  org: {
    id: string;
  };
  member: {
    id: string;
  };
}

export interface CaptureOptions {
  timestamp?: Date | string;
}

export type CaptureCall<E extends BackendAnalyticsEvent = BackendAnalyticsEvent> =
  E extends BackendAnalyticsEvent
    ? CaptureOptions & {
        subject: AnalyticsSubject;
        event: E;
      } & (keyof BackendAnalyticsEventProperties[E] extends never
          ? { properties?: AnalyticsEventProperties<E> }
          : { properties: AnalyticsEventProperties<E> })
    : never;

export interface IdentifyCall {
  subject: AnalyticsSubject;
  properties: AnalyticsProperties;
  propertiesOnce?: AnalyticsProperties;
}

export interface GroupIdentifyCall {
  subject: AnalyticsSubject;
  groupType: "organization" | "team";
  groupKey: string;
  properties: AnalyticsProperties;
}

export interface AnalyticsSession {
  capture: <E extends BackendAnalyticsEvent>(
    event: E,
    ...args: CaptureArgs<E>
  ) => Effect.Effect<void, never>;
  identify: (
    properties: AnalyticsProperties,
    propertiesOnce?: AnalyticsProperties,
  ) => Effect.Effect<void, never>;
  groupIdentify: (
    groupType: "organization" | "team",
    groupKey: string,
    properties: AnalyticsProperties,
  ) => Effect.Effect<void, never>;
}

export type NormalizedAnalyticsValue =
  | string
  | number
  | boolean
  | null
  | NormalizedAnalyticsValue[]
  | { [key: string]: NormalizedAnalyticsValue };

interface CodingCommitAttributionProperties {
  github_author_commit_count: number;
  account_author_commit_count: number;
  agent_author_commit_count: number;
  co_author_count: number;
}
