import {
  activityItemTable,
  schema as generatedSchema,
  teamMessageBoardActivityTable,
  teamMessageBoardEventTable,
  teamMessageBoardPostCommentTable,
  teamMessageBoardPostSubscriberTable,
} from "@reintersect/database/generatedZero";
import { relationships } from "@rocicorp/zero";

const activityRelationships = relationships(teamMessageBoardEventTable, ({ many }) => ({
  activity: many({
    sourceField: ["postId"],
    destField: ["postId"],
    destSchema: teamMessageBoardActivityTable,
  }),
  subscribers: many({
    sourceField: ["postId"],
    destField: ["postId"],
    destSchema: teamMessageBoardPostSubscriberTable,
  }),
}));

const activityItemRelationships = relationships(activityItemTable, ({ one }) => ({
  message: one({
    sourceField: ["subjectId"],
    destField: ["id"],
    destSchema: teamMessageBoardPostCommentTable,
  }),
}));

export const schema = {
  ...generatedSchema,
  relationships: {
    ...generatedSchema.relationships,
    teamMessageBoardEvent: {
      ...generatedSchema.relationships.teamMessageBoardEvent,
      ...activityRelationships.relationships,
    },
    activityItem: {
      ...generatedSchema.relationships.activityItem,
      ...activityItemRelationships.relationships,
    },
  },
};

export type Schema = typeof schema;
