import type { ReintersectChild } from "@reintersect/jsx";
import type { ReintersectRenderFamily } from "@reintersect/jsx/internal";
import type { Effect, Layer } from "effect";
import type { Keyring } from "#mcp/jwks";
import type { McpAuth, McpRequestExtra } from "#mcp/types";
import type { ActionBlockInfo, ChoiceInput } from "./actionTypes";
import type { DeliveryActor, EventName, MessageActionMessage, Scope } from "./catalogTypes";
import type { ManifestCommandOption } from "./commandTypes";
import type { ReintersectAppHandlerFailedError, ReintersectAppSchemaRejectedError } from "./errors";
import type { InstallSession } from "./handlerClient";
import type {
  Defer,
  InvocationRef,
  InvocationSurface,
  InvocationVisibility,
  MessageActionContextData,
  MessageActionContextLevel,
} from "./invocationTypes";
import type { EnvSpecRecord } from "./needsTypes";
import type { ReintersectSchema } from "./schemaTypes";

export type TalliesRecord = Readonly<Record<string, Readonly<Record<string, number>>>>;

export type WaitUntil = (task: PromiseLike<unknown>) => void;

export interface PieceNeeds {
  readonly scopes: ReadonlyArray<Scope>;
  readonly env: EnvSpecRecord;
  readonly config: ReintersectSchema | undefined;
}

export interface HandlerServices {
  readonly "~session": InstallSession;
  readonly reintersect: unknown;
  readonly env: unknown;
  readonly config: unknown;
  readonly actor: DeliveryActor | undefined;
  readonly waitUntil: WaitUntil;
}

export interface RuntimeActionContext extends HandlerServices {
  readonly args: unknown;
  readonly input: unknown;
  readonly state: unknown;
  readonly tallies: TalliesRecord;
  readonly block: ActionBlockInfo | undefined;
  readonly query: string | undefined;
  readonly interactionToken: string | undefined;
}

export interface ActionSpec extends PieceNeeds {
  readonly name: string;
  readonly description: string | undefined;
  readonly args: ReintersectSchema | undefined;
  readonly input: ReintersectSchema | undefined;
  readonly state: ReintersectSchema | undefined;
  readonly inputs: Readonly<Record<string, ChoiceInput<string>>>;
  readonly inputFields: ReadonlyArray<string>;
  readonly destructive: boolean;
  readonly readOnly: boolean;
  readonly idempotent: boolean;
  readonly agent: boolean;
  handle(context: RuntimeActionContext): unknown;
}

export interface RuntimeRenderContext {
  readonly state: unknown;
  readonly inputs: Readonly<Record<string, unknown>>;
  readonly actions: Readonly<Record<string, unknown>>;
  readonly sections: Readonly<Record<string, unknown>>;
  readonly env: unknown;
  readonly config: unknown;
}

export interface BlockSpec extends PieceNeeds {
  readonly type: string;
  readonly title: string;
  readonly description: string | undefined;
  readonly icon: string | undefined;
  readonly insertable: boolean;
  readonly reopenable: boolean;
  readonly staleAfter: number | undefined;
  readonly props: ReintersectSchema;
  readonly state: ReintersectSchema;
  readonly initialState: unknown;
  readonly inputs: Readonly<Record<string, ChoiceInput<string>>>;
  readonly sections: ReadonlyArray<string>;
  readonly actions: Readonly<Record<string, ActionSpec>>;
  readonly view: BlockViewSpec | undefined;
}

export interface BlockViewSpec {
  render(
    props: unknown,
    context: RuntimeRenderContext,
  ): ReintersectChild | PromiseLike<ReintersectChild>;
}

export interface RuntimeResolveContext extends HandlerServices {
  readonly patternId: string;
  readonly params: Readonly<Record<string, string>>;
  readonly url: URL;
}

export interface RuntimeSearchContext extends HandlerServices {
  readonly query: string;
  readonly limit: number;
}

export interface ReferenceSpec extends PieceNeeds {
  readonly kind: string;
  readonly title: string;
  readonly patterns: Readonly<Record<string, string>>;
  readonly block: BlockSpec | undefined;
  resolve(context: RuntimeResolveContext): unknown;
  readonly search: SearchSpec | undefined;
}

export interface SearchSpec {
  search(context: RuntimeSearchContext): unknown;
}

export interface EventSpec extends PieceNeeds {
  readonly name: EventName;
  handle(context: HandlerServices & Readonly<Record<string, unknown>>): unknown;
}

export interface RuntimeInvocationContext extends HandlerServices {
  readonly surface: InvocationSurface;
  readonly invocation: InvocationRef;
  readonly defer: Defer;
}

export interface RuntimeMessageActionContext extends RuntimeInvocationContext {
  readonly message: MessageActionMessage;
  readonly context: MessageActionContextData<MessageActionContextLevel>;
}

export interface MessageActionSpec extends PieceNeeds {
  readonly id: string;
  readonly label: string;
  readonly icon: string | undefined;
  readonly context: MessageActionContextLevel;
  readonly progress: InvocationVisibility;
  handle(context: RuntimeMessageActionContext): unknown;
}

export interface RuntimeCommandContext extends RuntimeInvocationContext {
  readonly command: string;
  readonly options: unknown;
}

export interface CommandSpec extends PieceNeeds {
  readonly name: string;
  readonly description: string;
  readonly options: ReadonlyArray<ManifestCommandOption>;
  readonly parseOptions: (
    values: unknown,
  ) => Effect.Effect<unknown, ReintersectAppSchemaRejectedError | ReintersectAppHandlerFailedError>;
  readonly progress: InvocationVisibility;
  handle(context: RuntimeCommandContext): unknown;
}

export type RouteSegment =
  | { readonly kind: "literal"; readonly value: string }
  | { readonly kind: "param"; readonly name: string }
  | { readonly kind: "rest" };

export interface RuntimeRouteContext {
  readonly "~sessionFor": (installId: string) => InstallSession;
  readonly request: Request;
  readonly url: URL;
  readonly params: Readonly<Record<string, string>>;
  readonly env: unknown;
  readonly reintersect: { readonly forInstall: (installId: string) => unknown };
  readonly waitUntil: WaitUntil;
}

export interface RouteSpec extends PieceNeeds {
  readonly method: string;
  readonly path: string;
  readonly segments: ReadonlyArray<RouteSegment>;
  handle(context: RuntimeRouteContext): unknown;
}

export interface McpSpec {
  readonly auth: McpAuth;
  readonly appId: string | undefined;
  readonly keyring: Keyring;
  serve(request: Request, extra: McpRequestExtra): unknown;
}

export interface AppOptionsSpec {
  readonly family: ReintersectRenderFamily;
  readonly name: string;
  readonly slug: string;
  readonly description: string | undefined;
  readonly iconFile: string | undefined;
  readonly hosting: "self" | "reintersect";
  readonly endpoint: string | undefined;
  readonly egress: ReadonlyArray<string>;
  readonly domains: ReadonlyArray<string>;
  readonly env: EnvSpecRecord;
  readonly installConfig: ReintersectSchema | undefined;
}

export interface AppSpec {
  readonly options: AppOptionsSpec;
  readonly blocks: ReadonlyArray<BlockSpec>;
  readonly references: ReadonlyArray<ReferenceSpec>;
  readonly events: ReadonlyArray<EventSpec>;
  readonly messageActions: ReadonlyArray<MessageActionSpec>;
  readonly commands?: ReadonlyArray<CommandSpec>;
  readonly routes?: ReadonlyArray<RouteSpec>;
  readonly mcp?: McpSpec;
  readonly services?: Layer.Layer<unknown, unknown>;
}
