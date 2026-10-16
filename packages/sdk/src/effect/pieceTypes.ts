import type { Effect } from "effect";
import type { BlocksOf } from "#app/blockBase";
import type { EventName, EventScope, Scope } from "#app/catalogTypes";
import type { CommandContext, CommandDef } from "#app/commandTypes";
import type {
  DeferOptions,
  InvocationAnswer,
  InvocationDeferred,
  MessageActionContextLevel,
  ProgressOptions,
} from "#app/invocationTypes";
import type {
  EventContext,
  EventDef,
  MessageActionContext,
  MessageActionDef,
} from "#app/pieceTypes";
import type { IconName } from "#components/vocabulary";
import type { EffectScopedClient } from "./clientTypes";
import type { CheckEffectEnv, EffectPieceMarks, EffectWaitUntil } from "./types";

type Effectful<C, Client> = Omit<C, "reintersect" | "waitUntil"> & {
  readonly reintersect: Client;
  readonly waitUntil: EffectWaitUntil;
};

export type EffectEventContext<N extends EventName, Sc extends Scope, BR, Env, Config> = Effectful<
  EventContext<N, Sc, BR, Env, Config>,
  EffectScopedClient<Sc | EventScope<N>, BlocksOf<BR>>
>;

/**
 * Answers with the Effect's result after the delivery returns. The thinking row is private to the
 * member who ran the command or action unless `options.visibility` is `"public"`.
 */
export type EffectDefer = <A extends InvocationAnswer = never, E = never, R = never>(
  task?: Effect.Effect<A, E, R>,
  options?: DeferOptions,
) => Effect.Effect<InvocationDeferred<A>, never, R>;

type EffectfulInvocation<C, Client> = Omit<Effectful<C, Client>, "defer"> & {
  readonly defer: EffectDefer;
};

export type EffectMessageActionContext<
  L extends MessageActionContextLevel,
  Sc extends Scope,
  BR,
  Env,
  Config,
> = EffectfulInvocation<
  MessageActionContext<L, Sc, BR, Env, Config>,
  EffectScopedClient<Sc | "conversations:read", BlocksOf<BR>>
>;

export type EffectCommandContext<O, Sc extends Scope, BR, Env, Config> = EffectfulInvocation<
  CommandContext<O, Sc, BR, Env, Config>,
  EffectScopedClient<Sc, BlocksOf<BR>>
>;

export interface EffectEventDef<
  N extends EventName,
  Sc extends Scope,
  Req extends string,
  EnvNeed,
  ConfigNeeded,
  E,
  R,
> extends EventDef<N, Sc, Req, EnvNeed, ConfigNeeded>,
    EffectPieceMarks<E, R> {}

export interface EffectMessageActionDef<
  Id extends string,
  Sc extends Scope,
  Provides extends string,
  Req extends string,
  EnvNeed,
  ConfigNeeded,
  E,
  R,
> extends MessageActionDef<Id, Sc, Provides, Req, EnvNeed, ConfigNeeded>,
    EffectPieceMarks<E, R> {}

export interface EffectCommandDef<
  Name extends string,
  Sc extends Scope,
  Req extends string,
  EnvNeed,
  ConfigNeeded,
  E,
  R,
> extends CommandDef<Name, Sc, Req, EnvNeed, ConfigNeeded>,
    EffectPieceMarks<E, R> {}

interface PieceOptions<Sc, E, ConfigSchema> {
  readonly scopes?: ReadonlyArray<Sc>;
  readonly env?: E & CheckEffectEnv<E>;
  readonly config?: ConfigSchema;
}

export interface DefineEffectEventOptions<Sc, BR, E, ConfigSchema>
  extends PieceOptions<Sc, E, ConfigSchema> {
  readonly blocks?: BR;
}

export interface DefineEffectMessageActionOptions<L, Sc, BR, E, ConfigSchema>
  extends PieceOptions<Sc, E, ConfigSchema> {
  readonly label: string;
  readonly icon?: IconName;
  readonly context?: L;
  readonly blocks?: BR;
  readonly progress?: ProgressOptions;
}

export interface DefineEffectCommandOptions<O, Sc, BR, E, ConfigSchema>
  extends PieceOptions<Sc, E, ConfigSchema> {
  readonly description: string;
  readonly options?: O;
  readonly blocks?: BR;
  readonly progress?: ProgressOptions;
}
