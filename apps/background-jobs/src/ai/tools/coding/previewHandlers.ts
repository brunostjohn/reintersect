import type { Tool } from "@effect/ai";
import type { ShowPreview, StartPreview, StopPreview } from "./previewTools";
import { Effect } from "effect";
import { CodingWorkspace } from "#services/codingWorkspace";

export const StartPreviewLive = Effect.fn("ai.StartPreviewLive")(function* (
  input: Tool.Parameters<typeof StartPreview>,
) {
  const workspace = yield* CodingWorkspace;

  return { previews: yield* workspace.startPreview(input) };
});

export const ListPreviewsLive = Effect.fn("ai.ListPreviewsLive")(function* () {
  const workspace = yield* CodingWorkspace;

  return { previews: yield* workspace.listPreviews() };
});

export const ShowPreviewLive = Effect.fn("ai.ShowPreviewLive")(function* (
  input: Tool.Parameters<typeof ShowPreview>,
) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace.showPreview(input);
});

export const StopPreviewLive = Effect.fn("ai.StopPreviewLive")(function* (
  input: Tool.Parameters<typeof StopPreview>,
) {
  const workspace = yield* CodingWorkspace;

  return yield* workspace.stopPreview(input.previewId);
});
