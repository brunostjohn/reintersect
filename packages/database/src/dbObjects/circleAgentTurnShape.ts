import type { DbObjectGroup } from "./types.ts";

export const CIRCLE_AGENT_TURN_SHAPE: DbObjectGroup = {
  id: "circle_agent_turn_shape",
  functions: [],
  triggers: [],
  checks: [
    {
      name: "CircleAgentTurn_requester_check",
      table: "CircleAgentTurn",
      expression: `
    ("trigger" IN ('explicit', 'implicit', 'checkBack', 'runReport')) = ("triggeredByMemberId" IS NOT NULL)
`,
    },
    {
      name: "CircleAgentTurn_anchor_check",
      table: "CircleAgentTurn",
      expression: `
    "postId" IS NOT NULL OR "teamId" IS NOT NULL
`,
    },
  ],
  partialIndexes: [],
};
