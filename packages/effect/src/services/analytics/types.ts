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

export interface BackendAnalyticsEventProperties {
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
}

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
  groupType: "company" | "team";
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
    groupType: "company" | "team",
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
