import { Tool } from "@effect/ai";
import { InvocationStatus } from "@reintersect/effect/ai";
import { Schema } from "effect";
import { CodingToolDependencies, CodingToolFailure } from "./common";
import { PreviewSummary, StartPreviewParameters, StartPreviewResult } from "./previewSchemas";

export const StartPreview = Tool.make("StartPreview", {
  dependencies: CodingToolDependencies,
  parameters: StartPreviewParameters,
  description:
    "Publish stable authenticated preview URLs for sandbox ports. Pass `ports` (up to 8, each with optional protocol and name) or omit it to publish every port currently listening. Each result carries `status`: `active` means the port answered the loopback probe now; `waiting_for_server` carries a `reason` (connection_refused, timeout, tls_failed). `commandId` only attributes a repository; previews do not require a running command and outlive it. Never restart an app to publish it: fix the server and call again.",
  success: StartPreviewResult,
  failure: CodingToolFailure,
})
  .annotate(Tool.Title, "Publish previews")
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
