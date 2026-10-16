import type {
  ReintersectAppManifestInvalidError,
  ReintersectAppPatternInvalidError,
  ReintersectAppValidatedManifest,
} from "@reintersect/api/apps";
import type { AnyApp, Manifest } from "./appTypes";
import type { Scope } from "./catalogTypes";
import type { ActionSpec, AppSpec, BlockSpec, ReferenceSpec } from "./specTypes";
import {
  publicSuffixList,
  ReintersectAppManifestSchema,
  validateReintersectAppManifest,
} from "@reintersect/api/apps";
import { Array, Either, Order, pipe, Record, Schema } from "effect";
import { commandManifest } from "./commandManifest";
import { acceptsUndefinedSync } from "./handlers";
import { isSecretSpec } from "./needs";
import { mcpUrlOf, REINTERSECT_APP_RUNTIME_ROOT } from "./paths";
import { jsonSchemaOf } from "./schemaRuntime";

const EVENT_SCOPES: Readonly<Record<string, Scope>> = {
  "decision.published": "decisions:read",
  "decision.updated": "decisions:read",
  "call.recapReady": "calls:read",
  "post.created": "conversations:read",
  "reply.created": "conversations:read",
  "app.mentioned": "conversations:read",
  "message.filed": "conversations:read",
  "conversation.updated": "conversations:read",
  "conversation.agreed": "conversations:read",
  "reference.created": "conversations:read",
  "reference.removed": "conversations:read",
};

const unique = <A extends string>(values: ReadonlyArray<A>) =>
  pipe(values, Array.dedupe, Array.sort(Order.string));

const blockActions = (block: BlockSpec) => Record.values(block.actions);

const appScopes = (app: AppSpec): ReadonlyArray<Scope> =>
  unique([
    ...Array.flatMap(app.blocks, (block) => [
      ...block.scopes,
      ...Array.flatMap(blockActions(block), ({ scopes }) => scopes),
    ]),
    ...Array.flatMap(app.references, ({ scopes }) => scopes),
    ...Array.flatMap(app.events, ({ name, scopes }) => [
      ...scopes,
      ...(EVENT_SCOPES[name] === undefined ? [] : [EVENT_SCOPES[name]]),
    ]),
    ...Array.flatMap(app.messageActions, ({ scopes }) => [
      ...scopes,
      "conversations:read" as const,
    ]),
    ...Array.flatMap(app.commands ?? [], ({ scopes }) => scopes),
  ]);

const actionManifest = (block: BlockSpec, action: ActionSpec) => ({
  name: action.name,
  ...(action.description === undefined ? {} : { description: action.description }),
  ...(action.args === undefined
    ? {}
    : { args: jsonSchemaOf(action.args, `Action "${action.name}" args`) }),
  ...(action.input === undefined
    ? {}
    : { input: jsonSchemaOf(action.input, `Action "${action.name}" input`) }),
  hints: {
    readOnly: action.readOnly,
    destructive: action.destructive,
    idempotent: action.idempotent,
  },
  scopes: unique([...block.scopes, ...action.scopes]),
  agent: action.agent,
});

const blockManifest = (block: BlockSpec) => ({
  type: block.type,
  title: block.title,
  ...(block.description === undefined ? {} : { description: block.description }),
  ...(block.icon === undefined ? {} : { icon: block.icon }),
  insertable: block.insertable,
  reopenable: block.reopenable,
  ...(block.staleAfter === undefined ? {} : { staleAfter: block.staleAfter }),
  props: jsonSchemaOf(block.props, `Block "${block.type}" props`),
  state: jsonSchemaOf(block.state, `Block "${block.type}" state`),
  inputs: Record.map(block.inputs, (input) => ({
    kind: "choice" as const,
    values: input.options,
    ...(input.multiple ? { multiple: true } : {}),
    ...(input.anonymous ? { anonymous: true } : {}),
  })),
  sections: block.sections,
  actions: Array.map(blockActions(block), (action) => actionManifest(block, action)),
});

const referenceManifest = (reference: ReferenceSpec) => ({
  kind: reference.kind,
  title: reference.title,
  patterns: Array.map(Record.toEntries(reference.patterns), ([id, pattern]) => ({ id, pattern })),
  searchable: reference.search !== undefined,
  hasBlock: reference.block !== undefined,
});

export interface ManifestOptions {
  readonly runtimeRoot?: string;
}

const assertRouteScopes = (app: AppSpec, scopes: ReadonlyArray<Scope>) =>
  Array.forEach(app.routes ?? [], (route) => {
    const undeclared = Array.difference(route.scopes, scopes);

    if (Array.isNonEmptyReadonlyArray(undeclared)) {
      throw new TypeError(
        `Route ${route.method} ${route.path} uses ${Array.join(undeclared, ", ")}, which no other piece declares. Routes never widen the app's scopes.`,
      );
    }
  });

const buildManifest = (app: AppSpec, manifestOptions: ManifestOptions) => {
  const { options } = app;
  const scopes = appScopes(app);

  assertRouteScopes(app, scopes);

  return {
    schemaVersion: 1 as const,
    name: options.name,
    slug: options.slug,
    ...(options.description === undefined ? {} : { description: options.description }),
    ...(options.icon === undefined ? {} : { icon: options.icon }),
    hosting: options.hosting,
    ...(options.endpoint === undefined ? {} : { endpoint: { url: options.endpoint } }),
    scopes,
    egressHosts: options.egress,
    domains: options.domains,
    env: Array.map(Record.toEntries(options.env), ([key, spec]) => ({
      key,
      secret: isSecretSpec(spec),
      required: isSecretSpec(spec) || !acceptsUndefinedSync(spec),
    })),
    ...(options.installConfig === undefined
      ? {}
      : { installConfig: jsonSchemaOf(options.installConfig, "installConfig") }),
    blocks: Array.map(app.blocks, blockManifest),
    references: Array.map(app.references, referenceManifest),
    messageActions: Array.map(app.messageActions, ({ context, icon, id, label }) => ({
      id,
      label,
      ...(icon === undefined ? {} : { icon }),
      ...(context === "message" ? {} : { context }),
    })),
    ...(app.commands === undefined || Array.isEmptyReadonlyArray(app.commands)
      ? {}
      : { commands: Array.map(app.commands, commandManifest) }),
    events: unique(Array.map(app.events, ({ name }) => name)),
    ...(app.mcp === undefined
      ? {}
      : {
          mcp: {
            url: mcpUrlOf(options, manifestOptions.runtimeRoot ?? REINTERSECT_APP_RUNTIME_ROOT),
            auth: app.mcp.auth,
          },
        }),
  };
};

export function manifestOf<A extends AnyApp>(app: A, options?: ManifestOptions): Manifest<A>;
export function manifestOf(app: AnyApp, options: ManifestOptions = {}): unknown {
  const manifest = Either.getOrThrowWith(
    Schema.validateEither(ReintersectAppManifestSchema)(buildManifest(app["~spec"], options), {
      errors: "all",
    }),
    (error) => new TypeError(`The app manifest is invalid:\n${error.message}`),
  );

  const validated: Either.Either<
    ReintersectAppValidatedManifest,
    ReintersectAppManifestInvalidError | ReintersectAppPatternInvalidError
  > = validateReintersectAppManifest(manifest, { publicSuffixes: publicSuffixList });

  if (Either.isLeft(validated)) {
    throw new TypeError(`The app manifest is invalid: ${validated.left.message}`);
  }
  return manifest;
}
