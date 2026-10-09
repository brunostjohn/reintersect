import { AgentMemoryEntityType } from "@reintersect/database/browser";
import { Schema } from "effect";

export const PassportAvatarSchema = Schema.Struct({
  image: Schema.String,
  imageTransformedAt: Schema.NullOr(Schema.Int),
});

export type PassportAvatar = typeof PassportAvatarSchema.Type;

export const PassportBearerSchema = Schema.Struct({
  memberId: Schema.String,
  name: Schema.String,
  firstName: Schema.String,
  avatar: Schema.NullOr(PassportAvatarSchema),
  joinedAt: Schema.Int,
  workspace: Schema.Struct({
    name: Schema.String,
    logo: Schema.NullOr(PassportAvatarSchema),
  }),
});

export type PassportBearer = typeof PassportBearerSchema.Type;

export const PassportBandSchema = Schema.Literal("self", "mine", "circles", "unexplored");

export type PassportBand = typeof PassportBandSchema.Type;

export const PassportEntityTypeSchema = Schema.Enums(AgentMemoryEntityType);

export type PassportEntityType = typeof PassportEntityTypeSchema.Type;

export const PassportNodeSchema = Schema.Struct({
  id: Schema.String,
  name: Schema.String,
  type: PassportEntityTypeSchema,
  band: PassportBandSchema,
  angle: Schema.Number,
  radius: Schema.Number,
  span: Schema.Number,
  salience: Schema.Number,
  territory: Schema.Int,
  firstSeenAt: Schema.Int,
  memberId: Schema.NullOr(Schema.String),
  avatar: Schema.NullOr(PassportAvatarSchema),
});

export type PassportNode = typeof PassportNodeSchema.Type;

export const PassportEdgeSchema = Schema.Struct({
  source: Schema.Int,
  target: Schema.Int,
  relation: Schema.String,
  firstSeenAt: Schema.Int,
});

export type PassportEdge = typeof PassportEdgeSchema.Type;

export const PassportTerritorySchema = Schema.Struct({
  id: Schema.Int,
  kind: Schema.Literal("cluster", "scattered"),
  name: Schema.String,
  angleStart: Schema.Number,
  angleEnd: Schema.Number,
  size: Schema.Int,
  affinity: Schema.Number,
});

export type PassportTerritory = typeof PassportTerritorySchema.Type;

export const PassportPersonSchema = Schema.Struct({
  memberId: Schema.String,
  node: Schema.NullOr(Schema.Int),
  name: Schema.String,
  avatar: Schema.NullOr(PassportAvatarSchema),
  score: Schema.Number,
  sharedConversations: Schema.Int,
  sharedDecisions: Schema.Int,
  sharedCalls: Schema.Int,
  directMessages: Schema.Int,
});

export type PassportPerson = typeof PassportPersonSchema.Type;

export const PassportWeekSchema = Schema.Struct({
  weekStart: Schema.Int,
  shaped: Schema.Int,
  owned: Schema.Int,
  kept: Schema.Int,
});

export type PassportWeek = typeof PassportWeekSchema.Type;

export const PassportDecisionsSchema = Schema.Struct({
  shaped: Schema.Int,
  owned: Schema.Int,
  kept: Schema.Int,
  weekly: Schema.Array(PassportWeekSchema),
});

export type PassportDecisions = typeof PassportDecisionsSchema.Type;

export const PassportChaptersSchema = Schema.Struct({
  people: Schema.NullOr(Schema.NonEmptyArray(PassportPersonSchema)),
  territory: Schema.NullOr(Schema.NonEmptyArray(Schema.Int)),
  decisions: Schema.NullOr(PassportDecisionsSchema),
});

export type PassportChapters = typeof PassportChaptersSchema.Type;

export const PassportSchema = Schema.Struct({
  bearer: PassportBearerSchema,
  timeline: Schema.Struct({ startAt: Schema.Int, endAt: Schema.Int }),
  readout: Schema.Struct({
    circles: Schema.Int,
    circleJoinedAt: Schema.Array(Schema.Int),
    people: Schema.Int,
    things: Schema.Int,
  }),
  territories: Schema.Array(PassportTerritorySchema),
  nodes: Schema.NonEmptyArray(PassportNodeSchema),
  edges: Schema.Array(PassportEdgeSchema),
  chapters: PassportChaptersSchema,
});

export type Passport = typeof PassportSchema.Type;
