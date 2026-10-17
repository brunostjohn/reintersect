import type {
  ReintersectAppBlockSchema,
  ReintersectAppInvocationRespondedSchema,
  ReintersectAppInvocationUpdatedSchema,
  ReintersectAppReferenceFieldsSchema,
  ReintersectAppReferencePushResultSchema,
  ReintersectAppReplySchema,
  ReintersectAppSearchObjectSchema,
} from "@reintersect/api/apps";
import type { DecodedAnswer } from "#app/answers";
import type { AnyBlockDef, PropsInputOf, StateOf } from "#app/blockBase";
import type { InvocationAnswer } from "#app/invocationTypes";
import type { ReintersectReplyContent } from "#types";

type WireBlock = typeof ReintersectAppBlockSchema.Type;

export interface AppBlock<T extends AnyBlockDef>
  extends Omit<WireBlock, "type" | "props" | "state"> {
  readonly type: T["type"];
  readonly props: PropsInputOf<T>;
  readonly state: StateOf<T>;
}

export interface AppBlockPage<T extends AnyBlockDef> {
  readonly items: ReadonlyArray<AppBlock<T>>;
  readonly nextCursor: string | null;
}

type StateScalar = string | number | boolean | null;

export type StateMatch<State> = { readonly [K in keyof State]?: Extract<State[K], StateScalar> };

export type BlockTarget =
  | { readonly conversationId: string }
  | { readonly replyTo: string }
  | { readonly circleId: string };

export type BlockInsertInput<T extends AnyBlockDef> = BlockTarget & {
  readonly props: PropsInputOf<T>;
};

export interface BlockQueryInput<T extends AnyBlockDef> {
  readonly stateMatch: StateMatch<StateOf<T>>;
  readonly cursor?: string;
  readonly limit?: number;
}

export interface BlockUpdateWhereInput<T extends AnyBlockDef> {
  readonly stateMatch: StateMatch<StateOf<T>>;
  readonly state: Partial<StateOf<T>>;
}

export interface BlocksUpdated {
  readonly updatedCount: number;
}

export interface ReferenceTarget<Kind extends string = string> {
  readonly kind: Kind;
  readonly externalId: string;
}

export type ReferenceFields = typeof ReintersectAppReferenceFieldsSchema.Type;

export type ReferencePushResult = typeof ReintersectAppReferencePushResultSchema.Type;

export interface ReferencePushInput<Kind extends string = string> extends ReferenceTarget<Kind> {
  readonly fields: ReferenceFields;
  readonly version: number;
}

export type SearchObjectVisibility = "workspace" | { readonly circleIds: ReadonlyArray<string> };

export interface SearchObjectInput<Kind extends string = string> extends ReferenceTarget<Kind> {
  readonly title: string;
  readonly url: string;
  readonly subtitle?: string;
  readonly body?: string;
  readonly updatedAt: Date;
  readonly visibility: SearchObjectVisibility;
}

export type SearchObject = typeof ReintersectAppSearchObjectSchema.Type;

export interface MemoryInput {
  readonly text: string;
  readonly circleId?: string;
  readonly about?: { readonly memberId?: string };
  readonly source?: { readonly url: string; readonly title: string };
}

export interface NotificationInput {
  readonly memberId: string;
  readonly text: string;
  readonly link?: string;
}

export type AppReplyInput = BlockTarget & { readonly content: ReintersectReplyContent };

export type AppReply = typeof ReintersectAppReplySchema.Type;

export interface InvocationRespondInput<T extends string = string> {
  readonly interactionToken: string;
  readonly answer: InvocationAnswer<T>;
}

export interface InvocationRespondPayload {
  readonly interactionToken: string;
  readonly answer: DecodedAnswer;
  readonly streaming?: boolean;
}

export type InvocationResponded = typeof ReintersectAppInvocationRespondedSchema.Type;

export interface InvocationUpdateInput<T extends string = string> {
  readonly interactionToken: string;
  readonly answer: InvocationAnswer<T>;
  readonly final?: boolean;
}

export interface InvocationUpdatePayload {
  readonly interactionToken: string;
  readonly answer: DecodedAnswer;
  readonly final?: boolean;
}

export type InvocationUpdated = typeof ReintersectAppInvocationUpdatedSchema.Type;
