import type { AppInstallKind, IntegrationBlockSource } from "@reintersect/database/generatedClient";
import type {
  AppInstallAnalyticsKind,
  IntegrationBlockActionFailureReason,
  IntegrationBlockHostKind,
  IntegrationBlockInsertSource,
} from "#services/analytics/types";
import { Match, Option, Schema } from "effect";
import {
  AppInteractiveDeliveryError,
  appDeliveryFailureCode,
} from "#services/apps/delivery/errors";
import {
  IntegrationBlockRenderInvalidError,
  IntegrationBlockStateInvalidError,
  IntegrationBlockVersionConflictError,
} from "./errors";

interface HostColumns {
  readonly commentId: string | null;
  readonly messageId: string | null;
}

const INSTALL_ANALYTICS_KINDS = {
  Workspace: "workspace",
  DevMember: "dev",
} as const satisfies Record<AppInstallKind, AppInstallAnalyticsKind>;

const INSERT_ANALYTICS_SOURCES = {
  Slash: "slash",
  Agent: "agent",
  Api: "api",
  MessageAction: "message_action",
  Clone: "clone",
  Playground: "playground",
  Command: "command",
} as const satisfies Record<IntegrationBlockSource, IntegrationBlockInsertSource>;

export const installAnalyticsKind = (kind: AppInstallKind) => INSTALL_ANALYTICS_KINDS[kind];

export const blockInsertAnalyticsSource = (source: IntegrationBlockSource) =>
  INSERT_ANALYTICS_SOURCES[source];

export const blockHostKind = ({ commentId, messageId }: HostColumns): IntegrationBlockHostKind =>
  Match.value({ commentId, messageId }).pipe(
    Match.when({ messageId: Match.string }, () => "message" as const),
    Match.when({ commentId: Match.string }, () => "reply" as const),
    Match.orElse(() => "conversation" as const),
  );

export const actionFailureReason = (
  failure: unknown,
): Option.Option<IntegrationBlockActionFailureReason> =>
  Match.value(failure).pipe(
    Match.when(Schema.is(AppInteractiveDeliveryError), (delivery) =>
      Option.some(appDeliveryFailureCode(delivery)),
    ),
    Match.when(Schema.is(IntegrationBlockRenderInvalidError), () =>
      Option.some("invalid_tree" as const),
    ),
    Match.when(Schema.is(IntegrationBlockStateInvalidError), () =>
      Option.some("invalid_state" as const),
    ),
    Match.when(Schema.is(IntegrationBlockVersionConflictError), () =>
      Option.some("conflict" as const),
    ),
    Match.orElse(() => Option.none()),
  );
