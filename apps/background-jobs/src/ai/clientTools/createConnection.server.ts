import { internalToolkitSlug } from "@reintersect/effect/schema";
import { readToolkitMetadata } from "@reintersect/effect/services";
import { Effect } from "effect";
import { createConnection } from "#ai/clientTools/createConnection.client";
import { createClientToolHandler } from "#ai/clientTools/lib";

export const handleCreateConnection = createClientToolHandler({
  toolName: "createConnection",
  tool: createConnection,
  handler: ({ toolkitSlug }) => {
    const providerSlug = internalToolkitSlug(toolkitSlug);

    return readToolkitMetadata(providerSlug).pipe(
      Effect.tap(({ name }) => Effect.annotateCurrentSpan({ "toolkit.name": name })),
      Effect.catchAll((error) =>
        Effect.logWarning("Failed to warm toolkit metadata for a connection prompt", {
          toolkitSlug: providerSlug,
          error,
        }),
      ),
      Effect.withSpan("ai.createConnection.warmToolkitMetadata", {
        attributes: { toolkitSlug: providerSlug },
      }),
    );
  },
});
