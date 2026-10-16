import type { DateValue, IconName, StatusSpec } from "#components/vocabulary";
import type { AnyBlockDef, PropsInputOf, StateOf } from "./blockBase";
import type { DeliveryActor, Scope } from "./catalogTypes";
import type { ScopedClient } from "./clientTypes";
import type { ReferenceSpec } from "./specTypes";

export interface ReferenceSearchItem {
  readonly url: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly status?: StatusSpec;
}

export interface ReferenceCore {
  readonly externalId: string;
  readonly title: string;
  readonly summary?: string;
  readonly visibility?: "public" | "restricted";
  readonly subtitle?: string;
  readonly icon?: IconName;
  readonly status?: StatusSpec;
  readonly updatedAt?: DateValue;
}

export interface ReferenceWithheld {
  readonly access: "unauthorized" | "forbidden" | "notFound";
}

export interface ReferenceBlockPreview<B extends AnyBlockDef> {
  readonly props: PropsInputOf<B>;
  readonly state?: StateOf<B>;
}

export type ReferenceResolution<B extends AnyBlockDef> =
  | ReferenceWithheld
  | ([B] extends [never]
      ? ReferenceCore
      : ReferenceCore & { readonly block?: ReferenceBlockPreview<B> });

export interface ReferenceHandlerContext<Sc extends Scope, Env, Config> {
  readonly reintersect: ScopedClient<Sc>;
  readonly actor: DeliveryActor | undefined;
  readonly env: Env;
  readonly config: Config;
}

export interface AnyReferenceDef {
  readonly "~kind": "reference";
  readonly kind: string;
  readonly "~id": string;
  readonly "~provides": string;
  readonly "~requires": string;
  readonly "~scopes": Scope;
  readonly "~env": unknown;
  readonly "~config": unknown;
  readonly "~spec": ReferenceSpec;
}

export interface ReferenceDef<
  Kind extends string,
  Patterns,
  Sc extends Scope,
  Req extends string,
  EnvNeed,
  ConfigNeeded,
> {
  readonly "~kind": "reference";
  readonly kind: Kind;
  readonly "~id": `reference:${Kind}`;
  readonly "~provides": never;
  readonly "~requires": Req;
  readonly "~scopes": Sc;
  readonly "~patterns": Patterns;
  readonly "~env": EnvNeed;
  readonly "~config": ConfigNeeded;
  readonly "~spec": ReferenceSpec;
}
