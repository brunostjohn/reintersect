import { Schema } from "effect";

export const ExternalUserActor = Schema.Struct({
  email: Schema.String,
  id: Schema.String,
  name: Schema.String,
  type: Schema.String,
});

export const IntegrationActor = Schema.Struct({
  id: Schema.String,
  service: Schema.String,
  type: Schema.String,
});

export const OauthClientActor = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  type: Schema.String,
});

export const UserActor = Schema.Struct({
  avatarUrl: Schema.optional(Schema.NullOr(Schema.String)),
  email: Schema.String,
  id: Schema.String,
  name: Schema.String,
  type: Schema.String,
  url: Schema.String,
});

export const Actor = Schema.Union(ExternalUserActor, IntegrationActor, OauthClientActor, UserActor);
