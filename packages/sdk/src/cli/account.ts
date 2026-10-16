import { Effect, Match, Option } from "effect";
import { CliOutput } from "#cli/ui/output";
import { connectionOf, resolveCliAuth } from "./auth";
import { makeCliClient, toRequestFailure, withRequestFailures } from "./client";
import { CliCredentials } from "./credentials";
import { CliEnvironment } from "./environment";

export const logout = Effect.gen(function* () {
  const credentials = yield* CliCredentials;
  const environment = yield* CliEnvironment;
  const output = yield* CliOutput;

  const removed = yield* credentials.remove;

  yield* Effect.if(removed, {
    onTrue: () =>
      output.message(
        "Signed out on this computer. The key stays valid until you revoke it in Settings → Developer → API keys.",
        "success",
      ),
    onFalse: () => output.message("You weren't signed in on this computer."),
  });
  yield* Effect.when(
    output.message("REINTERSECT_API_KEY is still set, so commands keep using that key.", "warning"),
    () => Option.isSome(environment.apiKey),
  );
});

export const whoami = Effect.gen(function* () {
  const output = yield* CliOutput;

  const auth = yield* resolveCliAuth;
  const connection = connectionOf(auth);
  const client = yield* makeCliClient(connection);
  const session = yield* client.cli
    .session()
    .pipe(withRequestFailures(connection), toRequestFailure);

  yield* output.report({
    title: Match.value(session).pipe(
      Match.discriminatorsExhaustive("kind")({
        member: ({ member, workspace }) =>
          `Signed in to ${workspace.name} as ${member.name} (${member.email}).`,
        deploy: ({ appId, repository, ref, previewOnly }) =>
          `Using a deploy token for app ${appId} from ${repository} (${ref})${previewOnly ? ", previews only" : ""}.`,
      }),
    ),
    fields: [
      {
        label: "API",
        value: `${auth.baseUrl}${auth.source === "environment" ? " (key from REINTERSECT_API_KEY)" : ""}`,
      },
    ],
    notes: [],
    json: { ...session, baseUrl: auth.baseUrl, source: auth.source },
  });
});
