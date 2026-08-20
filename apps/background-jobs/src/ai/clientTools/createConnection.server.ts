import { readToolkitMetadata } from "@reintersect/effect/services";
import { Effect } from "effect";
import { createConnection } from "#ai/clientTools/createConnection.client";
import { createClientToolHandler } from "#ai/clientTools/lib";

export const handleCreateConnection = createClientToolHandler({
  toolName: "createConnection",
  tool: createConnection,
  handler: ({ toolkitSlug }) =>
    readToolkitMetadata(toolkitSlug).pipe(
      Effect.tap(({ name }) => Effect.annotateCurrentSpan({ "toolkit.name": name })),
      Effect.catchAll((error) =>
        Effect.logWarning("Failed to warm toolkit metadata for a connection prompt", {
          toolkitSlug,
          error,
        }),
      ),
      Effect.withSpan("ai.createConnection.warmToolkitMetadata", { attributes: { toolkitSlug } }),
    ),
});
