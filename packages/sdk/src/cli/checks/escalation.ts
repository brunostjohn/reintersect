import type { ReintersectAppManifest } from "@reintersect/api/apps";
import type { CliConnection } from "#cli/client";
import type { CheckInput } from "./types";
import { Array, Context, Effect, Option, pipe, Schema } from "effect";
import { connectionOf, resolveCliAuth } from "#cli/auth";
import { infoFinding, warningFinding } from "./findings";

export class CliPublishedManifestUnavailableError extends Schema.TaggedError<CliPublishedManifestUnavailableError>()(
  "CliPublishedManifestUnavailableError",
  { reason: Schema.Literal("appNotFound", "signedOut", "unreachable") },
) {}

export interface PublishedManifestRequest {
  readonly connection: CliConnection;
  readonly appId: string;
}

export interface PublishedManifestsShape {
  readonly latest: (
    request: PublishedManifestRequest,
  ) => Effect.Effect<Option.Option<ReintersectAppManifest>, CliPublishedManifestUnavailableError>;
}

export class PublishedManifests extends Context.Reference<PublishedManifests>()(
  "@reintersect/sdk/cli/PublishedManifests",
  {
    defaultValue: (): PublishedManifestsShape => ({
      latest: () =>
        Effect.fail(new CliPublishedManifestUnavailableError({ reason: "unreachable" })),
    }),
  },
) {}

type Manifest = ReintersectAppManifest;

type ManifestAction = Manifest["blocks"][number]["actions"][number];

const CONTEXT_RANK = { message: 0, thread: 1, conversation: 2 } as const;

const added = (next: ReadonlyArray<string>, published: ReadonlyArray<string>) =>
  Array.filter(next, (value) => !published.includes(value));

const publishedActions = (published: Manifest, type: string) =>
  pipe(
    Array.findFirst(published.blocks, (block) => block.type === type),
    Option.map(({ actions }) => actions),
    Option.getOrElse((): ReadonlyArray<ManifestAction> => []),
  );

interface ActionChange {
  readonly type: string;
  readonly action: ManifestAction;
  readonly before: Option.Option<ManifestAction>;
}

const actionWidening = ({ action, before, type }: ActionChange) => {
  const label = `action "${action.name}" of block "${type}"`;
  const { destructive, readOnly } = action.hints;
  const changesData = !readOnly;
  const effect = destructive ? "is destructive" : "can change data";

  return Option.match(before, {
    onNone: () => (changesData || destructive ? [`adds the ${label}, which ${effect}`] : []),
    onSome: ({ hints }) => [
      ...(hints.readOnly && changesData ? [`lets the ${label} change data`] : []),
      ...(!hints.destructive && destructive ? [`makes the ${label} destructive`] : []),
    ],
  });
};

const contextWidenings = (published: Manifest, next: Manifest) =>
  Array.filterMap(next.messageActions, ({ id, context = "message" }) =>
    pipe(
      Array.findFirst(published.messageActions, (action) => action.id === id),
      Option.filter((before) => CONTEXT_RANK[context] > CONTEXT_RANK[before.context ?? "message"]),
      Option.map(() => `widens the context of the message action "${id}" to the ${context}`),
    ),
  );

const accessWidenings = (published: Manifest, next: Manifest) => [
  ...Array.map(added(next.scopes, published.scopes), (scope) => `adds the scope ${scope}`),
  ...Array.map(
    added(next.egressHosts, published.egressHosts),
    (host) => `adds the outbound host ${host}`,
  ),
  ...Array.map(added(next.domains, published.domains), (domain) => `claims the domain ${domain}`),
  ...Array.map(added(next.events, published.events), (event) => `subscribes to ${event}`),
  ...Option.toArray(
    Option.filter(Option.fromNullable(next.mcp), ({ url }) => url !== published.mcp?.url).pipe(
      Option.map(({ url }) => `connects the MCP server at ${url}`),
    ),
  ),
  ...Array.flatMap(next.blocks, (block) => {
    const before = publishedActions(published, block.type);

    return Array.flatMap(block.actions, (action) =>
      actionWidening({
        type: block.type,
        action,
        before: Array.findFirst(before, ({ name }) => name === action.name),
      }),
    );
  }),
  ...Array.map(
    added(
      Array.map(next.messageActions, ({ id }) => id),
      Array.map(published.messageActions, ({ id }) => id),
    ),
    (id) => `adds the message action "${id}"`,
  ),
  ...contextWidenings(published, next),
];

const skipped = (message: string) => [infoFinding({ code: "access-not-compared", message })];

const SIGN_IN_TO_COMPARE =
  "Sign in with reintersect login to compare this version's access with the published one.";

const unavailableMessage = (appId: string) =>
  ({
    appNotFound: `Couldn't find the app ${appId} on Reintersect, so access changes weren't compared. Check --app or REINTERSECT_APP_ID.`,
    signedOut: SIGN_IN_TO_COMPARE,
    unreachable: "Couldn't reach Reintersect, so access changes weren't compared.",
  }) as const;

const compare = (next: Manifest, published: Option.Option<Manifest>) =>
  Option.match(published, {
    onNone: () => skipped("No version is published yet, so there's no access to compare with."),
    onSome: (current) =>
      Array.map(accessWidenings(current, next), (widening) =>
        warningFinding({
          code: "access-widened",
          message: `This version ${widening}. Installs stay on the published version until a workspace admin approves the new access.`,
          hint: "If you didn't mean to ask for more access, remove it before you deploy.",
        }),
      ),
  });

export const escalationFindings = Effect.fn("cli.check.escalation")(function* (input: CheckInput) {
  const manifests = yield* PublishedManifests;

  if (Option.isNone(input.app.manifest)) return [];
  if (Option.isNone(input.appId)) {
    return skipped(
      "Pass --app <id> or set REINTERSECT_APP_ID to compare this version's access with the published one.",
    );
  }

  const next = input.app.manifest.value;
  const appId = input.appId.value;
  const auth = yield* resolveCliAuth.pipe(Effect.option);

  return yield* Option.match(auth, {
    onNone: () => Effect.succeed(skipped(SIGN_IN_TO_COMPARE)),
    onSome: (signedIn) =>
      manifests.latest({ connection: connectionOf(signedIn), appId }).pipe(
        Effect.map((published) => compare(next, published)),
        Effect.catchTag("CliPublishedManifestUnavailableError", ({ reason }) =>
          Effect.succeed(skipped(unavailableMessage(appId)[reason])),
        ),
      ),
  });
});
