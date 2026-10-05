import {
  schema as generatedSchema,
  teamMessageBoardActivityTable,
  teamMessageBoardEventTable,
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

export const schema = {
  ...generatedSchema,
  relationships: {
    ...generatedSchema.relationships,
    teamMessageBoardEvent: {
      ...generatedSchema.relationships.teamMessageBoardEvent,
      ...activityRelationships.relationships,
    },
  },
};

export type Schema = typeof schema;
