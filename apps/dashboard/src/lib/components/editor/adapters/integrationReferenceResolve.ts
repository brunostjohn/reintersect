import type {
  IntegrationInsertTarget,
  IntegrationReferencePlacement,
} from "@reintersect/tiptap-svelte";
import { Array, Effect, Option } from "effect";
import { AppReferencesRPCClient } from "$lib/effect";

interface ResolveIntegrationPlacementOptions {
  readonly url: string;
  readonly target: IntegrationInsertTarget | undefined;
  readonly source: "paste" | "search";
}

export const resolveIntegrationPlacement = ({
  url,
  target,
  source,
}: ResolveIntegrationPlacementOptions) =>
  Effect.gen(function* () {
    const client = yield* AppReferencesRPCClient;

    const answers = yield* client.ResolveIntegrationReferences({
      urls: [url],
      source,
      ...(target?.kind === "circle" ? { circleId: target.circleId } : {}),
    });

    return Array.findFirst(answers, (answer) =>
      answer._tag === "Resolved"
        ? Option.some<IntegrationReferencePlacement>({
            identifier: answer.details.identifier,
            url: answer.details.url,
          })
        : Option.none(),
    );
  });
