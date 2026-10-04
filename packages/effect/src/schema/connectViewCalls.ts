import { CallSummarySchema } from "@reintersect/calls";
import { Schema } from "effect";
import { PublicRecapResponseSchema } from "#types/publicRecap";
import { ConnectViewAuthorSchema } from "./connectViewAuthor";

export const ConnectViewCallStatusSchema = Schema.Literal(
  "scheduled",
  "live",
  "ended",
  "cancelled",
);

export type ConnectViewCallStatus = Schema.Schema.Type<typeof ConnectViewCallStatusSchema>;

const ConnectViewCallPersonFields = {
  key: Schema.String.annotations({
    description: "Stable within the call: the actor id, or guest:<participant id> for a guest",
  }),
  present: Schema.Boolean,
  joined: Schema.Boolean,
  invited: Schema.Boolean,
  rsvp: Schema.NullOr(Schema.Literal("going", "maybe", "declined")),
  handle: Schema.NullOr(Schema.String).annotations({
    description: "The handle this person carries in the call summary, such as m1 or g2",
  }),
};

export const ConnectViewCallPersonSchema = Schema.Union(
  Schema.Struct({
    kind: Schema.Literal("actor"),
    ...ConnectViewCallPersonFields,
    actor: ConnectViewAuthorSchema,
  }),
  Schema.Struct({
    kind: Schema.Literal("guest"),
    ...ConnectViewCallPersonFields,
    name: Schema.String,
  }),
);

export type ConnectViewCallPerson = Schema.Schema.Type<typeof ConnectViewCallPersonSchema>;

export const ConnectViewCallSchema = Schema.Struct({
  id: Schema.String.annotations({
    description: "The origin Call id: the key in resources.calls and connectCallAnchorId(id)",
  }),
  postId: Schema.String.annotations({ description: "The shared conversation holding the call" }),
  title: Schema.NullOr(Schema.String),
  status: ConnectViewCallStatusSchema,
  scheduledFor: Schema.NullOr(Schema.DateTimeUtc),
  durationMinutes: Schema.NullOr(Schema.Int),
  timeZone: Schema.NullOr(Schema.String),
  startedAt: Schema.NullOr(Schema.DateTimeUtc),
  endedAt: Schema.NullOr(Schema.DateTimeUtc),
  durationSeconds: Schema.NullOr(Schema.Int),
  workspaceName: Schema.String.annotations({ description: "The workspace hosting the call" }),
  presentCount: Schema.Int,
  people: Schema.Array(ConnectViewCallPersonSchema),
  summary: Schema.NullOr(CallSummarySchema).annotations({
    description: "Set only while the summary is ready and the recap has not been deleted",
  }),
  detached: Schema.Boolean.annotations({
    description: "The hosting workspace no longer shares this call here",
  }),
  joinUrl: Schema.NullOr(Schema.String).annotations({
    description:
      "The guest join link, only while the Slack link is live, the call is scheduled or live and not detached",
  }),
  recapPath: Schema.NullOr(Schema.String).annotations({
    description: "connectCallRecapPath for the call; null until the summary is ready",
  }),
});

export type ConnectViewCall = Schema.Schema.Type<typeof ConnectViewCallSchema>;

export const ConnectViewCallRecapSchema = PublicRecapResponseSchema.annotations({
  identifier: "ConnectViewCallRecap",
});

export type ConnectViewCallRecap = Schema.Schema.Type<typeof ConnectViewCallRecapSchema>;
