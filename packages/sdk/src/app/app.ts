import type { ReintersectRenderFamily } from "@reintersect/jsx/internal";
import type { AddMcpOptions } from "./appChecks";
import type { App, AppIconFile } from "./appTypes";
import type { AnyBlockDef } from "./blockBase";
import type { CommandDef } from "./commandTypes";
import type { CheckEnv, EnvOf, EnvRecord, NoEnv } from "./needsTypes";
import type { EventDef, MessageActionDef } from "./pieceTypes";
import type { AnyReferenceDef } from "./referenceTypes";
import type { AnyRouteDef } from "./routeTypes";
import type { CheckSchema, OutputOf } from "./schemaTypes";
import type { AppSpec } from "./specTypes";
import { Array, Effect, Record } from "effect";
import { makeKeyring } from "#mcp/jwks";
import { admit, assertAbsent, requireKind } from "./admission";
import { makeFetch } from "./fetch";
import { isMcpAuth, MCP_AUTH_MODES, mcpHandlerOf } from "./mcpServe";
import { assertName, slugOf } from "./names";
import { envSpecOf } from "./needs";
import { routeKey } from "./route";
import { optionalSchema } from "./schemaRuntime";

interface AppBaseOptions<Name, E, ConfigSchema> {
  readonly name: Name;
  readonly slug?: string;
  readonly description?: string;
  readonly icon?: AppIconFile;
  readonly egress?: ReadonlyArray<string>;
  readonly domains?: ReadonlyArray<string>;
  readonly env?: E & CheckEnv<E>;
  readonly installConfig?: CheckSchema<ConfigSchema>;
}

export type AppHostingOptions =
  | { readonly hosting?: "reintersect"; readonly endpoint?: never }
  | { readonly hosting: "self"; readonly endpoint: string };

export type CreateAppOptions<Name, E, ConfigSchema> = AppBaseOptions<Name, E, ConfigSchema> &
  AppHostingOptions;

interface RuntimeAppOptions {
  readonly name: string;
  readonly slug?: string;
  readonly description?: string;
  readonly icon?: string;
  readonly egress?: ReadonlyArray<string>;
  readonly domains?: ReadonlyArray<string>;
  readonly env?: unknown;
  readonly installConfig?: unknown;
  readonly hosting?: "self" | "reintersect";
  readonly endpoint?: string;
  readonly family?: ReintersectRenderFamily;
}

type AnyEventDef = EventDef<never, never, string, unknown, unknown>;

type AnyMessageActionDef = MessageActionDef<string, never, string, string, unknown, unknown>;

type AnyCommandDef = CommandDef<string, never, string, unknown, unknown>;

export const makeApp = (spec: AppSpec): object =>
  Object.freeze({
    name: spec.options.name,
    "~family": spec.options.family,
    "~spec": spec,
    fetch: makeFetch(spec),
    addBlock: (block: AnyBlockDef) => {
      requireKind(spec, block, "block");

      const added = block["~spec"];
      const label = `Block "${added.type}"`;

      assertAbsent(
        label,
        Array.some(spec.blocks, ({ type }) => type === added.type),
      );
      if (added.view === undefined)
        throw new TypeError(`${label} has no view: call .render() first.`);
      admit(spec, label, added);
      Array.forEach(Record.values(added.actions), (action) => admit(spec, label, action));
      return makeApp({ ...spec, blocks: [...spec.blocks, added] });
    },
    addReference: (reference: AnyReferenceDef) => {
      requireKind(spec, reference, "reference");

      const added = reference["~spec"];
      const label = `Reference "${added.kind}"`;

      assertAbsent(
        label,
        Array.some(spec.references, ({ kind }) => kind === added.kind),
      );
      admit(spec, label, added);
      return makeApp({ ...spec, references: [...spec.references, added] });
    },
    addEvent: (event: AnyEventDef) => {
      requireKind(spec, event, "event");
      admit(spec, `Event "${event["~spec"].name}"`, event["~spec"]);
      return makeApp({ ...spec, events: [...spec.events, event["~spec"]] });
    },
    addMessageAction: (messageAction: AnyMessageActionDef) => {
      requireKind(spec, messageAction, "messageAction");

      const added = messageAction["~spec"];
      const label = `Message action "${added.id}"`;

      assertAbsent(
        label,
        Array.some(spec.messageActions, ({ id }) => id === added.id),
      );
      admit(spec, label, added);
      return makeApp({ ...spec, messageActions: [...spec.messageActions, added] });
    },
    addCommand: (command: AnyCommandDef) => {
      requireKind(spec, command, "command");

      const added = command["~spec"];
      const label = `Command "${added.name}"`;
      const commands = spec.commands ?? [];

      assertAbsent(
        label,
        Array.some(commands, ({ name }) => name === added.name),
      );
      admit(spec, label, added);
      return makeApp({ ...spec, commands: [...commands, added] });
    },
    addRoute: (route: AnyRouteDef) => {
      requireKind(spec, route, "route");

      const added = route["~spec"];
      const label = `Route ${added.method} ${added.path}`;
      const routes = spec.routes ?? [];

      assertAbsent(
        label,
        Array.some(routes, (existing) => routeKey(existing) === routeKey(added)),
      );
      admit(spec, label, added);
      return makeApp({ ...spec, routes: [...routes, added] });
    },
    addMcp: (handler: unknown, options: Partial<AddMcpOptions> = {}) => {
      const { appId, auth } = options;

      assertAbsent("An MCP server", spec.mcp !== undefined);
      if (!isMcpAuth(auth)) {
        throw new TypeError(
          `addMcp needs { auth: ${Array.join(MCP_AUTH_MODES, " | ")} }: say who verifies callers.`,
        );
      }
      return makeApp({
        ...spec,
        mcp: {
          auth,
          appId,
          keyring: Effect.runSync(makeKeyring()),
          serve: mcpHandlerOf(handler),
        },
      });
    },
  });

export function createReintersectApp<
  const Name extends string,
  const E extends EnvRecord = NoEnv,
  ConfigSchema = undefined,
>(
  options: CreateAppOptions<Name, E, ConfigSchema>,
): App<Name, never, never, never, never, never, never, EnvOf<E>, OutputOf<ConfigSchema>>;
export function createReintersectApp(options: RuntimeAppOptions): object {
  const label = `App "${options.name}"`;

  return makeApp({
    options: {
      family: options.family ?? "async",
      name: options.name,
      slug: assertName("app slug", options.slug ?? slugOf(options.name)),
      description: options.description,
      iconFile: options.icon,
      hosting: options.hosting ?? "reintersect",
      endpoint: options.endpoint,
      egress: options.egress ?? [],
      domains: options.domains ?? [],
      env: envSpecOf(options.env, label),
      installConfig: optionalSchema(options.installConfig, `${label} installConfig`),
    },
    blocks: [],
    references: [],
    events: [],
    messageActions: [],
  });
}
