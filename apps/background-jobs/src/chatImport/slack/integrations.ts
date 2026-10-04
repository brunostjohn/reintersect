import type { SlackDetectedIntegration } from "@reintersect/slack-export";
import { PrismaService } from "@reintersect/database";
import { Array, Effect, Order, pipe } from "effect";

const BY_NAME = Order.mapInput(Order.string, (detected: SlackDetectedIntegration) =>
  detected.name.toLowerCase(),
);

interface RecordDetectedIntegrationsOptions {
  readonly importId: string;
  readonly detections: ReadonlyArray<SlackDetectedIntegration>;
}

export const recordDetectedIntegrations = Effect.fn("chatImport.recordDetectedIntegrations")(
  function* ({ importId, detections }: RecordDetectedIntegrationsOptions) {
    const db = yield* PrismaService;

    if (detections.length === 0) return;

    const imported = yield* db.chatImport.findUniqueOrThrow({
      where: { id: importId },
      select: { detectedIntegrations: true },
    });
    const merged = pipe(
      Array.appendAll(imported.detectedIntegrations, detections),
      Array.dedupeWith((left, right) => left.slug === right.slug),
      Array.sort(BY_NAME),
    );

    yield* Effect.annotateCurrentSpan({ "slack_import.integration_count": merged.length });
    yield* db.chatImport.update({
      where: { id: importId },
      data: { detectedIntegrations: merged },
    });
  },
);
