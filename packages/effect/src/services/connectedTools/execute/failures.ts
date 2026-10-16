import type { ComposioRequestError } from "./errors";
import type { ComposioItemOutcome, ComposioRawResponse } from "./types";
import { Array, Match, Option, Schema } from "effect";

const UPSTREAM_MESSAGE_MAX_CHARS = 500;

const UpstreamFailure = Schema.Struct({
  status_code: Schema.optional(Schema.Number),
  message: Schema.optional(Schema.String),
});

export const TOOL_VERSION_CHANGED_MESSAGE =
  "This tool changed version, so it did not run. Nothing happened, and it's safe to run it again now.";

export const ACCOUNTS_UNAVAILABLE_MESSAGE =
  "Couldn't load the member's connections, so this tool did not run. Retrying may help.";

export const TOOL_VERSION_UNAVAILABLE_MESSAGE =
  "Composio couldn't run this tool's current version, so it did not run. Retrying later may help.";

const asSentence = (text: string) => {
  const trimmed = text.trim();

  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
};

export interface UpstreamFailureDetails {
  readonly status: Option.Option<number>;
  readonly message: string;
}

export const upstreamFailureOf = (response: ComposioRawResponse) => {
  const decoded = Schema.decodeUnknownOption(UpstreamFailure)(response.data);
  const message =
    response.error ??
    Option.getOrUndefined(Option.flatMapNullable(decoded, (failure) => failure.message)) ??
    "The app returned an error without a reason.";

  return {
    status: Option.flatMapNullable(decoded, ({ status_code }) => status_code),
    message: asSentence(message.slice(0, UPSTREAM_MESSAGE_MAX_CHARS)),
  };
};

export const isBusyStatus = (status: number) => status === 429 || status >= 500;

export const isAuthStatus = (status: number) => status === 401 || status === 403;

export const upstreamFailureMessage = (app: string, { status, message }: UpstreamFailureDetails) =>
  Option.match(status, {
    onNone: () =>
      `${app} returned an error: ${message} Retrying with the same arguments is unlikely to help.`,
    onSome: (code) =>
      Match.value(code).pipe(
        Match.when(isAuthStatus, () =>
          [
            `${app} rejected the member's connection (HTTP ${code}): ${message}`,
            `Retrying won't help. Ask the member to reconnect ${app} with createConnection.`,
          ].join(" "),
        ),
        Match.when(
          429,
          () =>
            `${app} is limiting requests right now (HTTP 429): ${message} Retrying after a short wait may help.`,
        ),
        Match.when(
          (value) => value >= 500,
          () => `${app} had a server error (HTTP ${code}): ${message} Retrying may help.`,
        ),
        Match.when(
          404,
          () =>
            `${app} couldn't find what this call asked for (HTTP 404): ${message} Retrying won't help; check the arguments.`,
        ),
        Match.orElse(
          () =>
            `${app} rejected the request (HTTP ${code}): ${message} Retrying won't help until the arguments change.`,
        ),
      ),
  });

export interface RequestFailureMessageOptions {
  readonly error: ComposioRequestError;
  readonly readOnly: boolean;
  readonly app: string;
}

export const requestFailureMessage = ({ error, readOnly, app }: RequestFailureMessageOptions) => {
  const { reason, status } = error;
  const message = asSentence(error.message);

  return Match.value(reason).pipe(
    Match.when(
      "rate-limited",
      () =>
        `Composio is limiting requests right now: ${message} Retrying after a short wait may help.`,
    ),
    Match.when("unavailable", () =>
      readOnly
        ? `Composio couldn't be reached: ${message} Retrying may help.`
        : `Composio couldn't be reached: ${message} This may still have gone through, so check ${app} before trying again.`,
    ),
    Match.when(
      "unauthorized",
      () => `Composio refused the request: ${message} Retrying won't help.`,
    ),
    Match.when(
      "rejected",
      () =>
        `Composio rejected the request (HTTP ${status ?? "4xx"}): ${message} Retrying won't help until the arguments change.`,
    ),
    Match.exhaustive,
  );
};

export const toolGoneMessage = (didYouMean: ReadonlyArray<string>) =>
  Array.isNonEmptyReadonlyArray(didYouMean)
    ? `This tool no longer exists. Retrying won't help. Did you mean ${Array.join(didYouMean, ", ")}?`
    : "This tool no longer exists. Retrying won't help. Search again with SearchConnectorTools.";

export const accountGoneMessage = (app: string) =>
  `The ${app} connection this tool used no longer exists, so it did not run. Retrying won't help. Ask the member to reconnect ${app} with createConnection.`;

export const succeededOutcome = (data: unknown): ComposioItemOutcome => ({
  status: "succeeded",
  response: { successful: true, data, error: null },
});

export const failedOutcome = (data: unknown, message: string): ComposioItemOutcome => ({
  status: "failed",
  response: { successful: false, data, error: message },
});
