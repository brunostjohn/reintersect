import { logRpcFailure } from "#utils/rpcFailures";
import { previewIntegrationReferences, resolveIntegrationReferences } from "./resolve";
import { AppReferencesRPC } from "./rpc";
import { searchIntegrationReferences } from "./search";

const logFailure = logRpcFailure({
  scope: "appReferences",
  infrastructureTags: ["DbError", "AppReferenceSearchUnavailableError"],
});

export const AppReferencesRPCLive = AppReferencesRPC.toLayer({
  ResolveIntegrationReferences: (payload) =>
    resolveIntegrationReferences(payload).pipe(logFailure("resolveIntegrationReferences")),
  PreviewIntegrationReferences: ({ urls }) =>
    previewIntegrationReferences(urls).pipe(logFailure("previewIntegrationReferences")),
  SearchIntegrationReferences: (payload) =>
    searchIntegrationReferences(payload).pipe(logFailure("searchIntegrationReferences")),
});
