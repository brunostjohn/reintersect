import type {
  ConnectorExecuteApproval,
  ConnectorExecuteItem,
} from "@reintersect/database/agentTranscript";
import type { McpAgentTool, McpToolRef } from "@reintersect/effect/services";
import type { ToolApprovalRefusal } from "#ai/approvals/index";
import type { ExecuteItemContext } from "./executeTypes";
import { DateTime, Effect, Match, Option, Stream, Tuple } from "effect";
import { gateToolItem, UNATTENDED_APPROVAL_MESSAGE } from "#ai/approvals/index";
import { failedResponse, settledItem } from "./executeEnvelope";

export interface GatedMcpItemsOptions<E, R> {
  readonly context: ExecuteItemContext;
  readonly ref: McpToolRef;
  readonly agentTool: McpAgentTool;
  readonly item: ConnectorExecuteItem;
  readonly run: Stream.Stream<ConnectorExecuteItem, E, R>;
}

const refusalStatus = (refusal: ToolApprovalRefusal) =>
  Match.value(refusal).pipe(
    Match.when("denied", () => "denied" as const),
    Match.when("expired", () => "expired" as const),
    Match.when("not-repeated", () => "failed" as const),
    Match.exhaustive,
  );

const withApproval = (
  approval: Option.Option<ConnectorExecuteApproval>,
  current: ConnectorExecuteItem,
): ConnectorExecuteItem =>
  Option.match(approval, {
    onNone: () => current,
    onSome: (requested) => ({ ...current, approval: requested }),
  });

export const gatedMcpItems = <E, R>({
  context,
  ref,
  agentTool,
  item,
  run,
}: GatedMcpItemsOptions<E, R>) =>
  Option.match(agentTool.approval, {
    onNone: () => run,
    onSome: (describe) =>
      Option.match(context.run.approvalTurn, {
        onNone: () =>
          Stream.make(
            settledItem({
              item,
              status: "failed",
              response: failedResponse(UNATTENDED_APPROVAL_MESSAGE),
            }),
          ),
        onSome: (turn) =>
          Stream.unwrap(
            Effect.map(describe(context.input.arguments), (summary) =>
              gateToolItem({
                turn,
                toolCallId: context.run.options.toolCallId,
                itemIndex: context.index,
                toolName: ref.slug,
                input: { tool_slug: ref.slug, arguments: context.input.arguments },
                summary,
                run,
              }),
            ),
          ).pipe(
            Stream.mapAccum(Option.none<ConnectorExecuteApproval>(), (approval, event) =>
              Match.value(event).pipe(
                Match.tag("ApprovalRequested", ({ approvalId, expiresAt, summary }) => {
                  const requested: Option.Option<ConnectorExecuteApproval> = Option.some({
                    approvalId,
                    expiresAt: DateTime.formatIso(DateTime.unsafeMake(expiresAt)),
                    summary,
                  });

                  return Tuple.make(
                    requested,
                    withApproval(requested, { ...item, status: "approval-requested" }),
                  );
                }),
                Match.tag("Approved", () =>
                  Tuple.make(approval, withApproval(approval, { ...item, status: "running" })),
                ),
                Match.tag("ApprovalRefused", ({ refusal }) =>
                  Tuple.make(
                    approval,
                    withApproval(
                      approval,
                      settledItem({
                        item,
                        status: refusalStatus(refusal.status),
                        response: failedResponse(refusal.message),
                      }),
                    ),
                  ),
                ),
                Match.tag("Output", ({ output }) =>
                  Tuple.make(approval, withApproval(approval, output)),
                ),
                Match.exhaustive,
              ),
            ),
          ),
      }),
  });
