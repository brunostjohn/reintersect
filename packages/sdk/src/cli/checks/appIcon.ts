import type { CliProject } from "#cli/project";
import type { CheckedApp } from "./types";
import { Effect, Option } from "effect";
import { APP_ICON_PROBLEMS, readAppIcon } from "#cli/appIcon";
import { errorFinding } from "./findings";

interface AppIconFindingsOptions {
  readonly app: CheckedApp;
  readonly project: CliProject;
}

const ICON_HINT =
  "Point icon at a square PNG, JPEG, GIF, WebP or AVIF file in your project, 1 MB or smaller. reintersect deploy uploads it.";

export const appIconFindings = Effect.fn("cli.check.appIcon")(function* ({
  app,
  project,
}: AppIconFindingsOptions) {
  return yield* Option.match(Option.fromNullable(app.spec.options.iconFile), {
    onNone: () => Effect.succeed([]),
    onSome: (iconFile) =>
      readAppIcon(project, iconFile).pipe(
        Effect.as([]),
        Effect.catchTag("CliAppIconError", ({ file, reason }) =>
          Effect.succeed([
            errorFinding({
              code: `app-icon-${reason}`,
              message: APP_ICON_PROBLEMS[reason](file),
              hint: ICON_HINT,
              file: app.entry,
            }),
          ]),
        ),
      ),
  });
});
