import type { Effect } from "effect";
import type { ChoiceValues, NoticeSpec, NotifySpec, Tallies } from "#app/actionTypes";
import type { AnyBlockDef } from "#app/blockBase";
import type { BlockDef } from "#app/blockTypes";
import type { MessageActionMessage } from "#app/catalogTypes";

export type ViewerRole = "member" | "admin" | "owner";

export interface TestViewer {
  readonly memberId: string;
  readonly name: string;
  readonly role: ViewerRole;
}

export interface TestInstall {
  readonly id: string;
  readonly workspaceId: string;
  readonly kind: "workspace" | "dev";
}

export interface TreeMark {
  readonly type: string;
  readonly attrs?: Readonly<Record<string, unknown>>;
}

export interface TreeNode {
  readonly type: string;
  readonly attrs?: Readonly<Record<string, unknown>>;
  readonly content?: ReadonlyArray<TreeNode>;
  readonly text?: string;
  readonly marks?: ReadonlyArray<TreeMark>;
}

export interface BlockTree extends TreeNode {
  readonly type: "uiBlock";
  readonly attrs: { readonly catalog: number; readonly summary: string };
  readonly content: ReadonlyArray<TreeNode>;
}

export interface ActionCall {
  readonly name: string;
  readonly args?: unknown;
}

export type ActionTable = Readonly<Record<string, ActionCall>>;

export type TreeIssues = ReadonlyArray<string>;

export type TreeValidator = (
  tree: BlockTree,
) => TreeIssues | PromiseLike<TreeIssues> | Effect.Effect<TreeIssues>;

export interface TestHostOptions {
  readonly env?: Readonly<Record<string, string>>;
  readonly config?: Readonly<Record<string, unknown>>;
  readonly actor?: TestViewer;
  readonly install?: Partial<TestInstall>;
  readonly locale?: string;
  readonly timeZone?: string;
  readonly validator?: TreeValidator;
}

export interface PromiseTestHostOptions extends TestHostOptions {
  readonly now?: Date;
}

interface BlockParts<State, Inputs, Actions> {
  readonly state: State;
  readonly inputs: Inputs;
  readonly actions: Actions;
}

type PartsOf<B> =
  B extends BlockDef<
    infer _Type,
    infer _PropsIn,
    infer _PropsOut,
    infer State,
    infer Inputs,
    infer Actions,
    infer _Sections,
    infer _Scopes,
    infer _Rendered,
    infer _Services,
    infer _Env,
    infer _Config,
    infer _EnvNeed,
    infer _ConfigNeed
  >
    ? BlockParts<State, Inputs, Actions>
    : never;

export type BlockActionsOf<B> = PartsOf<B>["actions"];

export type BlockInputsOf<B> = PartsOf<B>["inputs"];

export type ActionKeyOf<B> = keyof BlockActionsOf<B> & string;

export type InputKeyOf<B> = keyof BlockInputsOf<B> & string;

type ArgsOf<A> = A extends { readonly "~args": infer Args } ? Args : undefined;

type FormInputOf<A> = A extends { readonly "~input": infer Input } ? Input : undefined;

export type ActArguments<A> = [ArgsOf<A>] extends [undefined]
  ? [args?: undefined, input?: FormInputOf<A>]
  : [args: ArgsOf<A>, input?: FormInputOf<A>];

export type VoteValue<B, K extends InputKeyOf<B>> =
  | ChoiceValues<BlockInputsOf<B>[K]>
  | ReadonlyArray<ChoiceValues<BlockInputsOf<B>[K]>>;

export type BlockTallies<B> = Tallies<BlockInputsOf<B>>;

export interface FinalState {
  readonly summary?: string;
}

export interface TestBlock<B extends AnyBlockDef = AnyBlockDef> {
  readonly "~block": B;
  readonly id: string;
  readonly type: B["type"];
  readonly props: B["~props"];
  readonly state: B["~state"];
  readonly storedState: Readonly<Record<string, unknown>>;
  readonly revision: number;
  readonly tree: BlockTree;
  readonly actions: ActionTable;
  readonly final: FinalState | undefined;
  readonly creatorId: string | undefined;
  readonly renders: number;
}

export interface ActResult<B extends AnyBlockDef = AnyBlockDef> {
  readonly block: TestBlock<B>;
  readonly state: B["~state"] | undefined;
  readonly tree: BlockTree | undefined;
  readonly notice: NoticeSpec | undefined;
  readonly fieldErrors: Readonly<Record<string, string>> | undefined;
  readonly openUrl: string | undefined;
  readonly final: FinalState | undefined;
  readonly notify: ReadonlyArray<NotifySpec>;
  readonly revalidated: boolean;
}

export interface InsertOptions {
  readonly conversationId?: string;
  readonly circleId?: string;
}

export interface StatusLabel {
  readonly state: string;
  readonly label: string;
}

export interface RenderedPreview {
  readonly tree: BlockTree;
  readonly actions: ActionTable;
}

export interface ResolvedReference {
  readonly url: string;
  readonly access: "granted" | "unauthorized" | "forbidden" | "notFound" | "unavailable";
  readonly visibility?: "public" | "restricted";
  readonly externalId?: string;
  readonly title?: string;
  readonly summary?: string;
  readonly subtitle?: string;
  readonly icon?: string;
  readonly status?: StatusLabel;
  readonly updatedAt?: Date;
  readonly block?: RenderedPreview;
}

export interface ReferenceSearchHit {
  readonly url: string;
  readonly title: string;
  readonly subtitle?: string;
  readonly status?: StatusLabel;
}

export interface SelectOptionHit {
  readonly value: string;
  readonly label: string;
  readonly description?: string;
}

export type TestMessage = Partial<MessageActionMessage> & { readonly text: string };

export interface EmitOptions {
  readonly webhookId?: string;
}

export interface EventOutcome {
  readonly handled?: number;
  readonly duplicate?: boolean;
  readonly ignored?: boolean;
}
