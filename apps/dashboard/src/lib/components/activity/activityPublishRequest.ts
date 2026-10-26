import type { AppPublishRequestViewSchema } from "@reintersect/backend/client";
import { Effect } from "effect";
import { isAppAccessEmpty } from "$lib/components/apps/appAccess";
import { AppPublishRequestsRPCClient } from "$lib/effect";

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
