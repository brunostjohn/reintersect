import type {
  IntegrationActionFailureReason,
  IntegrationInsertFailureReason,
} from "@reintersect/background-jobs/ai/integrations";
import type { ToolApprovalStatus } from "$lib/components/agents/approvals/types";
import type { PartActivity } from "$lib/components/agents/parts/activity";
import type { ViewChainPart } from "$lib/components/agents/parts/types";
import type { IntegrationActivity, IntegrationToolKind, IntegrationToolPart } from "./types";
import { m } from "@reintersect/copy/messages";
import { Match, Option, pipe, type Record } from "effect";
import { approvalRefusalOf } from "$lib/components/agents/approvals/approvalRequest";
import {
  actionOutputOf,
  inputRequestOf,
  insertOutputOf,
  integrationToolKindOf,
  isIntegrationToolPart,
  mcpOutputOf,
  settledOutputOf,
  toolDisplayName,
} from "./integrationToolParts";

export interface IntegrationActivityNames {
  readonly appName?: string;
  readonly blockTitle?: string;
  readonly connectorName?: string;
}

export interface PendingApprovalActivity {
  readonly status: ToolApprovalStatus;
  readonly toolTitle: string;
}

export interface IntegrationActivityOptions {
  readonly kind: IntegrationToolKind;
  readonly part: IntegrationToolPart;
  readonly names: IntegrationActivityNames;
  readonly approval?: PendingApprovalActivity;
}

export const integrationToolTitle = (kind: IntegrationToolKind) =>
  Match.value(kind).pipe(
    Match.when({ kind: "insert" }, ({ blockType }) => toolDisplayName(blockType)),
    Match.when({ kind: "action" }, ({ action }) => toolDisplayName(action)),
    Match.when({ kind: "mcp" }, ({ tool }) => toolDisplayName(tool)),
    Match.exhaustive,
  );

const approvalActivity = ({ status, toolTitle }: PendingApprovalActivity): IntegrationActivity =>
  Match.value(status).pipe(
    Match.when("pending", () => ({
      icon: "approval" as const,
      label: m.agent_approvals_activity_waiting({ toolTitle }),
    })),
    Match.when("approved", () => ({
      icon: "approved" as const,
      label: m.agent_approvals_activity_approved({ toolTitle }),
    })),
    Match.when("denied", () => ({
      icon: "denied" as const,
      label: m.agent_approvals_activity_denied({ toolTitle }),
    })),
    Match.when("expired", () => ({
      icon: "expired" as const,
      label: m.agent_approvals_activity_expired({ toolTitle }),
    })),
    Match.exhaustive,
  );

interface KindActivityOptions {
  readonly part: IntegrationToolPart;
  readonly toolTitle: string;
  readonly names: IntegrationActivityNames;
}

const insertActivity = ({ part, names }: KindActivityOptions) => {
  const output = Option.getOrUndefined(insertOutputOf(settledOutputOf(part)));
  const blockTitle = output?.status === "inserted" ? output.block.title : names.blockTitle;

  if (part.state === "output-error" || output?.status === "failed") {
    return {
      icon: "alert" as const,
      label:
        blockTitle === undefined
          ? m.agent_approvals_activity_insert_failed_generic()
          : m.agent_approvals_activity_insert_failed({ blockTitle }),
    };
  }
  if (output?.status === "inserted") {
    return {
      icon: "block" as const,
      label: m.agent_approvals_activity_insert_prepared({ blockTitle: output.block.title }),
    };
  }

  return {
    icon: "block" as const,
    label:
      blockTitle === undefined
        ? m.agent_approvals_activity_insert_running_generic()
        : m.agent_approvals_activity_insert_running({ blockTitle }),
  };
};

const actionActivity = ({ part, toolTitle, names }: KindActivityOptions) => {
  const output = Option.getOrUndefined(actionOutputOf(settledOutputOf(part)));
  const appName = names.appName ?? m.common_labels_an_app();

  if (part.state === "output-error" || output?.status === "failed") {
    return {
      icon: "alert" as const,
      label: m.agent_approvals_activity_action_failed({ toolTitle, appName }),
    };
  }
  if (output?.status === "completed") {
    return {
      icon: "action" as const,
      label: m.agent_approvals_activity_action_ran({ toolTitle, appName }),
    };
  }

  return {
    icon: "action" as const,
    label: m.agent_approvals_activity_action_running({ toolTitle, appName }),
  };
};

