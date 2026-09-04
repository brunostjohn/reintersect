import { Schema } from "effect";

export const MilestoneSchema = Schema.Literal(
  "posted",
  "createdCircle",
  "invitedMember",
  "sentDm",
  "reply",
  "subreply",
  "postReaction",
  "commentReaction",
  "dmReaction",
  "inviteAccepted",
  "joinedCircle",
  "providerConnected",
  "connectorConnected",
  "firstAgentRun",
);
export type Milestone = Schema.Schema.Type<typeof MilestoneSchema>;
