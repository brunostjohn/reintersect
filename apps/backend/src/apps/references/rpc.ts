import { Rpc, RpcGroup } from "@effect/rpc";
import { Schema } from "effect";
import { AppsDisabledError } from "#apps/registry/errors";
import { DbError } from "#errors/index";
import { OrgRpcMiddleware } from "#middleware/org/definition";
import {
  AppReferenceAppNotInstalledError,
  AppReferenceKindNotSearchableError,
  AppReferenceSearchUnavailableError,
} from "./errors";
import {
  IntegrationReferenceUrlResultSchema,
  PreviewIntegrationReferencesPayload,
  ResolveIntegrationReferencesPayload,
  SearchIntegrationReferencesPayload,
  SearchIntegrationReferencesSuccess,
} from "./schemas";

export * from "./errors";
export * from "./schemas";

export class AppReferencesRPC extends RpcGroup.make(
  Rpc.make("ResolveIntegrationReferences", {
    payload: ResolveIntegrationReferencesPayload,
    success: Schema.Array(IntegrationReferenceUrlResultSchema),
    error: Schema.Union(AppsDisabledError, DbError),
  }),
  Rpc.make("PreviewIntegrationReferences", {
    payload: PreviewIntegrationReferencesPayload,
    success: Schema.Array(IntegrationReferenceUrlResultSchema),
    error: Schema.Union(AppsDisabledError, DbError),
  }),
  Rpc.make("SearchIntegrationReferences", {
    payload: SearchIntegrationReferencesPayload,
    success: SearchIntegrationReferencesSuccess,
    error: Schema.Union(
      AppsDisabledError,
      DbError,
      AppReferenceAppNotInstalledError,
      AppReferenceKindNotSearchableError,
      AppReferenceSearchUnavailableError,
    ),
  }),
).middleware(OrgRpcMiddleware) {}
