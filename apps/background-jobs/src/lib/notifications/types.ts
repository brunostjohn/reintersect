import type { NotificationKey } from "@reintersect/effect/schema";
import type { Duration, Effect, Schema } from "effect";
import type { ParseError } from "effect/ParseResult";
import type { LayersProvidedByMainLive } from "#layers";

export interface Notification {
  /** Required at runtime when an undigested definition sets `ephemeral: true`. */
  ephemeralId?: string;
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
  redirectUrl?: string;
  data: Record<string, unknown>;
  avatar?: string;
}

export type DigestDuration = Duration.Duration;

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
  actorId?: string;
}

export interface CreateUndigestedNotificationJobOptions<
  Id extends string,
  Fields extends Schema.Struct.Fields,
  MembersErrors,
  MembersDependencies extends LayersProvidedByMainLive,
  Errors,
  Dependencies extends LayersProvidedByMainLive,
  AfterCreateDependencies = never,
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
  digest?: undefined;
  afterCreate?: (
    rows: ReadonlyArray<CreatedNotificationRow>,
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
    context: CreateNotificationContext,
  ) => Effect.Effect<void, unknown, AfterCreateDependencies>;
  /** Fan out through the realtime stream and Web Push without persisting an inbox row. */
  ephemeral?: boolean;
  /** Optional last-moment recipient gate for realtime and Web Push delivery. */
  filterAlertRecipients?: (
    memberIds: string[],
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
    context: CreateNotificationContext,
  ) => Effect.Effect<string[], unknown, LayersProvidedByMainLive>;
}
export interface CreateDigestedNotificationJobOptions<
  Id extends string,
  Fields extends Schema.Struct.Fields,
  MembersErrors,
  MembersDependencies extends LayersProvidedByMainLive,
  CreateFirstErrors,
  CreateFirstDependencies extends LayersProvidedByMainLive,
  CreateDigestedErrors,
  CreateDigestedDependencies extends LayersProvidedByMainLive,
  ExtractGroupIdErrors,
  ExtractGroupIdDependencies extends LayersProvidedByMainLive,
  ExtractIdErrors,
  ExtractIdDependencies extends LayersProvidedByMainLive,
  AfterCreateDependencies = never,
> {
  id: Id;
  payload: Schema.Struct<Fields>;
  membersToNotify: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
    context: CreateNotificationContext,
  ) => Effect.Effect<string[], MembersErrors, MembersDependencies>;
  digest: DigestDuration;
  afterCreate?: (
    rows: ReadonlyArray<CreatedNotificationRow>,
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
    eventIds: ReadonlyArray<string>,
  ) => Effect.Effect<void, unknown, AfterCreateDependencies>;
  createFirst: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
  ) => Effect.Effect<Notification, CreateFirstErrors, CreateFirstDependencies>;
  createDigested: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
    eventIdx: string[],
  ) => Effect.Effect<Notification | undefined, CreateDigestedErrors, CreateDigestedDependencies>;
  extractGroupId: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
  ) => Effect.Effect<string, ExtractGroupIdErrors, ExtractGroupIdDependencies>;
  extractId: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
  ) => Effect.Effect<string, ExtractIdErrors, ExtractIdDependencies>;
  filterDigestedEvents?: (
    memberId: string,
    originalPayload: Schema.Schema.Type<Schema.Struct<Fields>>,
    eventIds: string[],
  ) => Effect.Effect<string[], unknown, LayersProvidedByMainLive>;
  filterAlertRecipients?: (
    memberIds: string[],
    originalPayload: Schema.Schema.Type<Schema.Struct<Fields>>,
    eventIds: string[],
  ) => Effect.Effect<string[], unknown, LayersProvidedByMainLive>;
}

export type CreateNotificationJobOptions<
  Id extends string,
  Fields extends Schema.Struct.Fields,
  MembersErrors,
  MembersDependencies extends LayersProvidedByMainLive,
  Errors,
  Dependencies extends LayersProvidedByMainLive,
  CreateFirstErrors,
  CreateFirstDependencies extends LayersProvidedByMainLive,
  CreateDigestedErrors,
  CreateDigestedDependencies extends LayersProvidedByMainLive,
  ExtractGroupIdErrors,
  ExtractGroupIdDependencies extends LayersProvidedByMainLive,
  ExtractIdErrors,
  ExtractIdDependencies extends LayersProvidedByMainLive,
  Digest extends DigestDuration | undefined,
  AfterCreateDependencies = never,
> = Digest extends DigestDuration
  ? CreateDigestedNotificationJobOptions<
      Id,
      Fields,
      MembersErrors,
      MembersDependencies,
      CreateFirstErrors,
      CreateFirstDependencies,
      CreateDigestedErrors,
      CreateDigestedDependencies,
      ExtractGroupIdErrors,
      ExtractGroupIdDependencies,
      ExtractIdErrors,
      ExtractIdDependencies,
      AfterCreateDependencies
    >
  : CreateUndigestedNotificationJobOptions<
      Id,
      Fields,
      MembersErrors,
      MembersDependencies,
      Errors,
      Dependencies,
      AfterCreateDependencies
    >;

export interface CreateDigestedNotificationReturn<
  Id extends string,
  Fields extends Schema.Struct.Fields,
  FirstErrors,
  DigestedErrors,
  FirstParseContext,
  DigestedParseContext,
  FirstDependencies extends LayersProvidedByMainLive = LayersProvidedByMainLive,
  DigestedDependencies extends LayersProvidedByMainLive = LayersProvidedByMainLive,
  FirstParseErrors extends ParseError = ParseError,
  DigestedParseErrors extends ParseError = ParseError,
> {
  id: Id;
  payload: Schema.Struct<Fields>;
  isDigested: true;
  first: {
    isJob: (jobId: string) => boolean;
    parsePayload: (
      payload: unknown,
    ) => Effect.Effect<
      Schema.Schema.Type<Schema.Struct<Fields>>,
      FirstParseErrors,
      FirstParseContext
    >;
    run: (
      payload: Schema.Schema.Type<Schema.Struct<Fields>>,
      context: CreateNotificationContext,
    ) => Effect.Effect<void, FirstErrors, FirstDependencies>;
  };
  digested: {
    isJob: (jobId: string) => boolean;
    parsePayload: (
      payload: unknown,
    ) => Effect.Effect<
      Schema.Schema.Type<Schema.Struct<Fields>>,
      DigestedParseErrors,
      DigestedParseContext
    >;
    run: (
      payload: Schema.Schema.Type<Schema.Struct<Fields>>,
      context: CreateNotificationContext,
    ) => Effect.Effect<void, DigestedErrors, DigestedDependencies>;
  };
}
