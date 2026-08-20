import { handleCreateConnection } from "#ai/clientTools/createConnection.server";
import { handleMultiChoice } from "#ai/clientTools/multiChoice.server";

export * from "./index.client";

export const handleClientTools = [handleCreateConnection, handleMultiChoice] as const;
