import type { Scope } from "./catalogTypes";
import type { BlockSpec } from "./specTypes";

export interface AnyBlockDef {
  readonly "~kind": "block";
  readonly type: string;
  readonly "~id": string;
  readonly "~provides": string;
  readonly "~requires": string;
  readonly "~scopes": Scope;
  readonly "~state": unknown;
  readonly "~props": unknown;
  readonly "~rendered": boolean;
  readonly "~services": unknown;
  readonly "~env": unknown;
  readonly "~config": unknown;
  readonly "~spec": BlockSpec;
}

export type BlocksRecord = Readonly<Record<string, AnyBlockDef>>;

export type BlocksOf<BR> = Extract<BR[keyof BR], AnyBlockDef>;

export type BlocksRequire<BR> = BR[keyof BR] extends infer B
  ? B extends AnyBlockDef
    ? `block:${B["type"]}`
    : never
  : never;

export type StateOf<B extends AnyBlockDef> = B["~state"];

export type PropsInputOf<B extends AnyBlockDef> = B["~props"];

export interface BlockPatch<B extends AnyBlockDef> {
  readonly state: Partial<StateOf<B>>;
  readonly expectedVersion?: number;
}

export interface BlockReplacement<B extends AnyBlockDef> {
  readonly state: StateOf<B>;
  readonly expectedVersion?: number;
}

export interface BlockInsertData {
  readonly type: string;
  readonly props: unknown;
  readonly state?: unknown;
}

export interface BlockInsert<Type extends string> {
  readonly "~reintersect/blockInsert": BlockInsertData;
  readonly "~requires"?: `block:${Type}`;
}
