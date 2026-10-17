import type { AgentAppPreviewsResult, MyAppInstallsResult } from "@reintersect/zero";
import type { ConversationApp, ConversationAppPreview } from "./types.ts";
import { Array, Option, Order, Schema } from "effect";

const ReadyAppPreviewItem = Schema.Struct({
  state: Schema.Literal("output-available"),
  output: Schema.Struct({ status: Schema.Literal("ready"), appId: Schema.String }),
});

const decodeReadyPreview = Schema.decodeUnknownOption(ReadyAppPreviewItem);

const byRecency = Order.combineAll([
  Order.mapInput(Order.number, ({ createdAt }: ConversationAppPreview) => createdAt),
  Order.mapInput(Order.number, ({ stepIndex }: ConversationAppPreview) => stepIndex),
  Order.mapInput(Order.number, ({ partIndex }: ConversationAppPreview) => partIndex),
]);

const previewOf = ({
  preview,
  assistantMessageId,
  stepIndex,
  partIndex,
  segment,
}: AgentAppPreviewsResult[number]) =>
  Option.map(
    decodeReadyPreview(preview),
    ({ output }): ConversationAppPreview => ({
      appId: output.appId,
      assistantMessageId,
      createdAt: segment?.createdAt ?? 0,
      stepIndex,
      partIndex,
    }),
  );

const ownedAppsOf = (installs: MyAppInstallsResult) =>
  new Map(
    Array.filterMap(installs, ({ appId, app }) =>
      Option.map(Option.fromNullable(app), (row) => [appId, row] as const),
    ),
  );

export interface ConversationAppsOfOptions {
  readonly previews: AgentAppPreviewsResult;
  readonly installs: MyAppInstallsResult;
}

export const conversationAppsOf = ({ previews, installs }: ConversationAppsOfOptions) => {
  const owned = ownedAppsOf(installs);
  const ownedPreviews = Array.sort(
    Array.filter(Array.filterMap(previews, previewOf), ({ appId }) => owned.has(appId)),
    byRecency,
  );
  const latestFirst = Array.dedupeWith(Array.reverse(ownedPreviews), (a, b) => a.appId === b.appId);
  const apps = Array.filterMap(latestFirst, ({ appId }) =>
    Option.map(
      Option.fromNullable(owned.get(appId)),
      (app): ConversationApp => ({
        appId,
        name: app.name,
        iconAssetId: app.iconAssetId,
        iconTransformedAt: app.iconTransformedAt,
      }),
    ),
  );

  return { previews: ownedPreviews, apps };
};
