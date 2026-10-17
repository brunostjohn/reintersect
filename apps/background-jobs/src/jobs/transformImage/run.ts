import type { RunTransformImageOptions } from "./types";
import { Effect, Match } from "effect";
import { transformEntityImage } from "./entity";
import { transformFileUpload } from "./file";
import { transformWebImage } from "./web";

export const runTransformImage = Effect.fn("TransformImageJob.core")(function* ({
  target,
  ...capabilities
}: RunTransformImageOptions) {
  yield* Match.value(target).pipe(
    Match.tag("file", (fileTarget) => transformFileUpload(capabilities, fileTarget)),
    Match.tag(
      "app",
      "app-stream",
      "emoji",
      "member-banner",
      "org",
      "team",
      "user",
      (entityTarget) => transformEntityImage(capabilities, entityTarget),
    ),
    Match.tag("link", "favicon", (webTarget) => transformWebImage(capabilities, webTarget)),
    Match.exhaustive,
  );
});
