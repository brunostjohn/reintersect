import type { PreviewIntegrationBlockPayload } from "@reintersect/backend/client";
import { Effect } from "effect";
import { AppReferencesRPCClient, eq, IntegrationBlocksRPCClient } from "$lib/effect";

export const playgroundQueryRoot = ["integrationPlayground"];

export const playgroundPreviewKey = (installId: string, blockType: string, propsJson: string) => [
  ...playgroundQueryRoot,
  "preview",
  installId,
  blockType,
  propsJson,
];

export const playgroundReferenceKey = (installId: string, url: string) => [
  ...playgroundQueryRoot,
  "reference",
  installId,
  url,
];

export const playgroundInstallKeys = (installId: string) => [
  [...playgroundQueryRoot, "preview", installId],
  [...playgroundQueryRoot, "reference", installId],
];

export type PlaygroundProps = typeof PreviewIntegrationBlockPayload.Type.props;

interface PreviewOptions {
  readonly installId: string;
  readonly blockType: string;
  readonly propsJson: string;
  readonly props: PlaygroundProps;
}

export const playgroundPreviewOptions = ({
  installId,
  blockType,
  propsJson,
  props,
}: PreviewOptions) =>
  eq.queryOptions({
    queryKey: playgroundPreviewKey(installId, blockType, propsJson),
    queryFn: () =>
      Effect.gen(function* () {
        const client = yield* IntegrationBlocksRPCClient;

        return yield* client.PreviewIntegrationBlock({ installId, blockType, props });
      }),
  });

export const readPlaygroundPreview = (blockId: string) =>
  Effect.gen(function* () {
    const client = yield* IntegrationBlocksRPCClient;

    return yield* client.ReadIntegrationBlockPreview({ blockId });
  });

export const playgroundReferenceOptions = (installId: string, url: string) =>
  eq.queryOptions({
    queryKey: playgroundReferenceKey(installId, url),
    queryFn: () =>
      Effect.gen(function* () {
        const blocks = yield* IntegrationBlocksRPCClient;
        const references = yield* AppReferencesRPCClient;

        const [{ match }, previewed] = yield* Effect.all(
          [
            blocks.MatchIntegrationReferenceUrl({ installId, url }),
            references.PreviewIntegrationReferences({ urls: [url] }),
          ],
          { concurrency: "unbounded" },
        );

        return { match, result: previewed[0] ?? null };
      }),
  });
