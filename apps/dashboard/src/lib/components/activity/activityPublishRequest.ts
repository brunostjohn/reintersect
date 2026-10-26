import type { AppPublishRequestViewSchema } from "@reintersect/backend/client";
import type { AppAccessListing } from "$lib/components/apps/types";
import { m } from "@reintersect/copy/messages";
import { Array, Effect, Option } from "effect";
import { isAppAccessEmpty } from "$lib/components/apps/appAccess";
import { AppPublishRequestsRPCClient, eq } from "$lib/effect";

export type ActivityPublishRequest = typeof AppPublishRequestViewSchema.Type;

export type ActivityPublishView =
  | { readonly _tag: "ready"; readonly request: ActivityPublishRequest }
  | { readonly _tag: "missing" };

export type ActivityPublishOutcome =
  | { readonly _tag: "decided"; readonly request: ActivityPublishRequest }
  | { readonly _tag: "stale" }
  | { readonly _tag: "review" };

export const publishRequestQueryKey = (orgId: string, requestId: string) => [
  "activityPublishRequest",
  orgId,
  requestId,
];

export const opensInPlace = ({
  installConfig,
  missingEnv,
  workspaceInstall,
  added,
}: ActivityPublishRequest) =>
  installConfig === null &&
  missingEnv.length === 0 &&
  workspaceInstall !== "suspended" &&
  isAppAccessEmpty(added);

export const loadPublishRequest = (requestId: string) =>
  Effect.gen(function* () {
    const client = yield* AppPublishRequestsRPCClient;

    return yield* client.GetAppPublishRequest({ requestId }).pipe(
      Effect.map((request): ActivityPublishView => ({ _tag: "ready", request })),
      Effect.catchTags({
        AppPublishRequestNotFoundError: () =>
          Effect.succeed<ActivityPublishView>({ _tag: "missing" }),
        AppsDisabledError: () => Effect.succeed<ActivityPublishView>({ _tag: "missing" }),
      }),
    );
  }).pipe(Effect.provide(AppPublishRequestsRPCClient.Default));

const PUBLISH_REQUEST_STALE_MS = 30_000;

export const publishRequestQueryOptions = (orgId: string, requestId: string) =>
  eq.queryOptions({
    queryKey: publishRequestQueryKey(orgId, requestId),
    staleTime: PUBLISH_REQUEST_STALE_MS,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: () => loadPublishRequest(requestId),
  });

const STALE = () => Effect.succeed<ActivityPublishOutcome>({ _tag: "stale" });

const REVIEW = () => Effect.succeed<ActivityPublishOutcome>({ _tag: "review" });

export const approvePublishRequest = (requestId: string) =>
  Effect.gen(function* () {
    const client = yield* AppPublishRequestsRPCClient;

    return yield* client.ApproveAppPublishRequest({ requestId }).pipe(
      Effect.map((request): ActivityPublishOutcome => ({ _tag: "decided", request })),
      Effect.catchTags({
        AppInstallConfigInvalidError: REVIEW,
        AppPublishRequestBlockedError: REVIEW,
        AppNotInstallableError: REVIEW,
        AppPublishRequestDecidedError: STALE,
        AppPublishRequestNotPermittedError: STALE,
        AppPublishRequestNotFoundError: STALE,
        AppsDisabledError: STALE,
      }),
    );
  }).pipe(Effect.provide(AppPublishRequestsRPCClient.Default));

export const declinePublishRequest = (requestId: string) =>
  Effect.gen(function* () {
    const client = yield* AppPublishRequestsRPCClient;

    return yield* client.DeclineAppPublishRequest({ requestId }).pipe(
      Effect.map((request): ActivityPublishOutcome => ({ _tag: "decided", request })),
      Effect.catchTags({
        AppPublishRequestDecidedError: STALE,
        AppPublishRequestNotPermittedError: STALE,
        AppPublishRequestNotFoundError: STALE,
        AppsDisabledError: STALE,
      }),
    );
  }).pipe(Effect.provide(AppPublishRequestsRPCClient.Default));

const ACCESS_PARTS = [
  ["scopes", m.activity_publish_part_scopes],
  ["egressHosts", m.activity_publish_part_hosts],
  ["events", m.activity_publish_part_events],
  ["actions", m.activity_publish_part_actions],
  ["blocks", m.activity_publish_part_blocks],
  ["domains", m.activity_publish_part_domains],
  ["references", m.activity_publish_part_references],
  ["messageActions", m.activity_publish_part_message_actions],
] as const;

export const publishAccessSummary = (access: AppAccessListing) =>
  [
    ...Array.filterMap(ACCESS_PARTS, ([key, label]) =>
      access[key].length > 0 ? Option.some(label({ count: access[key].length })) : Option.none(),
    ),
    ...(access.mcpUrl === null ? [] : [m.activity_publish_part_mcp()]),
  ].join(" · ");
