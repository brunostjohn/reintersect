import type { BlocksOf } from "./blockBase";
import type {
  DeliveryActor,
  EventName,
  EventPayload,
  EventScope,
  MessageActionMessage,
  Scope,
} from "./catalogTypes";
import type { ScopedClient } from "./clientTypes";
import type {
  Defer,
  InvocationRef,
  InvocationSurface,
  MessageActionContextData,
  MessageActionContextLevel,
} from "./invocationTypes";
import type { EventSpec, MessageActionSpec } from "./specTypes";

export interface EventDef<
  N extends EventName,
  Sc extends Scope,
  Req extends string,
  EnvNeed,
  ConfigNeeded,
> {
  readonly "~kind": "event";
  readonly name: N;
  readonly "~id": never;
  readonly "~provides": never;
  readonly "~requires": Req;
  readonly "~scopes": Sc;
  readonly "~env": EnvNeed;
  readonly "~config": ConfigNeeded;
  readonly "~spec": EventSpec;
}

export type EventContext<
  N extends EventName,
  Sc extends Scope,
  BR,
  Env,
  Config,
> = EventPayload<N> & {
  readonly reintersect: ScopedClient<Sc | EventScope<N>, BlocksOf<BR>>;
  readonly actor: DeliveryActor | undefined;
  readonly env: Env;
  readonly config: Config;
  readonly waitUntil: (task: PromiseLike<unknown>) => void;
};

export interface MessageActionContext<
  L extends MessageActionContextLevel,
  Sc extends Scope,
  BR,
  Env,
  Config,
> {
  readonly message: MessageActionMessage;
  readonly context: MessageActionContextData<L>;
  readonly surface: InvocationSurface;
  readonly invocation: InvocationRef;
  readonly defer: Defer;
  readonly actor: DeliveryActor | undefined;
  readonly reintersect: ScopedClient<Sc | "conversations:read", BlocksOf<BR>>;
  readonly env: Env;
  readonly config: Config;
  readonly waitUntil: (task: PromiseLike<unknown>) => void;
}

export interface MessageActionDef<
  Id extends string,
  Sc extends Scope,
  Provides extends string,
  Req extends string,
  EnvNeed,
  ConfigNeeded,
> {
  readonly "~kind": "messageAction";
  readonly id: Id;
  readonly "~id": `messageAction:${Id}`;
  readonly "~provides": Provides;
  readonly "~requires": Req;
  readonly "~scopes": Sc;
  readonly "~env": EnvNeed;
  readonly "~config": ConfigNeeded;
  readonly "~spec": MessageActionSpec;
}
