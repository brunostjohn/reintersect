export const CIRCLE_AGENT_ACTOR_ID = "reintersect";
export const CIRCLE_AGENT_DISPLAY_NAME = "Reintersect";

export interface CircleAgentReaderOptions {
  readonly orgId: string;
  readonly grantCircleId?: string;
}

export interface CircleAgentReaderCandidate {
  readonly memberId: string;
  readonly userId: string;
}

export const circleAgentReader = ({ orgId, grantCircleId }: CircleAgentReaderOptions) => ({
  memberId: CIRCLE_AGENT_ACTOR_ID,
  userId: CIRCLE_AGENT_ACTOR_ID,
  orgId,
  ...(grantCircleId ? { grantCircleId } : {}),
});

export const isCircleAgentReader = ({ memberId, userId }: CircleAgentReaderCandidate) =>
  memberId === CIRCLE_AGENT_ACTOR_ID && userId === CIRCLE_AGENT_ACTOR_ID;
