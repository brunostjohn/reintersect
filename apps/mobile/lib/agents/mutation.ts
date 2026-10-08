import type { MutatorResult } from "@reintersect/database/zero";

export const awaitAgentMutation = async ({ client, server }: MutatorResult) => {
  const clientResult = await client;
  if (clientResult.type === "error") throw new Error(clientResult.error.message);
  const serverResult = await server;
  if (serverResult.type === "error") throw new Error(serverResult.error.message);
};
