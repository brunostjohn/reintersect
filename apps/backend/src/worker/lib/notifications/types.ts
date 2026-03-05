import type { Effect, Schema } from "effect";
import type { ParseError } from "effect/ParseResult";
import type { LayersProvidedByMainLiveUnmemoized } from "@/effects";
import type { NotificationDeleteKeys } from "@/worker/notifications/utils";

export interface Notification {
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
  deleteKeys: NotificationDeleteKeys[];
  subject: string;
  body: string;
  redirectUrl?: string;
  data: Record<string, unknown>;
  avatar?: string;
}

export interface DigestOptions {
  key: string;
  amount: number;
  unit: "minutes" | "hours" | "days" | "seconds" | "weeks" | "months";
}

export interface CreateNotificationContext {
  actorId?: string;
}

export interface CreateUndigestedNotificationJobOptions<
  Id extends string,
  Fields extends Schema.Struct.Fields,
  MembersErrors,
  MembersDependencies extends LayersProvidedByMainLiveUnmemoized,
  Errors,
  Dependencies extends LayersProvidedByMainLiveUnmemoized,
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
  ) => Effect.Effect<Notification, Errors, Dependencies>;
  digest?: undefined;
}
export interface CreateDigestedNotificationJobOptions<
  Id extends string,
  Fields extends Schema.Struct.Fields,
  MembersErrors,
  MembersDependencies extends LayersProvidedByMainLiveUnmemoized,
  CreateFirstErrors,
  CreateFirstDependencies extends LayersProvidedByMainLiveUnmemoized,
  CreateDigestedErrors,
  CreateDigestedDependencies extends LayersProvidedByMainLiveUnmemoized,
  ExtractGroupIdErrors,
  ExtractGroupIdDependencies extends LayersProvidedByMainLiveUnmemoized,
  ExtractIdErrors,
  ExtractIdDependencies extends LayersProvidedByMainLiveUnmemoized,
  Digest extends DigestOptions,
> {
  id: Id;
  payload: Schema.Struct<Fields>;
  membersToNotify: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
    context: CreateNotificationContext,
  ) => Effect.Effect<string[], MembersErrors, MembersDependencies>;
  digest: Digest;
  createFirst: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
  ) => Effect.Effect<Notification, CreateFirstErrors, CreateFirstDependencies>;
  createDigested: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
    eventIdx: string[],
  ) => Effect.Effect<Notification, CreateDigestedErrors, CreateDigestedDependencies>;
  extractGroupId: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
  ) => Effect.Effect<string, ExtractGroupIdErrors, ExtractGroupIdDependencies>;
  extractId: (
    payload: Schema.Schema.Type<Schema.Struct<Fields>>,
  ) => Effect.Effect<string, ExtractIdErrors, ExtractIdDependencies>;
  filterDigestedRecipient?: (
    memberId: string,
    originalPayload: Schema.Schema.Type<Schema.Struct<Fields>>,
  ) => Effect.Effect<boolean, unknown, LayersProvidedByMainLiveUnmemoized>;
}

export type CreateNotificationJobOptions<
  Id extends string,
  Fields extends Schema.Struct.Fields,
  MembersErrors,
  MembersDependencies extends LayersProvidedByMainLiveUnmemoized,
  Errors,
  Dependencies extends LayersProvidedByMainLiveUnmemoized,
  CreateFirstErrors,
  CreateFirstDependencies extends LayersProvidedByMainLiveUnmemoized,
  CreateDigestedErrors,
  CreateDigestedDependencies extends LayersProvidedByMainLiveUnmemoized,
  ExtractGroupIdErrors,
  ExtractGroupIdDependencies extends LayersProvidedByMainLiveUnmemoized,
  ExtractIdErrors,
  ExtractIdDependencies extends LayersProvidedByMainLiveUnmemoized,
  Digest extends DigestOptions | undefined = undefined,
> = Digest extends DigestOptions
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
      Digest
    >
  : CreateUndigestedNotificationJobOptions<
      Id,
      Fields,
      MembersErrors,
      MembersDependencies,
      Errors,
      Dependencies
    >;

export interface CreateDigestedNotificationReturn<
  Id extends string,
  Fields extends Schema.Struct.Fields,
  FirstErrors,
  DigestedErrors,
  FirstParseContext,
  DigestedParseContext,
  FirstDependencies extends LayersProvidedByMainLiveUnmemoized = LayersProvidedByMainLiveUnmemoized,
  DigestedDependencies extends
    LayersProvidedByMainLiveUnmemoized = LayersProvidedByMainLiveUnmemoized,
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
