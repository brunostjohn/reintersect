import type {
  AppAccessChange,
  ProposeAppPublishFailureReason,
  ShowAppPreviewFailureReason,
} from "@reintersect/database/agentTranscript";
import type { ChainPart, IndexedChainPart } from "$lib/components/agents/parts/types";
import type {
  AppBuilderActivity,
  AppBuilderToolPart,
  AppPreviewReady,
  AppPublishProposal,
  PublishRequestSummary,
} from "./types";
import { m } from "@reintersect/copy/messages";
import {
  APP_BUILDER_TOOL_PART_TYPES,
  LinkAppRepositoryOutput,
  ProposeAppPublishOutput,
  ShowAppPreviewOutput,
} from "@reintersect/database/agentTranscript";
import { Array, Match, Option, Schema } from "effect";
import { resolve } from "$app/paths";
import { tryActivity, tryApprovalRequestOf } from "./tryPreviewParts";

const APP_BUILDER_TYPES: ReadonlySet<string> = new Set(APP_BUILDER_TOOL_PART_TYPES);

const SETTLED_STATES: ReadonlySet<string> = new Set([
  "output-available",
  "output-error",
  "output-denied",
]);

const ACCESS_LIST = new Intl.ListFormat("en-GB", { style: "long", type: "conjunction" });

const PREVIEW_FAILURES = {
  "not-found": () => m.agent_approvals_app_preview_failed_not_found(),
  "not-preview": () => m.agent_approvals_app_preview_failed_not_preview(),
} satisfies Record<ShowAppPreviewFailureReason, () => string>;

const PUBLISH_FAILURES = {
  "not-found": () => m.agent_approvals_app_publish_failed_not_found(),
  "not-preview": () => m.agent_approvals_app_publish_failed_not_preview(),
  "no-bundle": () => m.agent_approvals_app_publish_failed_no_bundle(),
  "already-published": () => m.agent_approvals_app_publish_failed_already_published(),
} satisfies Record<ProposeAppPublishFailureReason, () => string>;

const ACCESS_NOUNS = {
  scopes: () => m.agent_approvals_app_access_scopes(),
  egress_hosts: () => m.agent_approvals_app_access_egress_hosts(),
  domains: () => m.agent_approvals_app_access_domains(),
  events: () => m.agent_approvals_app_access_events(),
  mcp: () => m.agent_approvals_app_access_mcp(),
  actions: () => m.agent_approvals_app_access_actions(),
  message_actions: () => m.agent_approvals_app_access_message_actions(),
} satisfies Record<AppAccessChange, () => string>;

const decodePreview = Schema.decodeUnknownOption(ShowAppPreviewOutput);

const decodePublish = Schema.decodeUnknownOption(ProposeAppPublishOutput);

const decodeLink = Schema.decodeUnknownOption(LinkAppRepositoryOutput);

export const isAppBuilderToolPart = (part: { readonly type: string }): part is AppBuilderToolPart =>
  APP_BUILDER_TYPES.has(part.type);

const appBuilderPartOf = (part: { readonly type: string }) =>
  isAppBuilderToolPart(part) ? Option.some(part) : Option.none<AppBuilderToolPart>();

export const pendingTryParts = (
  items: ReadonlyArray<IndexedChainPart>,
  fullParts: ReadonlyMap<number, ChainPart>,
) =>
  Array.filterMap(items, ({ part, partIndex }) =>
    appBuilderPartOf(fullParts.get(partIndex) ?? part).pipe(
      Option.filter((found) => Option.isSome(tryApprovalRequestOf(found))),
      Option.map((found) => ({ part: found, partIndex })),
    ),
  );

const outputOf = (part: AppBuilderToolPart) =>
  part.state === "output-available" ? part.output : undefined;

const previewOutputOf = (part: AppBuilderToolPart) =>
  part.type === "tool-ShowAppPreview" ? decodePreview(outputOf(part)) : Option.none();

const publishOutputOf = (part: AppBuilderToolPart) =>
  part.type === "tool-ProposeAppPublish" ? decodePublish(outputOf(part)) : Option.none();

export const readyPreviewOf = (part: AppBuilderToolPart) =>
  Option.filter(
    previewOutputOf(part),
    (output): output is AppPreviewReady => output.status === "ready",
  );

export const proposalOf = (part: AppBuilderToolPart) =>
  Option.filter(
    publishOutputOf(part),
    (output): output is AppPublishProposal => output.status === "proposed",
  );

