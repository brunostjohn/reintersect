import type {
  ActivityReason,
  ActivitySubjectKind,
  ActivityTier,
  ActivityVerb,
  HomeBriefAgentKind,
  NotificationKey,
} from "@reintersect/effect/schema";
import type { JSONContent } from "@tiptap/core";
import type { Effect, Option, Schema } from "effect";
import type { ActivitySignalBuilder } from "#activity/notificationSignals";
import type { LayersProvidedByMainLive } from "#layers";
import type { PushBadgeDefinition } from "./badge";

export interface NotificationActor {
  id: string;
  firstName?: string | null;
  lastName?: string | null;
}

export interface Notification {
  /** Required at runtime when an ordinary definition sets `ephemeral: true`. */
  ephemeralId?: string;
  deduplicationKey?: string;
  primaryAction?:
    | {
        label: string;
        url: string;
      }
    | undefined;
  secondaryAction?:
    | {
        label: string;
        url: string;
      }
    | undefined;
  tags: string[];
  deleteKeys: NotificationKey[];
  readKeys: NotificationKey[];
  subject: string;
  body: string;
  readonly richSubject?: JSONContent | null;
  readonly richBody?: JSONContent | null;
  redirectUrl?: string;
  data: Record<string, unknown> & { actor?: NotificationActor };
  avatar?: string;
}

export type NotificationLineBreaks = "collapse" | "preserve";

export type NotificationTextPart =
  | { readonly kind: "text"; readonly text: string }
  | { readonly kind: "inline"; readonly document: JSONContent };

export interface CreatedNotificationRow {
  readonly id: string;
  readonly memberId: string;
}

export interface CreatedNotificationEpisodeWindow {
  readonly firstActivityId: string;
  readonly groupId: string;
  readonly throughActivityId: string;
}

export type NotificationEpisodeFollowUp<Payload, Dependencies> = (
  rows: ReadonlyArray<CreatedNotificationRow>,
  payload: Payload,
  window: CreatedNotificationEpisodeWindow,
) => Effect.Effect<void, unknown, Dependencies>;

export interface CreateNotificationContext {
  deferDelivery?: boolean;
  actorId?: string;
}

export interface CreateNotificationJobOptions<
  Id extends string,
  Fields extends Schema.Struct.Fields,
  MembersErrors,
  MembersDependencies extends LayersProvidedByMainLive,
  Errors,
  Dependencies extends LayersProvidedByMainLive,
  AfterCreateDependencies = never,
  AlertDependencies extends LayersProvidedByMainLive = never,
  ActivityDependencies extends LayersProvidedByMainLive = never,
  CreateDependencies extends LayersProvidedByMainLive = never,
> {
  id: Id;
  payload: Schema.Struct<Fields>;
  membersToNotify: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
    context: CreateNotificationContext,
  ) => Effect.Effect<string[], MembersErrors, MembersDependencies>;
  create: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
    context: CreateNotificationContext,
  ) => Effect.Effect<Notification | undefined, Errors, Dependencies>;
  afterCreate?: (
    rows: ReadonlyArray<CreatedNotificationRow>,
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
    context: CreateNotificationContext,
  ) => Effect.Effect<void, unknown, AfterCreateDependencies>;
  /** Fan out through the realtime stream and Web Push without persisting an inbox row. */
  ephemeral?: boolean;
  badge?: PushBadgeDefinition;
  activity: ActivitySignalBuilder<Schema.Schema.Type<Schema.Struct<Fields>>, ActivityDependencies>;
  /** Optional last-moment recipient gate for realtime and Web Push delivery. */
  filterAlertRecipients?: (
    memberIds: string[],
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
    context: CreateNotificationContext,
  ) => Effect.Effect<string[], unknown, AlertDependencies>;
  membersToCreate?: (
    memberIds: string[],
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
  ) => Effect.Effect<string[], unknown, CreateDependencies>;
}

export type ActivityCircleKind = "chat" | "posts";

export type ActivityFactSource =
  | "conversation"
  | "conversationParticipants"
  | "agentChat"
  | "call"
  | "appStream"
  | "directMessage"
  | "promise"
  | "story"
  | "none";

export interface ActivityFacts {
  readonly postId: Option.Option<string>;
  readonly cardId: Option.Option<string>;
  readonly circleId: Option.Option<string>;
  readonly circleKind: Option.Option<ActivityCircleKind>;
  readonly title: Option.Option<string>;
  readonly titleByMachine: boolean;
  readonly agentKind: Option.Option<HomeBriefAgentKind>;
  readonly participantIds: ReadonlyArray<string>;
  readonly mutedMemberIds: ReadonlyArray<string>;
  readonly turnStarterId: Option.Option<string>;
  readonly promiseDueNeedsYou: boolean;
}

export interface ActivityClassification {
  readonly subjectKind: ActivitySubjectKind;
  readonly subjectId: string;
  readonly reason: ActivityReason;
  readonly tier: ActivityTier;
  readonly verb: ActivityVerb | null;
  readonly target: string | null;
  readonly actorId: string | null;
  readonly sourceKey: Option.Option<string>;
}

export interface ActivityEvent {
  readonly memberId: string;
  readonly classification: ActivityClassification;
  readonly sourceKey: string;
  readonly deleteKeys: ReadonlyArray<NotificationKey>;
}

export interface ActivityActClear {
  readonly memberId: string;
  readonly subjectKey: string;
}
