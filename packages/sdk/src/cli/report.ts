import { Match, Predicate } from "effect";
import { buildFailedText } from "#cli/ui/plainText";
import { APP_ICON_PROBLEMS } from "./appIcon";
import {
  CliAppExportError,
  CliAppIconError,
  CliAppIdMissingError,
  CliAppLoadError,
  CliBuildFailedError,
  CliCheckFailedError,
  CliCredentialsError,
  CliEntryNotFoundError,
  CliInputError,
  CliLocalAppError,
  CliLoginDeniedError,
  CliLoginExpiredError,
  CliMissingDependencyError,
  CliNetworkError,
  CliRelayStoppedError,
  CliRequestFailedError,
  CliRuntimeUnsupportedError,
  CliSessionRejectedError,
  CliSignedOutError,
  CliUnexpectedResponseError,
} from "./errors";

const RELAY_STOPPED = {
  superseded: "Another reintersect dev session took over this dev app, so this one stopped.",
  protocol:
    "The dev connection hit a protocol error. Update @reintersect/sdk and run reintersect dev again.",
  frameTooLarge:
    "Your local app sent a response too large for the dev connection. Send a smaller response, then run reintersect dev again.",
  unreachable:
    "Couldn't stay connected to Reintersect. Check your connection and run reintersect dev again.",
} as const satisfies Record<CliRelayStoppedError["reason"], string>;

const CLI_FAILURES = [
  CliSignedOutError,
  CliSessionRejectedError,
  CliCredentialsError,
  CliMissingDependencyError,
  CliRuntimeUnsupportedError,
  CliEntryNotFoundError,
  CliBuildFailedError,
  CliAppExportError,
  CliAppLoadError,
  CliAppIconError,
  CliAppIdMissingError,
  CliRequestFailedError,
  CliNetworkError,
  CliUnexpectedResponseError,
  CliLoginExpiredError,
  CliLoginDeniedError,
  CliInputError,
  CliRelayStoppedError,
  CliLocalAppError,
  CliCheckFailedError,
] as const;

type CliFailure = InstanceType<(typeof CLI_FAILURES)[number]>;

const FATAL_FAILURES = [
  CliSignedOutError,
  CliSessionRejectedError,
  CliMissingDependencyError,
  CliRuntimeUnsupportedError,
];

const isCliFailure = (error: unknown): error is CliFailure =>
  CLI_FAILURES.some((failure) => error instanceof failure);

const signedOut = ({ baseUrl, signedInTo }: CliSignedOutError) =>
  signedInTo === undefined
    ? "You're not signed in. Run reintersect login, or set REINTERSECT_API_KEY."
    : `You're signed in to ${signedInTo}, not ${baseUrl}. Run reintersect login to sign in there.`;

const entryNotFound = ({ candidates }: CliEntryNotFoundError) =>
  candidates.length === 1
    ? `Couldn't find ${candidates.join("")}. Check the path you passed with --entry or set in package.json.`
    : `Couldn't find your app in this folder. Looked for ${candidates.join(", ")}. Run the command from your app's folder, or pass --entry <file>.`;

const fallback = (error: unknown) =>
  Predicate.hasProperty(error, "message") &&
  Predicate.isString(error.message) &&
  error.message !== ""
    ? error.message
    : "Something went wrong. Run the command again, and report it if it keeps failing.";

const describeKnownFailure = Match.type<CliFailure>().pipe(
  Match.tagsExhaustive({
    CliSignedOutError: signedOut,
    CliSessionRejectedError: ({ detail }) =>
      `Reintersect rejected your sign-in: ${detail} Run reintersect login again.`,
    CliCredentialsError: ({ operation, path }) =>
      `Couldn't ${operation} your sign-in at ${path}. Check that file's permissions.`,
    CliMissingDependencyError: ({ packageName }) =>
      `This command needs ${packageName}. Add it to your project: npm install --save-dev ${packageName}`,
    CliRuntimeUnsupportedError: ({ feature }) =>
      `This command needs ${feature} support. Use Node.js 22 or newer.`,
    CliEntryNotFoundError: entryNotFound,
    CliBuildFailedError: ({ messages }) => buildFailedText(messages),
    CliAppExportError: ({ file }) =>
      `${file} doesn't export a Reintersect app. Add export const app = createReintersectApp({ ... }) to it.`,
    CliAppLoadError: ({ file, detail }) => `Couldn't load ${file}: ${detail}`,
    CliAppIconError: ({ file, reason }) => APP_ICON_PROBLEMS[reason](file),
    CliAppIdMissingError: () =>
      "This command needs your app's id. Pass --app <id> or set REINTERSECT_APP_ID. You'll find the id in Settings → Developer → Apps.",
    CliRequestFailedError: ({ detail }) => detail,
    CliNetworkError: ({ url }) => `Couldn't reach ${url}. Check your connection and try again.`,
    CliUnexpectedResponseError: ({ status }) =>
      `Reintersect sent a response this CLI doesn't understand${status === undefined ? "" : ` (${status})`}. Update @reintersect/sdk and try again.`,
    CliLoginExpiredError: () =>
      "The sign-in code expired before it was approved. Run reintersect login again.",
    CliLoginDeniedError: () =>
      "The sign-in was denied in the browser. Run reintersect login to try again.",
    CliInputError: ({ detail }) => detail,
    CliRelayStoppedError: ({ reason }) => RELAY_STOPPED[reason],
    CliLocalAppError: ({ detail }) => `Your local app failed: ${detail}`,
    CliCheckFailedError: ({ errors }) =>
      errors === 1
        ? "reintersect check found 1 error. Fix it, then run it again."
        : `reintersect check found ${errors} errors. Fix them, then run it again.`,
  }),
);

export const describeCliFailure = (error: unknown) =>
  Match.value(error).pipe(
    Match.when(isCliFailure, describeKnownFailure),
    Match.when(Predicate.isTagged("QuitException"), () => "Cancelled."),
    Match.orElse(fallback),
  );

export const isFatalCliFailure = (error: unknown) =>
  FATAL_FAILURES.some((failure) => error instanceof failure);
