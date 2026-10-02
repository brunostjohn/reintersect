import type { JSONValue, UIMessage } from "ai";

export type HarnessJsonObject = Readonly<Record<string, JSONValue>>;

export interface HarnessToolSpec {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: HarnessJsonObject;
}

export type HarnessToolSpecsPayload = ReadonlyArray<HarnessToolSpec>;

export type AgentTaskPartChunkPartsPayload = UIMessage["parts"];
