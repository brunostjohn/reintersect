import type { ConversationType, ModelProvider } from "@reintersect/database/browser";
import type { ConnectChatChannelKind } from "@reintersect/database/generatedClient";
import type { Effect } from "effect";
import type { AIProviderCause, ModelOauthError } from "#errors/index";
import type { RasterImageMimeType } from "#imageVariants/index";
import type { PreviewProtocol } from "#previewUrls";
import type { AnalyticsProduct } from "#product";
import type {
  ActivityDoneVia,
  ActivityReason,
  ActivitySnoozePreset,
  ActivitySubjectKind,
} from "#schema/activity";
import type { ActivityBulkActionKind } from "#schema/activityBulkAction";
import type { CallLiveItemKind } from "#schema/callLive";
import type { ProactiveLane } from "#schema/circleAgent";
import type { CircleAgentLevel } from "#schema/circleAgentLevel";
import type {
  CircleAgentNoteAudience,
  CircleAgentNoteKind,
  ProactiveReadSource,
} from "#schema/circleAgentNotepad";
import type {
  ConversationCorrectionKind,
  ConversationPhase,
  ConversationStatusCause,
  ProactiveCase,
  ProactiveFeedback,
  TeamKind,
} from "#schema/circleChat";
import type { SettableCircleJoinPolicy } from "#schema/circleJoinPolicy";
import type { ConnectChatProvider } from "#schema/connect";
import type { ConnectPeerKind } from "#schema/connectViewAuthor";
import type { MemberProfileField } from "#schema/memberProfile";
import type { MemberPresenceOverride, MemberStatusDuration } from "#schema/memberStatus";
import type { ReasoningEffort } from "#schema/modelDetails";
import type { ModelAccountOwnerKind, ModelShareReserve } from "#schema/modelPool";
import type { SetupFlowKind } from "#schema/modelSetupFlow";
import type { NotificationAnalyticsType } from "#schema/notification";
import type { ReactionEmojiKind } from "#schema/reactionKey";
import type {
  ReferenceContextModelSkip,
  ReferenceKind,
  ReferenceProviderSlug,
} from "#schema/referenceContexts";
import type {
  StoryAgentRunKind,
  StoryAudienceKind,
  StoryCorrectionKind,
  StoryGateKind,
  StoryPhase,
  StoryRevisionReason,
  StorySourceKind,
} from "#schema/stories";
import type { TimeInputSource } from "#schema/timeInput";
import type { AppDeliveryFailureCode } from "#services/apps/delivery/errors";
import type { AppAccessCategory } from "#services/apps/registry/types";
import type { PublicLinkKind, PublicLinkShape } from "#types/publicLinkKind";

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

export type ConversationContentDeletedBy = "author" | "circle_admin" | "triggering_member";

export type AgentAttachmentSource =
  | "picker"
  | "drop"
  | "clipboard"
  | "long_text"
  | "screenshot"
  | "agent";

export type VideoAssetSource = "direct_upload" | "agent";

export type VideoDurationBucket = "lt_30s" | "30s_2m" | "2m_10m" | "10m_30m" | "gte_30m";

export type VideoOrientation = "landscape" | "portrait" | "square";

export type VoiceMemoSurface = "circle" | "pane" | "dm";

export type VoiceMemoFailureReason = "transcription" | "storage" | "internal";

export type VoiceMemoLatencyBucket = "lt_30s" | "30s_1m" | "1m_2m" | "2m_5m" | "gte_5m";

export interface PreviewOutcomeProperties {
  conversation_id: string;
  preview_id: string;
  repository_id?: string;
  command_id?: string;
  port: number;
  protocol: PreviewProtocol;
}

export type SignInMethod = "email_otp" | "google" | "discord";

export interface BackendAnalyticsEventProperties {
  setup_checklist_completed: {
    flow: "owner" | "joiner";
    skipped_items: number;
  };
  poll_created: {
    poll_id: string;
    conversation_id: string;
    reply_id?: string;
    option_count: number;
    allow_multiple: boolean;
    has_deadline: boolean;
  };
  poll_response_changed: {
    poll_id: string;
    conversation_id: string;
    selected_count: number;
    previous_selected_count: number;
  };
  poll_closed: {
    poll_id: string;
    conversation_id: string;
    reason: "manual" | "deadline";
    respondent_count: number;
    closure_version: number;
  };
  poll_reopened: { poll_id: string; conversation_id: string; has_deadline: boolean };
  poll_deadline_changed: { poll_id: string; conversation_id: string; has_deadline: boolean };
  external_reference_request_completed: {
    provider: "linear" | "github" | "granola" | "web" | "reintersect" | "integration";
    operation: "refresh" | "resolve" | "search";
    outcome: "success" | "failure";
    failure_category:
      | "none"
      | "disconnected"
      | "not_found"
      | "workspace_mismatch"
      | "unavailable"
      | "invalid_target"
      | "account_required"
      | "account_workspace_mismatch"
      | "rate_limited"
      | "interrupted"
      | "unexpected";
    duration_ms: number;
    result_count: number;
    search_filter?:
      | "all"
      | "assigned"
      | "active"
      | "repositories"
      | "issues"
      | "pull_requests"
      | "code";
  };
  web_reference_resolved: {
    trigger: "bind" | "hover" | "agent" | "viewer" | "bookmark";
    outcome: "ready" | "reused" | "failed";
    failure_category:
      | "none"
      | "invalid"
      | "blocked"
      | "timeout"
      | "unreachable"
      | "upstream_status"
      | "not_found"
      | "too_large"
      | "unsupported";
    content_source: "firecrawl" | "readability" | "pdf" | "none";
    has_image: boolean;
    has_favicon: boolean;
    duration_ms: number;
  };
  reference_context_written: {
    provider: ReferenceProviderSlug;
    kind: ReferenceKind;
    decision: "write" | "skip";
    reason: ReferenceContextModelSkip | "none";
    latency_ms: number;
    had_memory: boolean;
    had_quote: boolean;
    setting: "conversation" | "chat";
  };
  reference_context_failed: {
    provider: ReferenceProviderSlug;
    kind: ReferenceKind;
    failure: "invariant" | "generation" | "timeout";
    setting: "conversation" | "chat";
  };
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
    video_transcript_count: number;
    video_pending_count: number;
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
  agent_reply_continued: {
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
    has_reason: boolean;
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
    target_circle_id: string;
    origin?: "auto_share";
  };
  agent_conversation_kept_private: {
    conversation_id: string;
    target_circle_id: string;
  };
  agent_execute_started: {
    conversation_id: string;
    post_id: string;
    target_circle_id: string;
    resource_count: number;
    linked_post_count: number;
    call_id: string | null;
    voice_memo_id?: string;
    origin?: "post" | "circle_agent";
    agent_kind: ConversationType;
  };
  agent_conversation_unshared: {
    conversation_id: string;
    target_member_id: string;
  };
  agent_conversation_unshared_from_circle: {
    conversation_id: string;
    target_circle_id: string;
  };
  agent_conversation_left: {
    conversation_id: string;
  };
  agent_conversation_archived: {
    conversation_id: string;
  };
  agent_conversation_unarchived: {
    conversation_id: string;
  };
  agent_conversation_copied: {
    conversation_id: string;
    source_conversation_id: string;
    copy_scope: "full" | "through_message";
  };
  agent_conversation_pinned: {
    conversation_id: string;
    pin_count: number;
  };
  agent_conversation_unpinned: {
    conversation_id: string;
    pin_count: number;
  };
  agent_conversation_pin_moved: {
    conversation_id: string;
    method?: "drag" | "menu";
  };
  agent_harness_session_reset: {
    conversation_id: string;
    agent_kind: ConversationType;
    reason: AgentHarnessSessionResetReason;
  };
  agent_message_reaction_added: {
    conversation_id: string;
    emoji: string;
    emoji_kind: ReactionEmojiKind;
  };
  workspace_created: {
    target_workspace_id: string;
    workspace_slug: string;
    access_via:
      | "waitlist_disabled"
      | "approved_email"
      | "approved_domain"
      | "connect"
      | "public_link"
      | "invite_code"
      | "referral";
  };
  workspace_image_updated: Record<never, never>;
  user_onboarded: {
    onboarding_flow_id?: string;
    has_profile_image: boolean;
  };
  waitlist_joined: {
    email_domain?: string;
    has_landing_signup: boolean;
  };
  invite_code_redeemed: {
    code_kind: "admin" | "referral";
    referring_workspace_id?: string;
  };
  invite_code_rejected: {
    reason: "not_found" | "used_up" | "expired" | "own_workspace";
  };
  circle_created: {
    target_circle_id: string;
    circle_visibility: string;
    circle_external: boolean;
    circle_kind: TeamKind;
    source?: "chat_import";
    provider?: ChatImportProviderValue;
  };
  circle_banner_updated: {
    target_circle_id: string;
  };
  circle_emoji_changed: {
    target_circle_id: string;
  };
  circle_kind_changed: {
    from_kind: TeamKind;
    to_kind: TeamKind;
    via: "settings" | "connect";
  };
  circle_join_policy_changed: {
    from_policy: SettableCircleJoinPolicy;
    to_policy: SettableCircleJoinPolicy;
  };
  circle_chat_message_sent: {
    message_id: string;
    filed: boolean;
    has_inline_reply: boolean;
    attachment_count: number;
    quote_count: number;
  };
  circle_chat_message_deleted: {
    message_id: string;
    deleted_by: ConversationContentDeletedBy;
  };
  circle_chat_correction_made: {
    correction_id: string;
    kind: CircleChatCorrectionKind;
    message_count: number;
    origin?: "circle_agent";
  };
  circle_chat_agreed_confirmed: {
    conversation_id: string;
    decision_run_id: string;
    has_agreed_message: boolean;
  };
  circle_chat_status_proposal_resolved: {
    status_id: string;
    accepted: boolean;
    phase: ConversationPhase;
  };
  circle_chat_custom_status_created: {
    status_id: string;
    phase: ConversationPhase;
    has_icon: boolean;
  };
  circle_chat_proactive_feedback: {
    proactive_id: string;
    proactive_case: ProactiveCase;
    feedback: ProactiveFeedback | "dismissed";
  };

