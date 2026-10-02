export type ReintersectAgentPromptArgs = {
  agentSessionUrl: string;
  userId: string;
  workspaceId: string;
  userFirstName: string;
  userLastName: string;
  userEmail: string;
  circlesAndIds: string;
  workspaceName: string;
};

export type ReintersectHarnessPromptArgs = Pick<
  ReintersectAgentPromptArgs,
  "agentSessionUrl" | "userFirstName" | "userLastName" | "userEmail" | "workspaceName"
>;

export type PromptsAndArgs = {
  "reintersect-agent": ReintersectAgentPromptArgs;
  "reintersect-agent-execute": ReintersectAgentPromptArgs;
  "reintersect-harness": ReintersectHarnessPromptArgs;
  "reintersect-harness-execute": ReintersectHarnessPromptArgs;
  "title-generator": undefined;
  "context-compaction": undefined;
  "sherlock-general": {
    workspaceName: string;
    userFirstName: string;
    userLastName: string;
    userEmail: string;
    userId: string;
    participants: string;
    workspaceId: string;
    circlesAndIds: string;
    currentDateTime: string;
    userTimezone: string;
    agentLoopSection: string;
    memorySection: string;
  };
  "sherlock-code": {
    workspaceName: string;
    userFirstName: string;
    userLastName: string;
    userEmail: string;
    userId: string;
    participants: string;
    workspaceId: string;
    circlesAndIds: string;
    currentDateTime: string;
    userTimezone: string;
    memorySection: string;
  };
  "sherlock-execute-general": {
    workspaceName: string;
    userFirstName: string;
    userLastName: string;
    userEmail: string;
    userId: string;
    workspaceId: string;
    circlesAndIds: string;
    currentDateTime: string;
    userTimezone: string;
    agentLoopSection: string;
    participants: string;
  };
  "sherlock-execute-code": {
    workspaceName: string;
    userFirstName: string;
    userLastName: string;
    userEmail: string;
    userId: string;
    workspaceId: string;
    circlesAndIds: string;
    currentDateTime: string;
    userTimezone: string;
    participants: string;
  };
  "sherlock-subagent-general": {
    workspaceName: string;
    userFirstName: string;
    userLastName: string;
    userEmail: string;
    userId: string;
    workspaceId: string;
    circlesAndIds: string;
    currentDateTime: string;
    userTimezone: string;
    agentLoopSection: string;
  };
  "memory-enabled": {
    userFirstName: string;
    persistentFacts: string;
    systemCoreMemory: string;
  };
  "memory-disabled": undefined;
  "agent-loop-gpt": undefined;
  "agent-loop-claude": undefined;
};
