import type { IconName } from "#components/vocabulary";
import type { BlocksRecord, BlocksRequire } from "./blockBase";
import type { EventName, EventScope, Scope } from "./catalogTypes";
import type {
  InvocationHandlerResult,
  InvocationResult,
  InvocationVisibility,
  MessageActionContextLevel,
  ProgressOptions,
  ResultRequires,
} from "./invocationTypes";
import type { CheckEnv, ConfigNeed, ConfigOf, EnvOf, EnvRecord, NoEnv } from "./needsTypes";
import type { EventContext, EventDef, MessageActionContext, MessageActionDef } from "./pieceTypes";
import type { CheckSchema } from "./schemaTypes";
import type { EventSpec, MessageActionSpec } from "./specTypes";
import {
  ReintersectAppEventTypeSchema,
  ReintersectAppMessageActionContextSchema,
} from "@reintersect/api/apps";
import { Predicate, Schema } from "effect";
import { assertName } from "./names";
import { envSpecOf } from "./needs";
import { optionalSchema } from "./schemaRuntime";

export interface DefineEventOptions<Sc, BR, E, ConfigSchema> {
  readonly scopes?: ReadonlyArray<Sc>;
  readonly blocks?: BR;
  readonly env?: E & CheckEnv<E>;
  readonly config?: CheckSchema<ConfigSchema>;
}

export interface RuntimePieceOptions {
  readonly scopes?: ReadonlyArray<Scope>;
  readonly env?: unknown;
  readonly config?: unknown;
  readonly progress?: ProgressOptions;
}

export type RuntimeHandler = (context: never) => unknown;

type EventResult = void | Promise<void>;

export const progressVisibility = (progress: ProgressOptions = {}): InvocationVisibility =>
  progress.visibility === "public" ? "public" : "private";

export const needsOf = (label: string, options: RuntimePieceOptions) => ({
  scopes: options.scopes ?? [],
  env: envSpecOf(options.env, label),
  config: optionalSchema(options.config, `${label} config`),
});

const eventSpec = (
  name: string,
  options: RuntimePieceOptions,
  handle: RuntimeHandler,
): EventSpec => {
  if (!Schema.is(ReintersectAppEventTypeSchema)(name))
    throw new TypeError(`Unknown event "${name}".`);
  return { name, handle, ...needsOf(`Event "${name}"`, options) };
};

export function defineEvent<const N extends EventName>(
  name: N,
  handler: (context: EventContext<N, never, NoEnv, NoEnv, ConfigOf<undefined>>) => EventResult,
): EventDef<N, EventScope<N>, never, never, never>;
export function defineEvent<
  const N extends EventName,
  const Sc extends Scope = never,
  const BR extends BlocksRecord = NoEnv,
  const E extends EnvRecord = NoEnv,
  ConfigSchema = undefined,
>(
  name: N,
  options: DefineEventOptions<Sc, BR, E, ConfigSchema>,
  handler: (context: EventContext<N, Sc, BR, EnvOf<E>, ConfigOf<ConfigSchema>>) => EventResult,
): EventDef<N, Sc | EventScope<N>, BlocksRequire<BR>, EnvOf<E>, ConfigNeed<ConfigSchema>>;
export function defineEvent(
  name: string,
  optionsOrHandler: RuntimePieceOptions | RuntimeHandler,
  handler?: RuntimeHandler,
): object {
  const options = Predicate.isFunction(optionsOrHandler) ? {} : optionsOrHandler;
  const handle = Predicate.isFunction(optionsOrHandler) ? optionsOrHandler : handler;

  if (handle === undefined) throw new TypeError(`Event "${name}" needs a handler.`);
  return Object.freeze({ "~kind": "event", name, "~spec": eventSpec(name, options, handle) });
}

export interface DefineMessageActionOptions<L, Sc, BR, E, ConfigSchema> {
  readonly label: string;
  readonly icon?: IconName;
  readonly context?: L;
  readonly scopes?: ReadonlyArray<Sc>;
  readonly blocks?: BR;
  readonly env?: E & CheckEnv<E>;
  readonly config?: CheckSchema<ConfigSchema>;
  readonly progress?: ProgressOptions;
}

interface RuntimeMessageActionOptions extends RuntimePieceOptions {
  readonly label: string;
  readonly icon?: string;
  readonly context?: MessageActionContextLevel;
}

export function defineMessageAction<
  const Id extends string,
  R extends InvocationResult,
  const L extends MessageActionContextLevel = "message",
  const Sc extends Scope = never,
  const BR extends BlocksRecord = NoEnv,
  const E extends EnvRecord = NoEnv,
  ConfigSchema = undefined,
>(
  id: Id,
  options: DefineMessageActionOptions<L, Sc, BR, E, ConfigSchema>,
  handler: (
    context: MessageActionContext<L, Sc, BR, EnvOf<E>, ConfigOf<ConfigSchema>>,
  ) => InvocationHandlerResult<R>,
): MessageActionDef<
  Id,
  Sc | "conversations:read",
  never,
  ResultRequires<R> | BlocksRequire<BR>,
  EnvOf<E>,
  ConfigNeed<ConfigSchema>
>;
export function defineMessageAction(
  id: string,
  options: RuntimeMessageActionOptions,
  handler: RuntimeHandler,
): object {
  const label = `Message action "${id}"`;
  const context = options.context ?? "message";

  if (!Schema.is(ReintersectAppMessageActionContextSchema)(context)) {
    throw new TypeError(`${label} has an unknown context "${context}".`);
  }

  const spec: MessageActionSpec = {
    id: assertName("message action id", id),
    label: options.label,
    icon: options.icon,
    context,
    progress: progressVisibility(options.progress),
    handle: handler,
    ...needsOf(label, options),
  };

  return Object.freeze({
    "~kind": "messageAction",
    id,
    "~id": `messageAction:${id}`,
    "~spec": spec,
  });
}
