import { Tool } from "@effect/ai";
import { InvocationStatus } from "@reintersect/effect/ai";
import { Schema } from "effect";
import { CodingToolDependencies, CodingToolFailure } from "./common";
import { PreviewSummary, StartPreviewParameters } from "./previewSchemas";

export const StartPreview = Tool.make("StartPreview", {
  dependencies: CodingToolDependencies,
  parameters: StartPreviewParameters,
  description:
    "Reserve a stable authenticated preview URL for a sandbox port. Without commandId it returns a reservation: launch the app with StartCommand, then call again with its commandId to verify listener ownership and readiness before activation. The repository comes from the command, or from the only open repository when no command is given. Never claim a waiting URL is live. Does not start the app or modify its configuration.",
  success: PreviewSummary,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Publish preview")
  .annotate(InvocationStatus, { invoking: "Publishing a preview", invoked: "Published a preview" })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, true);

export const ListPreviews = Tool.make("ListPreviews", {
  dependencies: CodingToolDependencies,
  parameters: {},
  description:
    "List this conversation's stable preview URLs and current publication state without restarting its sandbox.",
  success: Schema.Struct({ previews: Schema.Array(PreviewSummary) }),
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "List previews")
  .annotate(InvocationStatus, { invoking: "Listing previews", invoked: "Listed previews" })
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);

export const StopPreview = Tool.make("StopPreview", {
  dependencies: CodingToolDependencies,
  parameters: {
    previewId: Schema.String.pipe(
      Schema.annotations({
        description: "Preview ID returned by StartPreview or ListPreviews.",
      }),
    ),
  },
  description:
    "Unpublish a preview immediately, preserving its URL for later reuse. The app continues running; use StopCommand to terminate it.",
  success: PreviewSummary,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Unpublish preview")
  .annotate(InvocationStatus, {
    invoking: "Unpublishing a preview",
    invoked: "Unpublished a preview",
  })
  .annotate(Tool.Readonly, false)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false);