  circle_chat_conversation_started: {
    conversation_id: string;
    message_count: number;
    pass: "place" | "recheck" | "agent_mention" | "call_topics" | "overlap" | "voice_memo_topics";
    pipeline?: "frontier" | "cascade";
  };
  circle_chat_status_changed: {
    conversation_id: string;
    from_phase: ConversationPhase;
    to_phase: ConversationPhase;
    cause: ConversationStatusCause;
    waiting_on_room: boolean;
    latency_ms?: number;
  };
  circle_chat_agreed_detected: {
    conversation_id: string;
    source: "chat" | "call" | "memo";
    trigger?: "candidate" | "signal";
    latency_ms?: number;
  };
  circle_chat_proactive_posted: {
    proactive_id: string;
    conversation_id: string;
    proactive_case: ProactiveCase;
    lane: ProactiveAnalyticsLane;
    level: CircleAgentLevel;
    effective_level: CircleAgentLevel;
    mention_count: number;
    turn_id?: string;
  };
  circle_chat_proactive_scored: {
    proactive_id: string;
    proactive_case: ProactiveCase;
    lane: ProactiveAnalyticsLane;
    outcome: "acted" | "replied" | "dismissed" | "ignored";
    mention_count: number;
  };
  circle_chat_status_proposals_created: {
    proposal_count: number;
  };
  custom_emoji_added: {
    custom_emoji_id: string;
    scope: CustomEmojiScope;
    target_circle_id?: string;
    mime_type: RasterImageMimeType;
    has_meaning: boolean;
  };
  custom_emoji_renamed: {
    custom_emoji_id: string;
    scope: CustomEmojiScope;
    target_circle_id?: string;
  };
  custom_emoji_removed: {
    custom_emoji_id: string;
    scope: CustomEmojiScope;
    target_circle_id?: string;
  };
  custom_emoji_meaning_set: {
    custom_emoji_id: string;
    scope: CustomEmojiScope;
    target_circle_id?: string;
    cleared: boolean;
  };
  custom_emoji_alias_added: {
    custom_emoji_id: string;
    scope: CustomEmojiScope;
    target_circle_id?: string;
    alias_count: number;
  };
  custom_emoji_alias_removed: {
    custom_emoji_id: string;
    scope: CustomEmojiScope;
    target_circle_id?: string;
    alias_count: number;
  };
  circle_deleted: {
    target_circle_id: string;
  };
  circle_member_added: {
    target_circle_id: string;
    role: string;
    target_member_id: string;
  };
  circle_member_removed: {
    target_circle_id: string;
    target_member_id: string;
  };
  circle_member_left: {
    target_circle_id: string;
  };
  circle_joined: {
    target_circle_id: string;
    source: "message" | "reaction" | "explicit";
  };
  circle_unjoined: {
    target_circle_id: string;
  };
  circle_pinned: {
    target_circle_id: string;
    pin_count: number;
  };
  circle_unpinned: {
    target_circle_id: string;
    pin_count: number;
  };
  circle_pin_moved: {
    target_circle_id: string;
    method?: "drag" | "menu";
  };
  person_pinned: {
    target_member_id: string;
    pin_count: number;
  };
  person_unpinned: {
    target_member_id: string;
    pin_count: number;
  };
  person_pin_moved: {
    target_member_id: string;
    method?: "drag" | "menu";
  };
  circle_member_role_updated: {
    target_circle_id: string;
    role: string;
    target_member_id: string;
  };
  circle_bookmark_added: {
    target_circle_id: string;
    bookmark_id: string;
    kind: CircleBookmarkKind;
    emoji_kind: CircleBookmarkEmojiKind;
    in_folder: boolean;
    origin?: "circle_agent";
  };
  circle_bookmark_updated: {
    target_circle_id: string;
    bookmark_id: string;
    kind: CircleBookmarkKind;
    emoji_kind: CircleBookmarkEmojiKind;
    in_folder: boolean;
  };
  circle_bookmark_moved: {
    target_circle_id: string;
    bookmark_id: string;
    method: CircleBookmarkMoveMethod;
    nested: boolean;
  };
  circle_bookmark_removed: {
    target_circle_id: string;
    bookmark_id: string;
    kind: CircleBookmarkKind;
    removed_count: number;
  };
  message_board_post_created: {
    post_id: string;
    from_draft?: boolean;
    quote_count: number;
    table_count: number;
    circle_agent_trigger?: CircleAgentTrigger;
  };
  message_board_post_deleted: {
    post_id: string;
    deleted_by: ConversationContentDeletedBy;
  };
  message_board_post_comment_created: {
    comment_id: string;
    post_id: string;
    quote_count: number;
    table_count: number;
    video_moment_count?: number;
    circle_agent_trigger?: CircleAgentTrigger;
    internal_default?: ConnectInternalDefaultOutcome;
  };
  message_board_post_comment_deleted: {
    comment_id: string;
    post_id: string;
    deleted_by: ConversationContentDeletedBy;
  };
  app_stream_created: {
    stream_id: string;
    delivery: AppStreamDelivery;
  };
  app_stream_updated: {
    stream_id: string;
    setting: AppStreamSetting;
    delivery?: AppStreamDelivery;
  };
  app_stream_secret_rotated: {
    stream_id: string;
  };
  app_stream_revoked: {
    stream_id: string;
  };
  app_conversation_created: {
    stream_id: string;
    conversation_id: string;
    format: AppStreamPayloadFormat;
    has_thread_key: boolean;
    persona_override: boolean;
  };
  app_stream_event_rejected: {
    stream_id?: string;
    reason: AppStreamEventRejectedReason;
  };
  app_conversation_promoted: {
    stream_id: string;
    conversation_id: string;
    via: AppConversationPromotedVia;
    minutes_since_created: number;
  };
  app_conversation_engaged: {
    stream_id: string;
    conversation_id: string;
    signal: AppConversationEngagementSignal;
  };
  app_stream_subscription_changed: {
    stream_id: string;
    subscribed: boolean;
  };
  app_created: {
    app_id: string;
    hosting: AppAnalyticsHosting;
    distribution: AppAnalyticsDistribution;
    created_via: AppCreatedVia;
  };
  app_version_published: {
    app_id: string;
    version_id: string;
    version_number: number;
    created_via: AppCreatedVia;
    access_widened: boolean;
    icon_set_in_code: boolean;
    installs_updated: number;
    installs_awaiting_reconsent: number;
  };
  app_reconsent_required: {
    app_id: string;
    version_id: string;
    version_number: number;
    installs_awaiting_reconsent: number;
    widened: ReadonlyArray<AppAccessCategory>;
  };
  app_installed: {
    app_id: string;
    install_id: string;
    install_kind: AppInstallAnalyticsKind;
    version_number: number;
    scope_count: number;
    same_workspace: boolean;
    previously_uninstalled: boolean;
  };
  app_install_denied: {
    app_id: string;
    same_workspace: boolean;
    workspace_admin: boolean;
  };
  app_reconsent_approved: {
    app_id: string;
    install_id: string;
    version_id: string;
    version_number: number;
    previous_version_number: number;
    scope_count: number;
  };
  app_uninstalled: {
    app_id: string;
    install_id: string;
    install_kind: AppInstallAnalyticsKind;
    installed_days: number;
  };
  app_delivery_dead_lettered: {
    app_id: string;
    install_id: string;
    event_type: string;
    reason: AppDeliveryFailureCode;
    attempts: number;
  };
  app_install_deliveries_disabled: {
    app_id: string;
    install_id: string;
    install_kind: AppInstallAnalyticsKind;
    reason: AppDeliveriesDisabledAnalyticsReason;
  };
  app_hosted_deployed: {
    app_id: string;
    version_id: string;
    version_number: number;
    target: AppHostedDeployTarget;
    source: AppHostedDeploySource;
    created_via: AppCreatedVia;
  };
  app_preview_published: {
    app_id: string;
    version_id: string;
    version_number: number;
    hosting: AppAnalyticsHosting;
    created_via: AppCreatedVia;
  };
  app_publish_proposed: {
    app_id: string;
    request_id: string;
    version_id: string;
    version_number: number;
    access_widened: boolean;
    first_publish: boolean;
    requester_is_admin: boolean;
  };
  app_preview_tried: {
    app_id: string;
    version_id: string;
    agent_kind: ConversationType;
    run_kind: AppPreviewTryRunKind;
    status: AppPreviewTryStatus;
    failure_reason?: AppPreviewTryFailureReason;
    approval_required: boolean;
  };
  app_publish_decided: {
    app_id: string;
    request_id: string;
    version_id: string;
    decision: AppPublishDecision;
    decided_by_requester: boolean;
    wait_ms: number;
  };
  hosted_repository_created: {
    repository_id: string;
    kind: HostedRepositoryAnalyticsKind;
    provider: HostedRepositoryAnalyticsProvider;
    agent_kind: ConversationType;
    linked_app: boolean;
    requested_provider: HostedRepositoryAnalyticsProvider | "default";
    github_unavailable_reason?: HostedRepositoryGithubFallbackReason;
  };
  hosted_repository_pushed: {
    repository_id: string;
    kind: HostedRepositoryAnalyticsKind;
    provider: HostedRepositoryAnalyticsProvider;
    agent_kind: ConversationType;
    bootstrap: boolean;
    committed: boolean;
  };
  hosted_repository_cloned: {
    repository_id: string;
    kind: HostedRepositoryAnalyticsKind;
    provider: HostedRepositoryAnalyticsProvider;
    agent_kind: ConversationType;
    empty: boolean;
    repository_age_days: number;
  };
  app_source_linked: {
    app_id: string;
    repository_id: string;
    provider: HostedRepositoryAnalyticsProvider;
    agent_kind: ConversationType;
    via: AppSourceLinkedVia;
  };
  app_source_downloaded: {
    app_id: string;
    provider: HostedRepositoryAnalyticsProvider;
  };
  hosted_repository_moved_to_github: {
    repository_id: string;
    kind: HostedRepositoryAnalyticsKind;
    status: HostedRepositoryMoveStatus;
    failure_reason?: HostedRepositoryMoveFailureReason;
    deploys: HostedRepositoryDeploysOutcome;
    duration_ms: number;
  };
  integration_block_inserted: {
    app_id: string;
    block_id: string;
    block_type: string;
    install_kind: AppInstallAnalyticsKind;
    source: IntegrationBlockInsertSource;
    cloned_from_source?: IntegrationBlockInsertSource;
    host: IntegrationBlockHostKind;
  };
  integration_block_action_committed: {
    app_id: string;
    block_id: string;
    block_type: string;
    install_kind: AppInstallAnalyticsKind;
    action_name: string;
    actor: IntegrationBlockActorKind;
    deferred: boolean;
    rendered: boolean;
    final: boolean;
  };
  integration_block_action_failed: {
    app_id: string;
    block_id: string;
    block_type: string;
    install_kind: AppInstallAnalyticsKind;
    action_name: string;
    actor: IntegrationBlockActorKind;
    reason: IntegrationBlockActionFailureReason;
  };
  integration_block_value_set: {
    app_id: string;
    block_id: string;
    block_type: string;
    install_kind: AppInstallAnalyticsKind;
    input_kind: IntegrationBlockInputKind;
    cleared: boolean;
    selected_count: number;
    anonymous: boolean;
  };
  app_memory_written: {
    app_id: string;
    install_id: string;
    install_kind: AppInstallAnalyticsKind;
    scope_kind: AppMemoryScopeKind;
    has_subject_member: boolean;
    has_source: boolean;
  };
  integration_reference_resolved: {
    app_id: string;
    reference_kind: string;
    access: "granted" | "unauthorized" | "forbidden" | "notFound";
    has_block: boolean;
    install_kind: AppInstallAnalyticsKind;
    source: IntegrationReferenceResolveSource;
  };
  app_message_action_run: {
    app_id: string;
    install_kind: AppInstallAnalyticsKind;
    action_id: string;
    host: AppMessageActionHost;
    context: AppMessageActionAnalyticsContext;
    visibility: AppInvocationAnalyticsVisibility;
    deferred_visibility?: AppInvocationDeferredVisibility;
    result: AppMessageActionResult;
    has_notice: boolean;
    streamed: boolean;
  };
  app_message_action_stream_ended: {
    app_id: string;
    install_kind: AppInstallAnalyticsKind;
    action_id: string;
    host: AppMessageActionHost;
    context: AppMessageActionAnalyticsContext;
    reason: AppAnswerStreamEndReason;
    update_count?: number;
    duration_ms: number;
  };
  app_command_run: {
    app_id: string;
    command: string;
    command_surface: AppInvocationSurfaceKind;
    visibility: AppInvocationAnalyticsVisibility;
    deferred_visibility?: AppInvocationDeferredVisibility;
    streamed: boolean;
  };
  app_command_stream_ended: {
    app_id: string;
    command: string;
    command_surface: AppInvocationSurfaceKind;
    reason: AppAnswerStreamEndReason;
    update_count?: number;
    duration_ms: number;
  };
  app_command_failed: {
    app_id: string;
    command: string;
    reason: AppCommandFailureReason;
  };
  app_message_action_failed: {
    app_id: string;
    install_kind: AppInstallAnalyticsKind;
    action_id: string;
    host: AppMessageActionHost;
    reason: AppMessageActionFailureReason;
  };
  dm_sent: {
    message_id: string;
    target_member_id: string;
    has_inline_reply: boolean;
    attachment_count: number;
  };
  promise_detected: {
    promise_id: string;
    source: PromiseAnalyticsSource;
    has_due: boolean;
    from_history?: boolean;
  };
  promise_done: {
    promise_id: string;
    source: PromiseAnalyticsSource;
    via: PromiseDoneAnalyticsVia;
  };
  promise_revised: {
    promise_id: string;
    source: PromiseAnalyticsSource;
    due_changed: boolean;
    has_due: boolean;
    from_history?: boolean;
  };
  promise_withdrawn: {
    promise_id: string;
    source: PromiseAnalyticsSource;
    by: PromiseWithdrawnAnalyticsBy;
    from_history?: boolean;
  };
  promise_rechecked: {
    promise_id: string;
    source: PromiseAnalyticsSource;
    phase: PromiseRecheckAnalyticsPhase;
    verdict: PromiseRecheckAnalyticsVerdict;
    outcome: PromiseRecheckAnalyticsOutcome;
    messages: number;
  };
  promise_reopened: {
    promise_id: string;
    source: PromiseAnalyticsSource;
    closed_by: PromiseReopenedAnalyticsClosedBy;
  };
  dm_move_requested: {
    move_request_id: string;
    message_count: number;
  };
  dm_move_resolved: {
    move_request_id: string;
    approved: boolean;
    message_count: number;
  };
  follow_up_set: {
    follow_up_id: string;
    kind: FollowUpAnalyticsKind;
    message_kind: "dm" | "circle_chat";
    source?: TimeInputSource;
  };
  dm_agent_mentioned: {
    message_id: string;
    trigger: DmAgentTrigger;
  };
  dm_agent_turn_completed: {
    turn_id: string;
    outcome: DmAgentTurnOutcome;
    model_provider?: string;
    step_count: number;
    tool_call_count: number;
    connection_action_count: number;
    memory_write_count: number;
    mention_count: number;
    duration_ms: number;
    connections_available: boolean;
    resumed_after_write: boolean;
  };
  dm_agent_action_taken: {
    turn_id: string;
    toolkit_slug: string;
    effect: "read" | "write";
    status: "succeeded" | "failed" | "unknown";
  };
  dm_agent_reaction_removed: {
    message_id: string;
    emoji: string;
    emoji_kind: ReactionEmojiKind;
    by_message_author: boolean;
  };
  post_reaction_added: {
    anchored: boolean;
    emoji: string;
    emoji_kind: ReactionEmojiKind;
    post_id: string;
  };
  comment_reaction_added: {
    anchored: boolean;
    comment_id: string;
    emoji: string;
    emoji_kind: ReactionEmojiKind;
    post_id: string;
  };
  workspace_member_invited: {
    invitation_id: string;
    invite_kind: "new_member" | "reactivation" | "recreated_invite";
    invitee_email: string;
    role: string;
    target_member_id?: string;
  };
  workspace_member_accepted: {
    invitation_id: string;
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
    onboarding_flow_id?: string;
    signup_method: SignInMethod;
    email_domain: string;
  };
  user_logged_in: { login_method?: SignInMethod };
  workspace_deleted: {
    target_workspace_id: string;
  };
  agent_turn_started: {
    conversation_id: string;
    stream_id: string;
    model_id: string;
    model_provider: string;
    agent_kind: ConversationType;
    turn_trigger: AgentTurnTrigger;
    queue_wait_ms?: number;
    conversation_purpose: AgentConversationPurpose;
  };
  agent_turn_completed: {
    conversation_id: string;
    stream_id: string;
    model_id: string;
    model_provider: string;
    agent_kind: ConversationType;
    duration_ms: number;
    conversation_purpose: AgentConversationPurpose;
    turn_trigger: AgentTurnTrigger;
    result: AgentTurnResult;
    memory_injected_count?: number;
    memory_searched_count?: number;
    memory_remembered_count?: number;
    memory_reinforced_count?: number;
    memory_people_count?: number;
    memory_contradiction?: boolean;
    memory_last_time?: boolean;
  };
  agent_turn_failed: {
    conversation_id: string;
    stream_id: string;
    model_id: string;
    model_provider: string;
    agent_kind: ConversationType;
    duration_ms: number;
    outcome: AgentTurnFailureOutcome;
    provider_cause?: AgentProviderFailureCause;
    conversation_purpose: AgentConversationPurpose;
    turn_trigger: AgentTurnTrigger;
  };
  agent_turn_wait_started: {
    conversation_id: string;
    stream_id: string;
    agent_kind: ConversationType;
    hold_kinds: readonly AgentTurnWaitHoldKind[];
  };
  agent_turn_wait_ended: {
    conversation_id: string;
    stream_id: string;
    agent_kind: ConversationType;
    hold_kinds: readonly AgentTurnWaitHoldKind[];
    reason: AgentTurnWaitEndReason;
    duration_ms: number;
    woke: boolean;
  };
  agent_account_switched: {
    conversation_id: string;
    agent_kind: ConversationType;
    reason: "limit" | "warning" | "revoked";
    scope: "account" | "model";
    attempt: number;
    accounts_available: number;
    from_account_id: string;
    to_account_id: string;
  };
  agent_turn_resume_scheduled: {
    conversation_id: string;
    agent_kind: ConversationType;
    resets_in_ms: number;
    requested_by: "automatic" | "member";
  };
  circle_agent_turn_completed: {
    turn_id: string;
    post_id?: string;
    source: "post" | "reply" | "inline_reply" | "origin";
    trigger: CircleAgentTrigger;
    outcome: CircleAgentTurnOutcome;
    failure_reason?: CircleAgentTurnFailureReason;
    agent_kind?: ConversationType;
    agent_unavailable_reason?: CircleAgentRunUnavailableReason;
    model_provider?: string;
    step_count: number;
    tool_call_count: number;
    connection_action_count: number;
    memory_write_count: number;
    mention_count: number;
    duration_ms: number;
    connections_available: boolean;
    model_owner?: ModelAccountOwnerKind;
    pool_fallback_reason?: CircleAgentPoolFallbackReason;
    block_count?: number;
  };
  circle_agent_action_taken: {
    turn_id: string;
    post_id: string;
    trigger: CircleAgentTrigger;
    toolkit_slug: string;
    effect: "read" | "write";
    status: "succeeded" | "failed" | "unknown";
  };
  circle_agent_check_back_scheduled: {
    lead_minutes: number;
  };
  circle_agent_check_back_fired: {
    nudged: boolean;
  };
  circle_agent_run_reported: {
    outcome: CircleAgentRunReportOutcome;
    mentioned: boolean;
    fallback: boolean;
  };
  circle_agent_run_steered: {
    via: "auto" | "asked";
    from_owner: boolean;
  };
  circle_agent_note_written: {
    kind: CircleAgentNoteKind;
    audience: CircleAgentNoteAudience;
    anchored: boolean;
    expires: boolean;
    trigger: CircleAgentTrigger;
  };
  circle_agent_note_edited: CircleAgentNoteChangeProperties;
  circle_agent_note_deleted: CircleAgentNoteChangeProperties;
  circle_agent_routine_created: {
    cadence: "daily" | "weekdays" | "weekly" | "monthly";
    explicit_time_zone: boolean;
  };
  circle_agent_routine_cancelled: {
    run_count: number;
    via: "agent" | "dashboard";
  };
  circle_agent_routine_fired: {
    outcome: "posted" | "quiet" | "missed" | "paused" | "unavailable";
    late_minutes: number;
  };
  circle_agent_watch_created: {
    term_count: number;
  };
  circle_agent_watch_cancelled: {
    hit_count: number;
    via: "agent" | "dashboard";
  };
  circle_agent_watch_matched: {
    conversation_count: number;
    posted: boolean;
  };
  circle_agent_level_changed: {
    level: CircleAgentLevel;
    previous_level: CircleAgentLevel | null;
  };
  circle_agent_proactive_read_toggled: {
    source: ProactiveReadSource;
    toolkit_slug?: string;
    enabled: boolean;
  };
  circle_agent_reply_delivered_privately: {
    reason: "dm_participants";
  };
  agent_conversation_initiated: {
    conversation_id: string;
    initiation_id: string;
    trigger: AgentInitiationTrigger;
    memory_count: number;
    model_provider: string;
    model_id: string;
  };
  agent_initiation_skipped: {
    trigger: AgentInitiationTrigger;
    reason:
      | "weekend"
      | "had_conversation"
      | "inactive"
      | "flag_off"
      | "no_model"
      | "disabled_by_member";
  };
  agent_initiations_toggled: {
    enabled: boolean;
  };
  member_status_set: {
    status: MemberPresenceOverride | "online";
    duration: MemberStatusDuration | null;
    source: TimeInputSource | null;
  };
  member_custom_status_set: {
    has_text: boolean;
    duration: MemberStatusDuration | null;
    source: TimeInputSource | null;
  };
  member_custom_status_cleared: Record<never, never>;
  member_profile_updated: {
    fields: readonly MemberProfileField[];
  };
  member_dnd_call_rings_toggled: {
    enabled: boolean;
  };
  workspace_agent_chat_auto_share_changed: {
    enabled: boolean;
    target_circle_id: string | null;
  };
  circle_agent_model_setting_changed: {
    scope: "workspace" | "member";
    setting: "model" | "provider";
    provider: ModelProvider | null;
    model_id: string | null;
    reasoning_effort: ReasoningEffort | null;
    cleared: boolean;
  };
  connection_created: {
    toolkit_slug: string;
    scope: ConnectionScope;
  };
  connection_failed: {
    toolkit_slug: string;
    scope: ConnectionScope;
    reason:
      | "unknown-integration"
      | "integration-not-configured"
      | "integration-rejected"
      | "integration-state-mismatch"
      | "integration-session-expired"
      | "integration-unavailable"
      | "github-install-requested"
      | "github-install-unverified";
  };
  connection_removed: {
    toolkit_slug: string;
    scope: ConnectionScope;
  };
  decision_requested: {
    post_id: string;
    decision_run_id: string;
    origin?: "post" | "circle_agent";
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
    target_workspace_id: string;
    billing_interval?: string | null;
    seats?: number | null;
  };
  subscription_created: {
    plan: string;
    target_workspace_id: string;
    billing_interval?: string | null;
    seats?: number | null;
  };
  subscription_converted: {
    plan: string;
    target_workspace_id: string;
    billing_interval?: string | null;
    seats?: number | null;
  };
  subscription_cancelled: {
    plan: string;
    target_workspace_id: string;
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
  workspace_calls_settings_changed: {
    setting: "recap_emails" | "consistency_checks";
    enabled: boolean;
  };
  workspace_public_links_changed: {
    enabled: boolean;
    revoked_link_count: number;
    revoked_recap_count: number;
  };
  workspace_member_auto_joined: {
    join_kind: "signup" | "prompt";
    target_member_id: string;
    $set_once: {
      first_workspace_member_created_at: Date;
    };
  };
  domain_join_offer_dismissed: {
    target_workspace_id: string;
  };
  domain_join_offer_dismissal_cleared: {
    target_workspace_id: string;
  };
  agent_coding_pull_request_opened: CodingPullRequestProperties &
    CodingCommitAttributionProperties & {
      commits_published: number;
      outcome: AgentCodingPullRequestOutcome;
      workspace_configuration_offered: boolean;
      salvage: boolean;
    };
  agent_coding_pull_request_updated: CodingPullRequestProperties &
    CodingCommitAttributionProperties & {
      commits_published: number;
      outcome: AgentCodingPullRequestOutcome;
      salvage: boolean;
    };
  agent_coding_pull_request_merged: CodingPullRequestProperties;
  agent_coding_pull_request_marked_ready: CodingPullRequestProperties & {
    already_ready: boolean;
  };
  agent_coding_pull_request_closed: CodingPullRequestProperties & {
    already_closed: boolean;
    with_comment: boolean;
  };
  agent_coding_branch_pushed: {
    conversation_id: string;
    repository_id: string;
    outcome: AgentCodingBranchPushOutcome;
    adopted: boolean;
    created: boolean;
    forced: boolean;
    handed: boolean;
    workflows: boolean;
    commits_pushed: number;
    auto_published: boolean;
    initial_commit: boolean;
  };
  agent_coding_branch_push_refused: {
    conversation_id: string;
    repository_id: string;
    reason: AgentCodingBranchPushRefusal;
    auto_published: boolean;
    initial_commit: boolean;
  };
  agent_coding_configuration_pull_request_opened: CodingPullRequestProperties &
    CodingCommitAttributionProperties;
  agent_coding_preview_activated: PreviewOutcomeProperties;
  agent_coding_preview_unpublished: PreviewOutcomeProperties;
  agent_coding_preview_activation_failed: PreviewOutcomeProperties;
  agent_coding_command_completed: {
    conversation_id: string;
    command_id: string;
    task_id?: string;
    repository_id?: string;
    mode: string;
    outcome: CodingCommandOutcome;
    exit_code?: number;
    duration_ms?: number;
    output_bytes?: number;
  };
  agent_coding_cache_bypass_changed: {
    conversation_id: string;
    repository_id: string;
    cache_bypassed: boolean;
  };
  agent_coding_repository_opened: {
    conversation_id: string;
    repository_id: string;
    empty_repository: boolean;
    setup_async: boolean;
    setup_duration_ms?: number;
    setup_warning_count?: number;
  };
  agent_coding_branch_started: {
    conversation_id: string;
    repository_id: string;
    previous_pull_request: boolean;
  };
  agent_task_completed: {
    conversation_id: string;
    task_id: string;
    kind: "repository_setup";
    outcome: "completed" | "failed" | "cancelled" | "lost";
    duration_ms?: number;
    repository_id?: string;
    async: boolean;
  };
  agent_coding_setup_failed: {
    conversation_id: string;
    repository_id: string;
    failing_stage: AgentCodingSetupStage;
  };
  agent_coding_terminal_connected: {
    conversation_id: string;
    tab_id: string;
    cols: number;
    rows: number;
  };
  agent_coding_sandbox_woken: {
    conversation_id: string;
    outcome: AgentCodingWakeOutcome;
    duration_ms: number;
    failure_reason?: AgentCodingWakeFailureReason;
  };
  agent_task_outcome_recorded: {
    conversation_id: string;
    stream_id: string;
    outcome: AgentTaskOutcome;
    declared_after_nudge: boolean;
    post_id?: string;
    duration_ms: number;
    model_id: string;
    model_provider: string;
    agent_kind: ConversationType;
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
    tool_name: "createConnection" | "multiChoice";
    resolution: "answered" | "rejected";
    agent_kind: ConversationType;
  };
  agent_tool_approval_decided: {
    conversation_id: string;
    approval_id: string;
    tool_call_id: string;
    app_id?: string;
    connector_id?: string;
    decision: "approved" | "denied" | "expired";
    ended_by: "member" | "timeout" | "turn_stopped";
    wait_ms: number;
    agent_kind: ConversationType;
  };
  agent_tool_input_resolved: {
    conversation_id: string;
    request_id: string;
    tool_call_id: string;
    connector_id: string;
    resolution: "answered" | "declined" | "expired";
    ended_by: "member" | "timeout" | "turn_stopped";
    field_count: number;
    wait_ms: number;
  };
  agent_queue_resumed: {
    conversation_id: string;
  };
  agent_conversation_compacted: {
    conversation_id: string;
    agent_kind: ConversationType;
    system_event_id: string;
    outcome: "compacted" | "abandoned" | "already_settled";
    reason?: AgentCompactionAbandonReason;
    tokens_before?: number;
    trigger: "manual" | "automatic";
  };
  agent_history_event_skipped: {
    conversation_id: string;
    event_id: string;
    event_kind: AgentHistoryEventKind;
    reason: AgentHistoryEventSkipReason;
    load_purpose: AgentHistoryLoadPurpose;
  };
  agent_todo_list_completed: {
    conversation_id: string;
    todo_list_version: string;
    todo_count: number;
  };
  agent_memory_extracted: AgentMemoryKindCounts & {
    source_kind: AgentMemorySourceKind;
    trigger: AgentMemoryExtractionTrigger;
    conversation_id?: string;
    post_id?: string;
    mode: AgentMemoryExtractionMode;
    coding_conversation: boolean;
    message_count: number;
    tool_evidence_parts: number;
    tool_evidence_chars: number;
    added: number;
    superseded: number;
    skipped_duplicate: number;
    dedup_near_skipped: number;
    dedup_near_superseded: number;
    blocked_by_forget: number;
    dropped_invalid: number;
    dropped_secret: number;
    core_salience_cap: number;
    salience_core: number;
    salience_useful: number;
    salience_detail: number;
    entity_count: number;
    relation_count: number;
    due_on_count?: number;
    member_scope_count: number;
    circle_scope_count: number;
    workspace_scope_count: number;
    repository_scope_count: number;
    repair_attempted: boolean;
    window_truncated: boolean;
    duration_ms: number;
    model_id: string;
    model_provider: string;
    billed_to: AgentMemoryBilledTo;
    subscription_fallback_reason?: string;
    prompt_version: string;
  };
  memory_extraction_gated: {
    source_kind: AgentMemoryGateSourceKind;
    trigger: AgentMemoryExtractionTrigger;
    mode: AgentMemoryExtractionMode;
    extract: boolean;
    reason: AgentMemoryGateReason;
    probability?: number;
    threshold: number;
    model: string;
    questions_version: string;
    input_tokens?: number;
    output_tokens?: number;
    duration_ms: number;
    message_count: number;
  };
  agent_memory_consolidated: {
    groups: number;
    merged: number;
    promoted: number;
    retired: number;
    conflicts: number;
    model_calls: number;
    cost_usd: number;
    duration_ms: number;
    skipped_reason?: AgentMemoryConsolidationSkipReason;
  };
  agent_memory_mirrored_from_decision: {
    post_id: string;
    decision_id: string;
    target_circle_id: string;
    operation: "added" | "superseded" | "unchanged";
    added: number;
    superseded: number;
    skipped_duplicate: number;
    blocked_by_forget: number;
    duration_ms: number;
  };
  agent_memory_mirrored_from_call: {
    call_id: string;
    post_id: string;
    target_circle_id: string;
    transcript_version: number;
    commitments: number;
    agreements: number;
    counterpart_promises: number;
    counterpart_facts: number;
    told_counterpart: number;
    kept_by_call: number;
    added: number;
    superseded: number;
    retracted: number;
    skipped_duplicate: number;
    blocked_by_forget: number;
    duration_ms: number;
  };
  agent_memory_profile_refreshed: {
    scope_kind: AgentMemoryScopeKind;
    summary_kind: AgentMemoryProfileSummaryKind;
    fact_count: number;
    facts_revision: number;
    summarized_revision: number;
    summary_length: number;
    duration_ms: number;
    model_id?: string;
    model_provider?: string;
    billed_to?: AgentMemoryBilledTo;
    subscription_fallback_reason?: string;
    prompt_version: string;
    target_member_id?: string;
    target_circle_id?: string;
    repository_id?: string;
  };
  agent_memory_knowhow_refreshed: {
    fact_count: number;
    narrative_length: number;
    rejected_reason?: string;
    model_id: string;
    duration_ms: number;
  };
  agent_memory_forgotten: {
    forget_surface: AgentMemoryForgetSurface;
    scope_kind: AgentMemoryScopeKind;
    kind: AgentMemoryKind;
    age_days: number;
    repository_id?: string;
  };
  agent_memory_remembered_manually: {
    conversation_id?: string;
    scope_kind: AgentMemoryScopeKind;
    kind: AgentMemoryKind;
    has_subject_member: boolean;
    target_circle_id?: string;
    repository_id?: string;
    remember_surface?: AgentMemoryRememberSurface;
  };
  memory_promoted: {
    kind: AgentMemoryKind;
    from_scope: "member";
    to_scope: "circle" | "workspace";
    source: "agent";
  };
  coding_session_recalled: {
    trigger: "startup" | "prompt" | "background" | "compact" | "resume" | "subagent";
    outcome: "complete" | "partial";
    context_chars: number;
    invalidated_count: number;
    duration_ms: number;
    host: AgentCodingSessionHost;
    memory_count: number;
    profile_count: number;
    repository_id?: string;
    has_branch: boolean;
  };
  coding_session_ingested: {
    host: AgentCodingSessionHost;
    event_count: number;
    repository_id?: string;
  };
  agent_memory_backfill_completed: {
    target_workspace_id: string;
    backfill_run_id: string;
    include_posts: boolean;
    dry_run: boolean;
    conversations_processed: number;
    failed: number;
    posts_processed: number;
    decisions_mirrored: number;
    added: number;
    superseded: number;
    skipped_duplicate: number;
    dropped_invalid: number;
    duration_ms: number;
  };
  post_hint_generated: {
    post_id: string | null;
    reply_id: string;
    status: "answered" | "none" | "failed";
    citation_count: number;
    latency_ms: number;
  };
  post_resource_dismissed: {
    post_id: string;
    provider: string;
    group: "linked" | "related";
  };
  post_link_dismissed: {
    post_id: string;
    linked_post_id: string;
    kind: "mention" | "memory" | "similar";
  };
  agent_memory_contradiction_surfaced: {
    conversation_id: string;
    previous_memory_id: string;
    new_memory_id: string;
  };
  agent_answer_style_learned: {
    source: "extraction" | "feedback";
    conversation_id: string;
    message_id: string | null;
    recorded: boolean;
    superseded: number;
  };
  decision_published: {
    post_id: string;
    decision_run_id: string;
    decision_id?: string;
    post_event_id?: string;
    latency_ms: number;
    delivery_incomplete: boolean;
    participant_count: number;
    action_owner_count: number;
    resource_count: number;
    resource_cited_count: number;
    call_resource_count: number;
    call_cited_count: number;
    resource_citation_count: number;
    resource_partial_count: number;
    resource_unavailable_count: number;
  };
  decision_failed: {
    post_id: string;
    decision_run_id: string;
    failure_code:
      | "gathering-failed"
      | "conversation-too-large"
      | "pipeline-version-mismatch"
      | "extraction-failed"
      | "insufficient-context"
      | "composition-failed"
      | "publication-delivery-incomplete";
    stage?:
      | "queued"
      | "gathering"
      | "extracting"
      | "composing"
      | "publishing"
      | "published"
      | "insufficient"
      | "failed"
      | "superseded";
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
    decision_run_id: string;
    post_id: string;
  };
  call_scheduled: {
    call_id: string;
    post_id: string;
    invitee_member_count: number;
    invite_email_count: number;
    lead_minutes: number;
    source: CallScheduleSource;
  };
  call_started: {
    call_id: string;
    post_id: string;
    scheduled: boolean;
    starter_kind: "member" | "external";
    origin: "call" | "room";
  };
  call_joined:
    | { call_id: string; participant_kind: "member" | "guest" }
    | { call_id: string; participant_kind: "external"; target_connection_id: string };
  call_chat_message_sent: {
    call_id: string;
    participant_kind: CallChatParticipantKind;
    custom_emoji_count: number;
  };
  call_chat_reacted: {
    call_id: string;
    participant_kind: CallChatParticipantKind;
    action: "added" | "removed";
    emoji_kind: "standard" | "custom";
  };
  call_quote_posted: CallQuotePostedProperties;
  call_ended: {
    call_id: string;
    duration_seconds: number;
    participant_count: number;
    guest_count: number;
    end_reason: "roomFinished" | "endedByMember" | "maxDuration" | "neverJoined";
  };
  call_cancelled: {
    call_id: string;
    lead_minutes: number;
  };
  dm_call_started: {
    call_id: string;
  };
  dm_call_scheduled: {
    call_id: string;
    lead_minutes: number;
  };
  dm_call_ring_outcome: {
    call_id: string;
    outcome: DmCallRingOutcome;
    ring_seconds: number;
  };
  dm_call_ended: {
    call_id: string;
    duration_bucket: DmCallDurationBucket;
    off_record: boolean;
  };
  call_invite_sent: {
    call_id: string;
    kind: "invite" | "cancel" | "moved";
  };
  call_rescheduled: {
    call_id: string;
    lead_minutes: number;
    shift_minutes: number;
    duration_changed: boolean;
  };
  call_rsvp_recorded: {
    call_id: string;
    participant_kind: "member" | "guest";
    response: "going" | "maybe" | "declined";
    source: "app" | "email" | "calendar";
  };
  call_recap_sent_to_guests: {
    call_id: string;
    guest_count: number;
    source: "auto" | "manual";
  };
  call_recap_opened: {
    call_id: string;
    source: "guest" | "share";
  };
  call_share_banner_shown: {
    call_id: string;
    banner_surface: "recap" | "rsvp";
    other_workspace: boolean;
  };
  call_recap_shared: {
    call_id: string;
  };
  call_recap_unshared: {
    call_id: string;
  };
  call_recap_deleted: {
    call_id: string;
  };
  public_link_created: PublicLinkSourceEventProperties & {
    include_replies: boolean;
    include_people: boolean;
  };
  public_link_rotated: PublicLinkSourceEventProperties & {
    include_replies: boolean;
    include_people: boolean;
  };
  public_link_stopped: PublicLinkSourceEventProperties & {
    stopped_by: "sharer" | "admin" | "audience_moved" | "refresh_failed";
  };
  public_link_opened: PublicLinkEventProperties & {
    link_shape: PublicLinkShape;
  };
  public_link_conversion_started: PublicLinkEventProperties;
  public_link_workspace_created: PublicLinkEventProperties & {
    target_workspace_id: string;
  };
  call_off_record_toggled: {
    call_id: string;
    on: boolean;
  };
  call_renamed: {
    call_id: string;
  };
  call_summary_ready: {
    call_id: string;
    transcript_minutes: number;
    segment_count: number;
    chunked: boolean;
    degraded: boolean;
    primary_purpose: "decide" | "explore" | "review" | "sync" | "learn" | "pitched" | "assess";
    topic_count: number;
    external: boolean;
  };
  call_transcript_failed: {
    call_id: string;
    category: "listener";
  };
  call_debrief_written: {
    call_id: string;
    lede: boolean;
    annotation_count: number;
    carried_count: number;
  };
  call_listener_started: {
    call_id: string;
    tracks: number;
  };
  call_listener_dropped: {
    call_id: string;
    reason: "deepgram" | "room" | "worker_shutdown" | "lease_lost" | "internal";
  };
  call_transcript_live_minutes: {
    call_id: string;
    minutes: number;
    tracks: number;
    segment_count: number;
  };
  call_echo_shown: {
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
  call_do_it_finished: {
    call_id: string;
    outcome: "done" | "failed";
    seconds: number;
  };
  call_note_recorded: {
    call_id: string;
    queued_initiation: boolean;
    scope: "circle" | "member";
  };
  call_live_item_confirmed: {
    call_id: string;
    kind: CallLiveItemKind;
    owner_kind: "member" | "guest" | "external" | "none";
  };
  call_live_item_dismissed: {
    call_id: string;
    kind: CallLiveItemKind;
  };
  call_live_item_reassigned: {
    call_id: string;
    kind: CallLiveItemKind;
  };
  counterpart_promise_kept: {
    call_id: string;
    via: "call" | "tap";
  };
  counterpart_promise_overdue_notified: {
    call_id: string;
  };
  voice_memo_sent: {
    memo_id: string;
    memo_surface: VoiceMemoSurface;
    duration_bucket: VideoDurationBucket;
  };
  voice_memo_transcribed: {
    memo_id: string;
    latency_bucket: VoiceMemoLatencyBucket;
    voices: number;
    identified: number;
  };
  voice_memo_transcription_failed: {
    memo_id: string;
    reason: VoiceMemoFailureReason;
  };
  call_speakers_resolved: {
    call_id: string;
    voices: number;
    auto: number;
    confirmed: number;
    unknown: number;
    merged: number;
  };
  voice_speaker_labeled: {
    source: "call" | "memo";
    speaker: "voice" | "guest";
    person: "existing" | "new";
    relabel: boolean;
    minutes_since_end: number | null;
  };
  person_merged: {
    reason: "email" | "name" | "voice" | "manual";
  };
  voice_forgotten: {
    scope: "self" | "other";
  };
  external_wait_resolved: {
    mechanism: "auto" | "relayed" | "manual";
    target: "wait" | "promise";
  };
  external_promise_overdue_notified: {
    person_promise_id: string;
  };
  counterpart_promise_nudged: {
    call_id: string;
  };
  call_agenda_built: {
    call_id: string;
    questions: number;
    promises: number;
    points: number;
  };
  call_agenda_item_covered: {
    call_id: string;
    kind: "question" | "promise" | "point";
    via: "kept" | "model";
  };
  call_agenda_cleared: {
    call_id: string;
    item_count: number;
  };
  call_nudge_sent: {
    call_id: string;
    reason: "topic" | "asked";
  };
  call_transcript_indexed: {
    call_id: string;
    transcript_version: number;
    turn_count: number;
    chat_count: number;
  };
  call_context_served: {
    call_id: string;
    settled: number;
    owners: number;
    open_commitments: number;
    last_call: boolean;
    related: number;
  };
  call_reminder_sent: {
    call_id: string;
    invite_count: number;
    last_time_source: "previous_call" | "decision" | "work_state" | "none";
  };
  connection_started: {
    toolkit_slug: string;
    scope: ConnectionScope;
  };
  connection_refresh_failed: {
    toolkit_slug: string;
    scope: ConnectionScope;
    reason: "reauthentication_required" | "provider_unavailable";
  };
  integration_emoji_provisioned: {
    toolkit_slug: string;
    scope: ConnectionScope;
    outcome: "created" | "already_present" | "failed";
    source: "connect" | "settings";
  };
  circle_connector_linked: {
    target_circle_id: string;
    provider: string;
    external_id: string;
    linked: boolean;
    history_days?: 30 | 90 | 365;
  };
  connector_write_back_posted: {
    provider: string;
    target_kind: "issue" | "pull_request";
    context_count: number;
    mentioned_count: number;
    trigger: "post_link" | "provider_event";
    edited: boolean;
  };
  connector_backfill_completed: {
    provider: string;
    imported: number;
    total: number | null;
    duration_ms: number;
    window_days: number;
    clamped: boolean;
    skipped_reason?: "unpaid" | "not_connected";
  };
  integration_history_changed: {
    provider: string;
    scope: "default" | "link";
    days: 30 | 90 | 365;
    links: number;
    reimport: boolean;
  };
  granola_webhook_registered: {
    registered: boolean;
    reason?: "plan" | "scope";
  };
  workspace_connector_linked: {
    provider: string;
    external_id: string;
    linked: boolean;
    history_days?: 30 | 90 | 365;
  };
  connector_comment_back_set: {
    provider: string;
    external_id: string;
    scope: "circle" | "workspace";
    enabled: boolean;
  };
  model_provider_connect_started: {
    model_provider: string;
    flow_kind: string;
    owner: "personal" | "workspace";
  };
  model_provider_connected: {
    model_provider: string;
    flow_kind: string;
    email_domain?: string;
    is_additional_account: boolean;
    account_count: number;
    $set_once?: {
      first_model_provider_connected_at: Date;
    };
  };
  model_provider_connect_failed: {
    model_provider: string;
    flow_kind: string;
    owner: "personal" | "workspace";
    reason: ModelOauthError["_tag"];
  };
  model_provider_disconnected: {
    model_provider: string;
    remaining_accounts: number;
  };
  workspace_model_account_connected: {
    model_provider: ModelProvider;
    flow_kind: SetupFlowKind;
  };
  workspace_model_account_removed: {
    model_provider: ModelProvider;
  };
  workspace_model_account_shared: {
    model_provider: ModelProvider;
    reserve_percent: ModelShareReserve;
  };
  workspace_model_account_unshared: {
    model_provider: ModelProvider;
    by: "sharer" | "admin";
  };
  workspace_model_account_lapsed: {
    model_provider: ModelProvider;
    owner_kind: Exclude<ModelAccountOwnerKind, "member">;
  };
  model_limit_schedule_changed: {
    change: ModelLimitScheduleAnalyticsChange;
    reset_minute: number;
    weekday_count: number;
    model_providers: readonly string[];
  };
  model_window_warmup_finished: {
    model_provider: string;
    outcome: ModelWarmupAnalyticsOutcome;
    send_delay_seconds: number;
  };
  mcp_client_connected: {
    mcp_client_id: string;
    target_workspace_id: string;
    is_rebind: boolean;
  };
  mcp_client_disconnected: {
    mcp_client_id: string;
  };
  mcp_connector_added: {
    connector_id: string;
    connector_kind: "app" | "custom";
    registration_mode: "static" | "cimd" | "dcr" | "reintersect_auth";
  };
  mcp_connection_connected: {
    connector_id: string;
    connection_id: string;
    connector_kind: "app" | "custom";
    registration_mode: "static" | "cimd" | "dcr";
    reconnect: boolean;
    scope_widened: boolean;
    from_agent: boolean;
  };
  mcp_connection_failed: {
    connector_id: string;
    connector_kind: "app" | "custom";
    registration_mode: "static" | "cimd" | "dcr";
    reason: McpConnectionFailureReason;
    reconnect: boolean;
    from_agent: boolean;
  };
  mcp_connector_removed: {
    connector_id: string;
    connector_kind: "app" | "custom";
    connection_count: number;
  };
  mcp_connection_disconnected: {
    connector_id: string;
    connector_kind: "app" | "custom";
  };
  mcp_tool_call_completed: {
    connector_id: string;
    conversation_id?: string;
    tool_call_id: string;
    agent_kind: McpToolAgentKind;
    status: "completed" | "connection-required" | "scope-required" | "input-required" | "failed";
    failure_reason?:
      | "unavailable"
      | "timeout"
      | "blocked"
      | "too-large"
      | "protocol"
      | "tool-not-found"
      | "stale";
    is_error: boolean;
    read_only: boolean;
    attended: boolean;
  };
  composio_tool_call_completed: {
    toolkit: string;
    tool_slug: string;
    conversation_id?: string;
    tool_call_id: string;
    item_index: number;
    agent_kind: McpToolAgentKind;
    status: ComposioToolCallStatus;
    blocked: boolean;
    read_only: boolean;
    attended: boolean;
  };
  api_key_created: {
    api_key_id: string;
    expires_in?: string;
    access?: string;
  };
  api_key_revoked: { api_key_id: string };
  api_key_deleted: { api_key_id: string };
  activity_item_done: {
    reason: ActivityReason;
    via: ActivityDoneVia;
  };
  activity_item_snoozed: {
    preset: ActivitySnoozePreset | null;
    source: TimeInputSource;
  };
  activity_item_read: {
    subject_kind: ActivitySubjectKind;
    reason: ActivityReason;
    has_open_request: boolean;
  };
  activity_item_marked_unread: {
    subject_kind: ActivitySubjectKind;
  };
  activity_item_deleted: {
    subject_kind: ActivitySubjectKind;
    reason: ActivityReason;
    had_open_request: boolean;
  };
  activity_bulk_marked_read: {
    affected: number;
  };
  activity_bulk_deleted_read: {
    affected: number;
    kept: number;
  };
  activity_bulk_undone: {
    kind: ActivityBulkActionKind;
    restored: number;
  };
  home_brief_feedback: {
    useful: boolean;
  };
  cli_login_completed: { api_key_id: string };
  notification_created: {
    notification_id: string;
    notification_type: NotificationAnalyticsType;
  };
  notification_sent: {
    notification_id: string;
    notification_type: NotificationAnalyticsType;
    ephemeral: boolean;
    channel: "web_push" | "expo_push";
  };
  notification_relevance_scored: {
    notification_type: string;
    post_id: string;
    reply_count: number;
    recipient_count: number;
    scored_count: number;
    relevant_count: number;
  };
  search_result_opened: {
    query_length: number;
    result_type:
      | "post"
      | "circle"
      | "member"
      | "decision"
      | "file"
      | "agent_conversation"
      | "link"
      | "app_object"
      | "action";
    search_surface?: "palette" | "mentions";
    target_post_id?: string;
    target_circle_id?: string;
    target_member_id?: string;
    target_decision_id?: string;
    target_file_upload_id?: string;
    target_agent_conversation_id?: string;
    target_action_id?: string;
    target_app_id?: string;
  };
  post_draft_saved: {
    draft_id: string;
    target_circle_id?: string;
  };
  post_draft_discarded: {
    draft_id: string;
    target_circle_id?: string;
  };
  favorite_added: FavoriteEventProperties;
  favorite_removed: FavoriteEventProperties;
  favorite_moved: FavoriteEventProperties & {
    method?: "drag" | "menu";
    from_index: number;
    to_index: number;
  };
  file_uploaded: {
    file_id: string;
    content_type?: string;
    byte_size?: number;
  };
  file_download_url_issued: {
    file_id: string;
    format?: "jpeg" | "original";
  };
  invite_accepted_for_inviter: {
    invitation_id: string;
    target_member_id: string;
  };
  video_upload_created: {
    file_upload_id: string;
    byte_size: number;
    content_type: string;
  };
  video_asset_ready: {
    file_upload_id: string;
    source: VideoAssetSource;
    duration_seconds: number;
    duration_bucket: VideoDurationBucket;
    resolution_tier: string | null;
    orientation: VideoOrientation;
    processing_seconds: number;
  };
  video_asset_failed: {
    file_upload_id: string;
    source: VideoAssetSource;
    stage: "upload" | "processing" | "ingest";
    reason: "invalid_input" | "timed_out" | "provider";
  };
  video_transcript_ready: {
    file_upload_id: string;
    cue_count: number;
    duration_bucket: VideoDurationBucket;
  };
  video_transcript_failed: {
    file_upload_id: string;
    category: "mux" | "storage";
  };
  video_moment_reaction_added: {
    file_upload_id: string;
    emoji: string;
    emoji_kind: ReactionEmojiKind;
    location: "post" | "reply" | "draft";
    post_id: string | null;
    moment_seconds: number;
  };
  import_started: {
    import_id: string;
    provider: ChatImportProviderValue;
    source: ChatImportAnalyticsSource;
  };
  import_circles_confirmed: {
    import_id: string;
    provider: ChatImportProviderValue;
    kept: number;
    merged: number;
    skipped: number;
    folded: number;
    circles_to_create: number;
    skipped_inactive: number;
    suggestions_accepted: number;
    probed: number;
    worth_a_look_shown: number;
    worth_a_look_moved: number;
    worth_a_look_kept: number;
    merges: number;
    circles_created_from_selection: number;
    brought_back: number;
    private_channels: number;
    private_channels_widened: number;
    circles_widened: number;
    private_threads: number;
    private_threads_included: number;
    chat_circles?: number;
    conversation_circles?: number;
    existing_circles?: number;
    kinds_changed?: number;
  };
  import_circles_proposed: {
    import_id: string;
    provider: ChatImportProviderValue;
    request: number;
    source: "pipeline" | "empty";
    circles: number;
    folded: number;
    skipped: number;
    inactive: number;
    bot_feeds: number;
    bot_feeds_from_evidence: number;
    flagged: number;
    merged_for_cap: number;
    escalated: number;
    probe_queued: number;
    sweep_pages: number;
    sweep_coverage_days: number;
    cost_usd: number | null;
    map_ms: number;
    naming_ms: number;
    escalation_ms: number;
    assemble_ms: number;
    chat_circles?: number;
    conversation_circles?: number;
    existing_matches?: number;
    kind_questions?: number;
  };
  import_circles_created: {
    import_id: string;
    provider: ChatImportProviderValue;
    circles: number;
    public_circles: number;
    private_circles: number;
    duration_ms: number;
  };
  import_people_invited: {
    import_id: string;
    provider: ChatImportProviderValue;
    invited: number;
    matched_existing: number;
    matched_by_admin?: number;
    suggested_matches: number;
    suggestions_accepted: number;
    suggestions_dismissed: number;
    failed: number;
  };
  import_member_suggestions_ready: {
    import_id: string;
    provider: ChatImportProviderValue;
    members_considered: number;
    suggestions: number;
  };
  import_announced: {
    import_id: string;
    provider: ChatImportProviderValue;
    channels: number;
    failed_channels: number;
  };
  import_partners_confirmed: {
    import_id: string;
    provider: "slack";
    offered: number;
    connected: number;
  };
  import_partner_invites_posted: {
    import_id: string;
    provider: "slack";
    posted: number;
    failed: number;
  };
  import_export_uploaded: {
    import_id: string;
    provider: ChatImportProviderValue;
    parts: number;
    bytes: number;
  };
  import_export_retention_changed: {
    import_id: string;
    provider: ChatImportProviderValue;
    keep_export: boolean;
    parts_deleted: number;
  };
  import_messages_completed: {
    history_mode: "archive" | "chat";
    import_id: string;
    provider: ChatImportProviderValue;
    circles: number;
    messages: number;
    threads: number;
    window_days: number;
    channels_failed: number;
    duration_ms: number;
  };
  import_threads_promoted: {
    import_id: string;
    provider: ChatImportProviderValue;
    circles: number;
    threads: number;
    replies: number;
    chat_messages?: number;
  };
  import_structure_completed: {
    import_id: string;
    provider: ChatImportProviderValue;
    circles: number;
    messages: number;
    messages_structured: number;
    conversations: number;
    spent_usd: number;
    duration_ms: number;
  };
  import_reply_chains_classified: {
    import_id: string;
    provider: ChatImportProviderValue;
    candidates: number;
    accepted: number;
    attached_to_threads: number;
    failed: number;
  };
  import_channel_folded: {
    import_id: string;
    provider: ChatImportProviderValue;
    replies: number;
    bot_replies: number;
    outcome: ChatImportFoldAnalyticsOutcome;
  };
  import_files_completed: {
    import_id: string;
    provider: ChatImportProviderValue;
    files: number;
    bytes: number;
    skipped: number;
    failed: number;
  };
  import_emoji_imported: {
    import_id: string;
    provider: ChatImportProviderValue;
    imported: number;
    skipped: number;
  };
  import_emoji_scoped: {
    import_id: string;
    provider: ChatImportProviderValue;
    scoped: number;
    considered: number;
  };
  import_dms_imported: {
    import_id: string;
    provider: ChatImportProviderValue;
    conversations: number;
    messages: number;
  };
  import_memory_completed: {
    import_id: string;
    provider: ChatImportProviderValue;
    units: number;
    posts: number;
    windows: number;
    memories_added: number;
    capped: boolean;
    duration_ms: number;
  };
  import_failed: {
    import_id: string;
    provider: ChatImportProviderValue;
    stage: ChatImportAnalyticsStage;
    reason: ChatImportAnalyticsFailureReason;
  };
  import_join_claimed: {
    import_id: string;
    provider: "discord";
    circles: number;
    messages: number;
    already_member: boolean;
  };
  circle_connection_created: {
    target_circle_id: string;
    target_connection_id: string;
    backfill: ConnectAnalyticsBackfill;
    via: "member" | "home";
  };
  circle_connection_peer_joined: {
    target_connection_id: string;
    peer_kind: ConnectPeerKind;
    via: "invite" | "conversion" | "home";
  };
  connect_chat_installed: {
    target_connection_id: string;
    provider: ConnectChatProvider;
    channel_kind: ConnectChatChannelKind;
    private_channel: boolean;
    resumed: boolean;
  };
  connect_conversation_mirrored: {
    target_connection_id: string;
    direction: "inbound" | "outbound";
    peer_kind: ConnectPeerKind;
  };
  connect_message_media_mirrored: {
    target_connection_id: string;
    peer_kind: "discord";
    operation: "insert" | "update";
    image_count: number;
  };
  connect_decision_card_posted: {
    target_connection_id: string;
    peer_kind: ConnectPeerKind;
  };
  connect_delivery_dead_lettered: {
    target_connection_id: string;
    peer_kind: ConnectPeerKind;
    reason: string;
  };
  circle_connection_disconnected: {
    target_connection_id: string;
    by: "host" | "peer";
    peer_kind: ConnectPeerKind;
    reason: string;
  };
  connect_link_rotated: {
    target_connection_id: string;
  };
  connect_chat_command_used: {
    target_connection_id: string;
    provider: ConnectChatProvider;
    command: ConnectChatCommandName;
  };
  connect_chat_forget_me_used: {
    target_connection_id: string;
    provider: ConnectChatProvider;
  };
  connect_view_gate_shown: {
    target_connection_id: string;
    provider: ConnectChatProvider;
  };
  connect_view_signed_in: {
    target_connection_id: string;
    provider: ConnectChatProvider;
    result: "granted" | "not_member" | "failed";
  };
  connect_workspace_created_from_invite: {
    target_connection_id: string;
  };
  internal_reply_created: {
    target_circle_id: string;
  };
  connect_view_opened: {
    target_connection_id: string;
    kind: "circle" | "conversation" | "call";
    opened_from?: "slack_card" | "discord_card";
  };
  connect_conversion_started: {
    target_connection_id: string;
  };
  connect_call_mirrored: {
    target_connection_id: string;
    peer_kind: ConnectPeerKind;
    call_status: "scheduled" | "live" | "ended" | "cancelled";
  };
  connect_call_summary_mirrored: {
    target_connection_id: string;
    peer_kind: ConnectPeerKind;
  };
  connect_join_path_chosen: {
    target_connection_id: string;
    path: ConnectChatProvider;
  };
  connect_conversion_path_chosen: {
    target_connection_id: string;
    provider: ConnectChatProvider;
    choice: "reintersect" | "stay";
    by: "admin" | "deadline";
  };
  story_created: {
    story_id: string;
    audience_kind: StoryAudienceKind;
    created_by: "machine" | "person";
    source_count: number;
    unit_kinds: readonly StorySourceKind[];
  };
  story_detection_ran: {
    room_kind: StoryAudienceKind;
    units: number;
    clusters: number;
    created: number;
    joined: number;
    one_off: number;
    merged: number;
    judge_calls: number;
    cost_usd: number;
  };
  story_updated: {
    story_id: string;
    reason: StoryRevisionReason;
    passes: number;
    gate_passes: number;
    ops_applied: number;
    ops_dropped: number;
    sentences: number;
    citations: number;
    message_runs: number;
    voice_rewritten: boolean;
    repaired: boolean;
    overrode_human: boolean;
    words_before: number;
    words_after: number;
    model: string;
    cost_usd: number;
    steps: number;
    latency_ms: number;
  };
  story_phase_changed: {
    story_id: string;
    from_phase: StoryPhase;
    to_phase: StoryPhase;
    cause: "machine" | "person" | "sweep";
  };
  story_agent_segment_written: StoryAgentSegmentProperties;
  story_steer_applied: StoryAgentSegmentProperties;
  story_edit_recorded: {
    story_id: string;
    region: "title" | "now" | "history" | "body";
    block_created: boolean;
    edited_agent_text: boolean;
  };
  story_brief_written: {
    trigger: "nightly" | "phaseChanges" | "created" | "viewer";
    members: number;
    distinct_keys: number;
    sentences: number;
    cost_usd: number;
  };
  story_audience_narrowed: {
    story_id: string;
    from_audience_kind: StoryAudienceKind;
    to_audience_kind: StoryAudienceKind;
  };
  story_distilled: {
    story_id: string;
    words_before: number;
    words_after: number;
    guidance_added: number;
    guidance_updated: number;
    guidance_retired: number;
    eras_folded: number;
    citations_removed: number;
    cost_usd: number;
  };
  story_corrected: {
    story_id: string;
    kind: StoryCorrectionKind;
    source_kind?: StorySourceKind;
  };
  story_reaction_added: {
    story_id: string;
    anchored: boolean;
    gated: boolean;
    emoji_kind: ReactionEmojiKind;
  };
  story_phase_set: {
    story_id: string;
    phase: StoryPhase;
    from_phase: StoryPhase;
  };
  story_agent_asked: {
    story_id: string;
    run_id: string;
    gated: boolean;
  };
  story_steered: {
    story_id: string;
    run_id: string;
    gated: boolean;
  };
  story_run_undone: {
    story_id: string;
    run_id: string;
    kind: StoryAgentRunKind;
    outcome: "undone" | "conflict" | "narrowed";
  };
  story_run_retried: {
    story_id: string;
    run_id: string;
    attempt: number;
  };
  story_update_requested: {
    story_id: string;
  };
  story_thread_requested: {
    story_id: string;
    retry: boolean;
    prompt_length?: number;
  };
  story_thread_created: {
    story_id: string;
    source_count: number;
  };
  story_guidance_edited: {
    story_id: string;
    action: "add" | "edit" | "retire";
  };
  story_content_narrowed: StoryContentGateProperties;
  story_content_widened: StoryContentGateProperties;
}

export type ConnectInternalDefaultOutcome = "kept" | "switched_off";

export type ConnectChatCommandName =
  | "help"
  | "status"
  | "link"
  | "disconnect"
  | "forget_me"
  | "unknown";

export type ConnectAnalyticsBackfill = "none" | "days30" | "all";

export type ChatImportProviderValue = "slack" | "discord";

export type ChatImportAnalyticsSource = "oauth" | "export";

export type ChatImportFoldAnalyticsOutcome = "folded" | "over_cap" | "no_messages" | "still_live";

export type ChatImportAnalyticsStage =
  | "oauth"
  | "snapshot"
  | "proposal"
  | "circles"
  | "export"
  | "messages"
  | "extras"
  | "files"
  | "finalize";

export type ChatImportAnalyticsFailureReason =
  | "access_denied"
  | "auth_revoked"
  | "scope_missing"
  | "enterprise_unsupported"
  | "rate_limited"
  | "provider_unavailable"
  | "workspace_mismatch"
  | "export_invalid"
  | "export_workspace_mismatch"
  | "export_too_large"
  | "export_markdown_rendered"
  | "storage_unavailable"
  | "missing_permissions"
  | "bot_removed"
  | "internal";

interface CodingPullRequestProperties {
  conversation_id: string;
  repository_id: string;
  pull_request_number: number;
}

export type AgentCodingPullRequestOutcome = "created" | "updated" | "recreated";

export type AgentCodingBranchPushOutcome = "pushed" | "up_to_date";

export type AgentCodingBranchPushRefusal =
  | "moved"
  | "attribution"
  | "protected"
  | "workflows"
  | "rejected"
  | "secret_files"
  | "github"
  | "environment";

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

export type AgentCodingWakeOutcome = "running" | "failed";

export type AgentCodingWakeFailureReason =
  | "environment_unavailable"
  | "actionable"
  | "provider"
  | "unexpected";

export type AgentTaskOutcome = "complete" | "failed" | "no_declaration" | "undeclared_after_nudge";

export type AgentHarnessSessionResetReason = "backup_missing" | "backup_unreadable";

export type AgentTurnWaitHoldKind = "monitor" | "agent" | "workflow";

export type AgentTurnWaitEndReason = "settled" | "limit" | "stopped" | "ended" | "interrupted";

export type AgentMemoryScopeKind = "member" | "circle" | "workspace" | "repository" | "pair";

export type AgentMemoryKind =
  | "personal"
  | "preference"
  | "profile"
  | "work_state"
  | "knowledge"
  | "commitment"
  | "decision";

export type AgentMemorySourceKind =
  | "agentConversation"
  | "codingCommand"
  | "codingSession"
  | "post"
  | "reply"
  | "decision"
  | "call"
  | "manual"
  | "connector"
  | "directMessage"
  | "app";

export type AgentMemoryExtractionMode = "personal" | "work";

export type AgentMemoryGateSourceKind =
  | "agent_chat"
  | "circle_conversation"
  | "coding_session"
  | "connector"
  | "call_transcript";

export type AgentMemoryGateReason =
  | "jev_positive"
  | "jev_negative"
  | "gate_disabled"
  | "jev_unavailable"
  | "jev_failed";

export type AgentMemoryExtractionTrigger =
  | "turn"
  | "post"
  | "reply"
  | "decision"
  | "backfill"
  | "coding_session"
  | "connector"
  | "call"
  | "smalltalk"
  | "direct_message";

export type AgentCodingSessionHost = "claudeCode" | "cursor" | "codex" | "opencode" | "other";

export type AgentMemoryProfileSummaryKind = "model" | "fallback";

export type AgentMemoryBilledTo = "reintersect" | "member_subscription";

export type AgentMemoryForgetSurface =
  | "settings"
  | "circle_settings"
  | "transcript"
  | "agent_tool"
  | "circle_agent"
  | "dm_agent";

export type AgentMemoryRememberSurface = "agent_conversation" | "circle_agent" | "dm_agent";

export type AgentMemoryConsolidationSkipReason = "unchanged";

interface AgentMemoryKindCounts {
  kind_personal: number;
  kind_preference: number;
  kind_profile: number;
  kind_work_state: number;
  kind_knowledge: number;
  kind_commitment: number;
  kind_decision: number;
  kind_answer_style?: number;
}

export type AgentConversationPurpose = "chat" | "execute";

export type AgentTurnTrigger =
  | "user"
  | "client_tool_result"
  | "queued_message"
  | "coding_continuation"
  | "agent_initiation";

export type AgentInitiationTrigger =
  | "commitment_due"
  | "work_fact_conflict"
  | "core_fact_expiring"
  | "memory_clarification"
  | "call_note"
  | "circle_private_reply";

export type AgentTurnResult = "answered" | "declined";

export type AgentTurnFailureOutcome =
  | "cancelled"
  | "failed"
  | "history_invalid"
  | "provider_error"
  | "worker_restart";

export type CircleAgentTrigger =
  | "explicit"
  | "implicit"
  | "checkBack"
  | "runReport"
  | "proactive"
  | "overlap"
  | "routine"
  | "watch";

export type CircleAgentRunReportOutcome = "complete" | "failed" | "waiting" | "undeclared";

export type CircleAgentPoolFallbackReason =
  | "pool_empty"
  | "pool_limited"
  | "pool_lapsed"
  | "pool_failed";

export type ProactiveAnalyticsLane = ProactiveLane | "overlap";

export type CircleAgentTurnOutcome =
  | "answer"
  | "run"
  | "decision"
  | "quiet"
  | "no_model"
  | "superseded"
  | "handoff"
  | "report"
  | "failed"
  | "reaction"
  | "chat"
  | "pointer"
  | "call";

export type DmAgentTrigger = "mention" | "inline_reply" | "edit";

export type DmAgentTurnOutcome =
  | "answer"
  | "run"
  | "handoff"
  | "call"
  | "reaction"
  | "report"
  | "no_model"
  | "paused"
  | "failed";

export type CallScheduleSource = "app" | "agent";

export type DmCallRingOutcome = "answered" | "declined" | "missed";

export type PromiseAnalyticsSource = "dm" | "circleChat" | "call";

export type PromiseDoneAnalyticsVia = "button" | "activity" | "recheck";

export type PromiseWithdrawnAnalyticsBy = "owner" | "counterpart";

export type PromiseRecheckAnalyticsPhase = "due" | "overdue" | "idle";

export type PromiseRecheckAnalyticsVerdict =
  | "stands"
  | "moved"
  | "closed"
  | "done"
  | "not_a_promise";

export type PromiseRecheckAnalyticsOutcome =
  | "applied"
  | "stood"
  | "nothing_new"
  | "under_cutoff"
  | "invalid"
  | "failed";

export type PromiseReopenedAnalyticsClosedBy = "reintersect" | "person";

export type FollowUpAnalyticsKind = "noReplyBy" | "remindMe";

export type DmCallDurationBucket =
  | "under_1m"
  | "1m_to_5m"
  | "5m_to_15m"
  | "15m_to_30m"
  | "30m_to_60m"
  | "over_60m";

export type CircleChatCorrectionKind = Exclude<
  ConversationCorrectionKind,
  "confirm_agreed" | "delete_conversation" | "remove_status"
>;

export type CallChatParticipantKind = "member" | "guest" | "external";

export type CallQuoteSource = "transcript" | "chat" | "summary";

interface CallQuotePostedBase {
  call_id: string;
  destination: "conversation" | "chat" | "dm";
  participant_kind: "member" | "guest";
}

type CallQuotePostedProperties = CallQuotePostedBase &
  (
    | { source: "transcript"; turn_count: number }
    | { source: Exclude<CallQuoteSource, "transcript"> }
  );

export type CircleAgentTurnFailureReason =
  | "model_failed"
  | "model_timeout"
  | "access_lost"
  | "write_failed"
  | "invalid_outcome"
  | "agents_paused"
  | "thread_busy"
  | "agent_unavailable"
  | "budget"
  | "invalid_anchor";

export type CircleAgentRunUnavailableReason =
  | "not_enabled"
  | "not_connected"
  | "signed_out"
  | "model_unavailable";

export type AgentProviderFailureCause = AIProviderCause["_tag"] | "unclassified";

export type AgentCompactionAbandonReason =
  | "nothing_to_compact"
  | "unanswered_tool_call"
  | "summarizer_failed"
  | "timed_out"
  | "interrupted"
  | "checkpoint_lost"
  | "job_failed";

export type AgentHistoryEventKind = "assistant_message" | "system_event";

export type AgentHistoryEventSkipReason = "invalid_ui_message" | "invalid_system_event_data";

export type AgentHistoryLoadPurpose = "generation" | "compaction";

export type ConnectionScope = "member" | "workspace";

export type McpConnectionFailureReason =
  | "access_denied"
  | "authorization_rejected"
  | "exchange_rejected"
  | "unreachable"
  | "unsupported_token_type"
  | "issuer_mismatch"
  | "session_mismatch"
  | "registration_failed"
  | "unavailable";

export type McpToolAgentKind = ConversationType | "circle_agent";

export type ComposioToolCallStatus = "succeeded" | "failed" | "timed-out";

export type IntegrationBlockInsertSource =
  | "slash"
  | "agent"
  | "api"
  | "message_action"
  | "clone"
  | "playground"
  | "command";

export type IntegrationBlockHostKind = "conversation" | "reply" | "message";

export type IntegrationReferenceResolveSource = "paste" | "search";

export type IntegrationBlockActorKind = "member" | "agent";

export type IntegrationBlockInputKind = "choice" | "select" | "toggle";

export type IntegrationBlockActionFailureReason =
  | AppDeliveryFailureCode
  | "invalid_tree"
  | "invalid_state"
  | "conflict";

export type ModelLimitScheduleAnalyticsChange = "enabled" | "disabled" | "updated";

export type ModelWarmupAnalyticsOutcome =
  | "started"
  | "already_running"
  | "no_session_window"
  | "needs_reconnect"
  | "limited"
  | "unverified"
  | "failed"
  | "missed";

export type CustomEmojiScope = "workspace" | "circle";

export type CircleBookmarkKind = "link" | "folder";

export type CircleBookmarkEmojiKind = "none" | "standard" | "custom";

export type CircleBookmarkMoveMethod = "drag" | "menu";

export type AppStreamDelivery = "digest" | "instant";

export type AppStreamSetting = "name" | "avatar" | "delivery";

export type AppStreamPayloadFormat = "reintersect" | "jsx" | "slack" | "github";

export type AppAnalyticsHosting = "self" | "reintersect";

export type AppAnalyticsDistribution = "private" | "link";

export type AppCreatedVia = "dashboard" | "cli" | "github_action" | "agent_builder";

export type HostedRepositoryAnalyticsKind = "app_source" | "agent_artifact";

export type HostedRepositoryAnalyticsProvider = "github" | "code_storage";

export type HostedRepositoryGithubFallbackReason =
  | "not_configured"
  | "not_connected"
  | "not_organization"
  | "other_organization"
  | "app_not_installed"
  | "suspended"
  | "missing_permission"
  | "selected_repositories"
  | "unavailable";

export type AppSourceLinkedVia = "create" | "link";

export type HostedRepositoryMoveStatus = "moved" | "failed";

export type HostedRepositoryMoveFailureReason =
  | "github_unavailable"
  | "name_taken"
  | "not_movable"
  | "mirror_failed"
  | "unexpected";

export type HostedRepositoryDeploysOutcome =
  | "wired"
  | "not_requested"
  | "no_app"
  | "failed"
  | "skipped";

export type AppPublishDecision = "approved" | "declined";

export type AppPreviewTryRunKind = "command" | "message_action";

export type AppPreviewTryStatus = "answered" | "streaming" | "deferred" | "failed";

export type AppPreviewTryFailureReason =
  | "unknown_command"
  | "unknown_action"
  | "invalid_input"
  | "app_error"
  | "timeout"
  | "unreachable"
  | "invalid_answer"
  | "not_installed";

export type AppInstallAnalyticsKind = "workspace" | "dev";

export type AppMemoryScopeKind = "workspace" | "circle" | "member";

export type AppMessageActionHost = "conversation" | "reply" | "chat_message" | "dm_message";

export type AppMessageActionResult = "reply" | "block" | "reply_and_block" | "none";

export type AppMessageActionAnalyticsContext = "message" | "thread" | "conversation";

export type AppInvocationAnalyticsVisibility = "public" | "private" | "deferred";

export type AppInvocationDeferredVisibility = "public" | "private";

export type AppInvocationSurfaceKind = "circle" | "dm";

export type AppAnswerStreamEndReason = "final" | "window_closed" | "shared";

export type AppCommandFailureReason =
  | AppDeliveryFailureCode
  | "app_error"
  | "invalid_answer"
  | "invalid_block"
  | "unexpected";

export type AppMessageActionFailureReason =
  | AppDeliveryFailureCode
  | "app_error"
  | "invalid_answer"
  | "invalid_reply"
  | "invalid_block"
  | "target_missing"
  | "unexpected";

export type AppHostedDeployTarget = "production" | "preview";

export type AppHostedDeploySource = "deploy" | "rollback";

export type AppDeliveriesDisabledAnalyticsReason = "sustained_failure" | "gone";

export type AppStreamEventRejectedReason =
  | "invalid_json"
  | "unsupported_content_type"
  | "unrecognized_payload"
  | "invalid_document"
  | "unsupported_node"
  | "empty"
  | "payload_too_large";

export type AppConversationPromotedVia = "reply" | "discuss";

export type AppConversationEngagementSignal = "reaction" | "dwell" | "copy_link" | "agent_read";

export type BackendAnalyticsEvent = keyof BackendAnalyticsEventProperties;

export type AnalyticsEventProperties<E extends BackendAnalyticsEvent> =
  BackendAnalyticsEventProperties[E] & AnalyticsSpecialProperties;

export type CaptureArgs<E extends BackendAnalyticsEvent> =
  keyof BackendAnalyticsEventProperties[E] extends never
    ? [properties?: AnalyticsEventProperties<E>, options?: CaptureOptions]
    : [properties: AnalyticsEventProperties<E>, options?: CaptureOptions];

export interface AnalyticsSubject {
  product?: AnalyticsProduct;
  userId: string;
  orgId?: string;
  memberId?: string;
  circleId?: string;
  personless?: true;
}

export interface AgentAnalyticsSubject {
  orgId: string;
  circleId?: string;
}

export interface AnalyticsSubjectExtras {
  circleId?: string;
}

export interface ZeroMutationCtxLike {
  product?: AnalyticsProduct;
  userId: string;
  orgId: string;
  memberId: string;
}

export interface CurrentAuthLike {
  product?: AnalyticsProduct;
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

export type AgentAnalyticsSession = Pick<AnalyticsSession, "capture">;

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

interface CircleAgentNoteChangeProperties {
  kind: CircleAgentNoteKind;
  audience: CircleAgentNoteAudience;
  author_kind: "agent" | "member";
  note_surface: "about_panel" | "circle_settings" | "workspace_settings";
}

interface FavoriteEventProperties {
  target_kind: "team" | "person" | "conversation";
  target_id: string;
  favorite_count: number;
}

interface PublicLinkEventProperties {
  link_kind: PublicLinkKind;
  target_link_id: string;
}

interface PublicLinkSourceEventProperties extends PublicLinkEventProperties {
  link_shape: PublicLinkShape;
  target_source_id: string;
}

interface StoryAgentSegmentProperties {
  story_id: string;
  run_id: string;
  attempt: number;
  outcome: "written" | "empty" | "failed" | "superseded";
  sentences: number;
  citations: number;
  ttft_ms: number;
  latency_ms: number;
  gate_kind: "story" | StoryGateKind;
  voice_rewritten: boolean;
}

interface StoryContentGateProperties {
  story_id: string;
  gate_kind: StoryGateKind;
  block_count: number;
  range_count: number;
}
