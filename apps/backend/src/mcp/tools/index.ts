import { Toolkit } from "@effect/ai";
import { GetWorkspaces } from "#mcp/tools/getWorkspaces";
import { IngestCodingSession } from "#mcp/tools/ingestCodingSession";
import { RecallForCodingSession } from "#mcp/tools/recallForCodingSession";
import { SetWorkspace } from "#mcp/tools/setWorkspace";

export * from "./getWorkspaces";
export * from "./ingestCodingSession";
export * from "./recallForCodingSession";
export * from "./setWorkspace";

export const McpToolkit = Toolkit.make(
  GetWorkspaces,
  SetWorkspace,
  RecallForCodingSession,
  IngestCodingSession,
);