const alert = (label: string): AppBuilderActivity => ({ icon: "alert", label });

const previewActivity = (part: AppBuilderToolPart): AppBuilderActivity => {
  if (!SETTLED_STATES.has(part.state)) {
    return { icon: "preview", label: m.agent_approvals_app_preview_running() };
  }

  return Option.match(previewOutputOf(part), {
    onNone: () => alert(m.agent_approvals_app_preview_failed()),
    onSome: (output) =>
      output.status === "ready"
        ? {
            icon: "preview",
            label: m.agent_approvals_app_preview_ready({ appName: output.appName }),
          }
        : alert(PREVIEW_FAILURES[output.reason]()),
  });
};

const publishActivity = (part: AppBuilderToolPart): AppBuilderActivity => {
  if (!SETTLED_STATES.has(part.state)) {
    return { icon: "publish", label: m.agent_approvals_app_publish_running() };
  }

  return Option.match(publishOutputOf(part), {
    onNone: () => alert(m.agent_approvals_app_publish_failed()),
    onSome: (output) =>
      output.status === "proposed"
        ? {
            icon: "publish",
            label: m.agent_approvals_app_publish_proposed({ appName: output.appName }),
          }
        : alert(PUBLISH_FAILURES[output.reason]()),
  });
};

const linkActivity = (part: AppBuilderToolPart): AppBuilderActivity => {
  if (!SETTLED_STATES.has(part.state)) {
    return { icon: "repository", label: m.agent_approvals_app_source_linking() };
  }

  return Option.match(decodeLink(outputOf(part)), {
    onNone: () => alert(m.agent_approvals_app_source_link_failed()),
    onSome: (output) =>
      Match.value(output).pipe(
        Match.when({ status: "linked" }, ({ appName }) => ({
          icon: "repository" as const,
          label: m.agent_approvals_app_source_linked({ appName }),
        })),
        Match.when({ status: "already-linked" }, ({ appName }) => ({
          icon: "repository" as const,
          label: m.agent_approvals_app_source_already_linked({ appName }),
        })),
        Match.orElse(() => alert(m.agent_approvals_app_source_link_failed())),
      ),
  });
};

export const appBuilderActivityOf = (part: AppBuilderToolPart) =>
  Match.value(part.type).pipe(
    Match.when("tool-ShowAppPreview", () => previewActivity(part)),
    Match.when("tool-TryAppPreview", () => tryActivity(part)),
    Match.when("tool-ProposeAppPublish", () => publishActivity(part)),
    Match.when("tool-LinkAppRepository", () => linkActivity(part)),
    Match.exhaustive,
  );

export const accessChangesLine = ({
  firstPublish,
  accessChanges,
}: Pick<AppPublishProposal, "firstPublish" | "accessChanges">) => {
  if (accessChanges.length === 0) {
    return firstPublish
      ? m.agent_approvals_app_publish_access_first_none()
      : m.agent_approvals_app_publish_access_same();
  }

  const access = ACCESS_LIST.format(Array.map(accessChanges, (change) => ACCESS_NOUNS[change]()));

  return firstPublish
    ? m.agent_approvals_app_publish_access_first({ access })
    : m.agent_approvals_app_publish_access_more({ access });
};

export const publishStatusLine = ({ status, canDecide, decidedBy }: PublishRequestSummary) => {
  const person = decidedBy ?? m.agent_approvals_app_publish_someone();

  return Match.value(status).pipe(
    Match.when("pending", () =>
      canDecide
        ? m.agent_approvals_app_publish_you_review()
        : m.agent_approvals_app_publish_waiting_admin(),
    ),
    Match.when("approved", () => m.agent_approvals_app_publish_approved({ person })),
    Match.when("declined", () => m.agent_approvals_app_publish_declined({ person })),
    Match.when("superseded", () => m.agent_approvals_app_publish_superseded()),
    Match.exhaustive,
  );
};

export const playgroundHref = ({
  appId,
  versionId,
}: Pick<AppPreviewReady, "appId" | "versionId">) =>
  `${resolve(`/dev/${appId}`)}?${new URLSearchParams({ version: versionId }).toString()}`;

export const publishReviewHref = (requestId: string) =>
  `${resolve("/apps/install")}?${new URLSearchParams({ publish: requestId }).toString()}`;
