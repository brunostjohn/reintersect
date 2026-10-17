import type { ReintersectAppIconContentType } from "@reintersect/api/apps";
import type { CliClient } from "./client";
import type { CliProject } from "./project";
import { FileSystem, Path } from "@effect/platform";
import {
  REINTERSECT_APP_ICON_MAX_BYTES,
  reintersectAppIconContentTypeOf,
} from "@reintersect/api/apps";
import { Effect, Either } from "effect";
import { CliAppIconError } from "./errors";

type AppIconProblem = CliAppIconError["reason"];

export interface AppIcon {
  readonly file: string;
  readonly bytes: Uint8Array;
  readonly contentType: ReintersectAppIconContentType;
}

interface UploadAppIconOptions {
  readonly client: CliClient;
  readonly appId: string;
  readonly icon: AppIcon;
}

export const APP_ICON_PROBLEMS = {
  missing: (file: string) =>
    `Couldn't find the app icon at ${file}. Add the image there, or fix the icon path in createReintersectApp.`,
  empty: (file: string) => `The app icon at ${file} is empty. Save an image there and try again.`,
  "too-large": (file: string) =>
    `The app icon at ${file} is larger than 1 MB. Use a smaller image and try again.`,
  "unsupported-type": (file: string) =>
    `The app icon at ${file} isn't a PNG, JPEG, GIF, WebP or AVIF image. Convert it and try again.`,
} as const satisfies Record<CliAppIconError["reason"], (file: string) => string>;

const problem = (reason: AppIconProblem) => Either.left(reason);

const appIconContentOf = (bytes: Uint8Array) => {
  if (bytes.byteLength === 0) return problem("empty");
  if (bytes.byteLength > REINTERSECT_APP_ICON_MAX_BYTES) return problem("too-large");

  return Either.fromOption(
    reintersectAppIconContentTypeOf(bytes),
    (): AppIconProblem => "unsupported-type",
  );
};

export const readAppIcon = Effect.fn("cli.icon.read")(function* (
  project: CliProject,
  iconFile: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;

  const absolute = path.resolve(project.root, iconFile);
  const file = path.relative(project.root, absolute);
  const missing = new CliAppIconError({ file, reason: "missing" });
  const exists = yield* fs.exists(absolute).pipe(Effect.orElseSucceed(() => false));

  if (!exists) return yield* missing;

  const bytes = yield* fs.readFile(absolute).pipe(Effect.mapError(() => missing));

  return yield* Either.match(appIconContentOf(bytes), {
    onLeft: (reason) => Effect.fail(new CliAppIconError({ file, reason })),
    onRight: (contentType) => Effect.succeed({ file, bytes, contentType } satisfies AppIcon),
  });
});

export const uploadAppIcon = Effect.fn("cli.icon.upload")(function* ({
  client,
  appId,
  icon,
}: UploadAppIconOptions) {
  const path = yield* Path.Path;

  const payload = new FormData();

  payload.set(
    "icon",
    new Blob([Uint8Array.from(icon.bytes)], { type: icon.contentType }),
    path.basename(icon.file),
  );

  const uploaded = yield* client.icons.upload({ path: { appId }, payload });

  return uploaded.assetId;
});
