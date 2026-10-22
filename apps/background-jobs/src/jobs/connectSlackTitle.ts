import { makeChatTitleJob } from "#connect/chat/jobs";
import { ConnectSlackTitleDefinition } from "#jobDefinitions/connectSlackTitle";

export const ConnectSlackTitle = makeChatTitleJob({
  definition: ConnectSlackTitleDefinition,
  provider: "slack",
});
