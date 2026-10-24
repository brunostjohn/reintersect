import { READ_ONLY_REFUSAL_MESSAGE } from "#ai/connectedTools/executeConstants";

export const MAX_CONNECTION_WRITES = 3;

export const MAX_MEMORY_WRITES = 3;

export const connectionLimitMessage = (limit: number) =>
  limit === 0
    ? READ_ONLY_REFUSAL_MESSAGE
    : `You may make up to ${limit} changes in connected apps per turn, and this request would go past that, so nothing ran. Start a run for work that needs more than ${limit} changes.`;

export const CONNECTION_LIMIT_MESSAGE = connectionLimitMessage(MAX_CONNECTION_WRITES);

export const MEMORY_LIMIT_MESSAGE = `You may change memory up to ${MAX_MEMORY_WRITES} times per turn, and this turn has already done so, so nothing changed. Start a run for work that needs more memory changes.`;

export const UNREADABLE_REQUEST_MESSAGE =
  "This connected-app request could not be read, so nothing ran. Send tools as a list of items that each name a tool_slug.";

export const CONNECTION_TIMEOUT_MESSAGE =
  "The connected app did not answer within 20 seconds. A change in this request may or may not have gone through, so do not try it again; say the result is unconfirmed.";

export const CONTINUING_IN_RUN_MESSAGE =
  "The connected app did not answer within 20 seconds, so this request continues in a run. Do not call it again here. Call StartRun now with an acknowledgement that says you are continuing in a run and a brief that says what the request wants. The run gets this call, and it checks whether a change already went through before it tries the change again.";

export const CONTINUED_IN_RUN_MESSAGE =
  "This request already continues in a run, so nothing ran. Call StartRun now.";

export const MEMORY_TIMEOUT_MESSAGE =
  "Memory did not answer within 20 seconds. The change may or may not have been saved, so do not try it again; say the result is unconfirmed.";
