import type { McpToolApproval, McpToolAsk, McpToolView } from "./types";
import {
  approvalForChoice,
  McpToolSnapshotSchema,
  toolPolicyOf,
} from "@reintersect/effect/services/mcpToolPolicy";
import { Array, Option, pipe, Schema } from "effect";

interface McpToolsOptions {
  readonly toolSnapshot: unknown;
  readonly allowlist: ReadonlyArray<string>;
}

interface McpToolPayloadOptions {
  readonly tool: McpToolView;
  readonly ask: Option.Option<McpToolAsk>;
}

const kindOf = ({
  readOnly,
  destructive,
}: Pick<ReturnType<typeof toolPolicyOf>, "readOnly" | "destructive">) => {
  if (readOnly) return "read";
  if (destructive) return "destructive";

  return "write";
};

export const mcpToolsOf = ({ toolSnapshot, allowlist }: McpToolsOptions) =>
  pipe(
    Schema.decodeUnknownOption(McpToolSnapshotSchema)(toolSnapshot),
    Option.getOrElse(() => []),
    Array.map((tool): McpToolView => {
      const policy = toolPolicyOf({ allowlist }, tool);

      return {
        name: tool.name,
        title: tool.title ?? null,
        description: tool.description ?? null,
        kind: kindOf(policy),
        allowed: policy.allowed,
        approval: policy.approval,
        ask: policy.requiresApproval ? "ask" : "auto",
        approvalFor: {
          ask: approvalForChoice({ annotations: tool.annotations, requiresApproval: true }),
          auto: approvalForChoice({ annotations: tool.annotations, requiresApproval: false }),
        },
        choice: policy.destructive ? "fixed" : "open",
        reconsent: policy.reconsent,
      };
    }),
  );

export const approvalPayloadOf = ({ tool, ask }: McpToolPayloadOptions) =>
  pipe(
    Option.match(ask, {
      onNone: () => tool.approval,
      onSome: (chosen) => tool.approvalFor[chosen],
    }),
    Option.liftPredicate(
      (approval): approval is Exclude<McpToolApproval, "default"> => approval !== "default",
    ),
    Option.map((approval) => ({ tool: tool.name, approval })),
  );

export const toolsNeedingReview = (tools: ReadonlyArray<McpToolView>) =>
  Array.filter(tools, (tool) => Array.isNonEmptyReadonlyArray(tool.reconsent));

export const allowedCount = (tools: ReadonlyArray<McpToolView>) =>
  Array.filter(tools, (tool) => tool.allowed).length;