const mcpActivity = ({ part, toolTitle, names }: KindActivityOptions): IntegrationActivity => {
  const connectorName = names.connectorName ?? m.common_labels_an_app();

  if (part.state === "output-error") {
    return {
      icon: "alert",
      label: m.agent_approvals_activity_mcp_failed({ toolTitle, connectorName }),
    };
  }
  if (Option.isSome(inputRequestOf(part))) {
    return {
      icon: "approval",
      label: m.agent_approvals_activity_mcp_waiting_input({ connectorName }),
    };
  }

  return Option.match(mcpOutputOf(settledOutputOf(part)), {
    onNone: () => ({
      icon: "server",
      label: m.agent_approvals_activity_mcp_running({ toolTitle, connectorName }),
    }),
    onSome: ({ status, isError }) =>
      Match.value(status).pipe(
        Match.when("completed", () =>
          isError === true
            ? {
                icon: "alert" as const,
                label: m.agent_approvals_activity_mcp_error({ toolTitle, connectorName }),
              }
            : {
                icon: "server" as const,
                label: m.agent_approvals_activity_mcp_used({ toolTitle, connectorName }),
              },
        ),
        Match.when("connection-required", () => ({
          icon: "server" as const,
          label: m.agent_approvals_activity_mcp_needs_connection({ connectorName }),
        })),
        Match.when("scope-required", () => ({
          icon: "server" as const,
          label: m.agent_approvals_activity_mcp_needs_access({ connectorName }),
        })),
        Match.when("input-required", () => ({
          icon: "server" as const,
          label: m.agent_approvals_activity_mcp_needs_input({ connectorName }),
        })),
        Match.when("failed", () => ({
          icon: "alert" as const,
          label: m.agent_approvals_activity_mcp_failed({ toolTitle, connectorName }),
        })),
        Match.exhaustive,
      ),
  });
};

export const integrationActivityOf = ({
  kind,
  part,
  names,
  approval,
}: IntegrationActivityOptions): IntegrationActivity => {
  const toolTitle = approval?.toolTitle ?? integrationToolTitle(kind);
  const refusal = approvalRefusalOf(settledOutputOf(part));

  if (approval !== undefined) return approvalActivity(approval);
  if (Option.isSome(refusal)) {
    return approvalActivity({
      status: refusal.value.status === "denied" ? "denied" : "expired",
      toolTitle,
    });
  }
  if (part.state === "output-denied") return approvalActivity({ status: "denied", toolTitle });

  const options = { part, toolTitle, names };

  return Match.value(kind).pipe(
    Match.when({ kind: "insert" }, () => insertActivity(options)),
    Match.when({ kind: "action" }, () => actionActivity(options)),
    Match.when({ kind: "mcp" }, () => mcpActivity(options)),
    Match.exhaustive,
  );
};

export const integrationPartActivityOf = (
  part: ViewChainPart,
  names: ((slug: string) => IntegrationActivityNames) | undefined,
) =>
  pipe(
    Option.liftPredicate(part, isIntegrationToolPart),
    Option.flatMap((integrationPart) =>
      Option.map(integrationToolKindOf(integrationPart.type), (kind) =>
        integrationActivityOf({ kind, part: integrationPart, names: names?.(kind.slug) ?? {} }),
      ),
    ),
    Option.map(({ label }): PartActivity => ({ icon: { type: "dot" }, label })),
  );

const INSERT_FAILURE_LINES: Record.ReadonlyRecord<IntegrationInsertFailureReason, () => string> = {
  "invalid-props": () => m.agent_approvals_insert_failed_invalid_props(),
  "circle-not-found": () => m.agent_approvals_insert_failed_circle_not_found(),
  "read-only-circle": () => m.agent_approvals_insert_failed_read_only_circle(),
  "limit-reached": () => m.agent_approvals_insert_failed_limit_reached(),
  unavailable: () => m.agent_approvals_insert_failed_unavailable(),
  failed: () => m.agent_approvals_insert_failed_generic(),
};

export const insertFailureLine = (reason: IntegrationInsertFailureReason) =>
  INSERT_FAILURE_LINES[reason]();

const ACTION_FAILURE_LINES: Record.ReadonlyRecord<IntegrationActionFailureReason, () => string> = {
  "not-found": () => m.agent_approvals_action_failed_not_found(),
  "not-offered": () => m.agent_approvals_action_failed_not_offered(),
  ambiguous: () => m.agent_approvals_action_failed_ambiguous(),
  "invalid-input": () => m.agent_approvals_action_failed_invalid_input(),
  forbidden: () => m.agent_approvals_action_failed_forbidden(),
  closed: () => m.agent_approvals_action_failed_closed(),
  stale: () => m.agent_approvals_action_failed_stale(),
  unavailable: () => m.agent_approvals_action_failed_unavailable(),
  failed: () => m.agent_approvals_action_failed_generic(),
};

export const actionFailureLine = (reason: IntegrationActionFailureReason) =>
  ACTION_FAILURE_LINES[reason]();
