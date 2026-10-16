import type { ComposioToolRef, ConnectedToolRef } from "#services/connectedTools/types";
import { Effect, Option } from "effect";
import { ConnectorCatalogComposio } from "./catalogComposio";
import { composioDocumentId, composioToolDocument, mcpDocumentId } from "./catalogDocuments";
import {
  deleteConnectorToolDocuments,
  updateConnectorToolVersion,
  upsertConnectorToolDocuments,
} from "./catalogIndex";
import { composioRefOf } from "./catalogResolve";

const NOT_FOUND_STATUS = 404;

export const connectorToolDocumentIdOf = (ref: ConnectedToolRef) =>
  ref.source === "composio"
    ? composioDocumentId(ref.slug)
    : mcpDocumentId({ connectorId: ref.connectorId, slug: ref.slug });

export const removeConnectorTool = Effect.fn("connectedTools.heal.remove")(function* (
  ref: ConnectedToolRef,
) {
  yield* Effect.annotateCurrentSpan({
    "connectedTools.slug": ref.slug,
    "connectedTools.source": ref.source,
  });

  yield* Effect.logInfo("Removing a connected tool the provider no longer has", {
    slug: ref.slug,
    source: ref.source,
  });
  yield* deleteConnectorToolDocuments([connectorToolDocumentIdOf(ref)]);
});

export interface SetConnectorToolVersionOptions {
  readonly ref: ComposioToolRef;
  readonly version: string;
}

export const setConnectorToolVersion = Effect.fn("connectedTools.heal.setVersion")(function* ({
  ref,
  version,
}: SetConnectorToolVersionOptions) {
  yield* Effect.annotateCurrentSpan({
    "connectedTools.slug": ref.slug,
    "connectedTools.version": version,
  });

  yield* updateConnectorToolVersion({ id: composioDocumentId(ref.slug), version });
});

export const refreshConnectorToolVersion = Effect.fn("connectedTools.heal.refreshVersion")(
  function* (slug: string) {
    const composio = yield* ConnectorCatalogComposio;

    yield* Effect.annotateCurrentSpan("connectedTools.slug", slug);

    const tool = yield* composio.retrieveTool(slug).pipe(
      Effect.asSome,
      Effect.catchIf(
        (error) => error.status === NOT_FOUND_STATUS,
        () => Effect.succeedNone,
      ),
    );

    return yield* Option.match(tool, {
      onNone: () =>
        deleteConnectorToolDocuments([composioDocumentId(slug)]).pipe(
          Effect.as(Option.none<ComposioToolRef>()),
        ),
      onSome: (found) => {
        const document = composioToolDocument(found);

        return upsertConnectorToolDocuments([document]).pipe(
          Effect.as(Option.some(composioRefOf(document))),
        );
      },
    });
  },
);
