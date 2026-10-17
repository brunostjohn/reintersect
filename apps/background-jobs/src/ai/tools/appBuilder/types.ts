import type { ConversationType } from "@reintersect/database";
import type {
  TryAppPreviewBlock,
  TryAppPreviewFailureReason,
  TryAppPreviewFinding,
  TryAppPreviewNotice,
} from "@reintersect/database/agentTranscript";
import type { AppMessageActionContext } from "@reintersect/database/generatedClient";
import type {
  AppCommandOptionValues,
  AppInteractiveCompleted,
  AppInteractiveDeliveries,
  AppInvocationAnswer,
  AppInvocationDeferred,
  HarnessSandboxSession,
  VercelSandboxInstance,
} from "@reintersect/effect/services";
import type { Data, Effect, Option, Ref } from "effect";
import type { TurnUser } from "#ai/agentTurnContext";

export type AppBuilderUser = TurnUser;

export type AppBuilderMode = "attended" | "unattended";

export interface AppVersionRequest {
  readonly appId: string;
  readonly versionId: string;
}

export interface LinkableApp {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly sourceRepositoryId: Option.Option<string>;
}

export interface LinkAppRepositoryRequest {
  readonly appId: string;
  readonly repositoryId: string;
}

export interface ProposeAppPublishOptions extends AppVersionRequest {
  readonly user: AppBuilderUser;
  readonly conversationId: string;
}

export interface BrokerAppBuilderAccessOptions {
  readonly harnessSandbox: HarnessSandboxSession;
  readonly user: AppBuilderUser;
  readonly conversationId: string;
  readonly placeholder: string;
}

export interface BrokerSandboxAppBuilderAccessOptions {
  readonly wrapper: VercelSandboxInstance;
  readonly user: AppBuilderUser;
  readonly conversationId: string;
  readonly rules: Ref.Ref<Option.Option<HarnessSandboxSession>>;
}

export interface AppBuilderAccessOptions {
  readonly user: AppBuilderUser;
  readonly agentKind: ConversationType;
  readonly codingSandbox: boolean;
}

export interface LoadAppBuilderToolsOptions extends AppBuilderAccessOptions {
  readonly conversationId: string;
  readonly mode: AppBuilderMode;
}

export interface AppBuilderSandboxAccess {
  readonly environment: Readonly<Record<string, string>>;
  readonly rules: Ref.Ref<Option.Option<HarnessSandboxSession>>;
  readonly install: (wrapper: VercelSandboxInstance) => Effect.Effect<void>;
}

export type TryAnswerVisibility = "public" | "private";

export interface TryRefusal {
  readonly reason: TryAppPreviewFailureReason;
  readonly message: Option.Option<string>;
  readonly findings: ReadonlyArray<TryAppPreviewFinding>;
}

export interface TryAnswer {
  readonly visibility: TryAnswerVisibility;
  readonly text: string;
  readonly notice: Option.Option<TryAppPreviewNotice>;
  readonly block: Option.Option<TryAppPreviewBlock>;
  readonly findings: ReadonlyArray<TryAppPreviewFinding>;
  readonly streaming: boolean;
  readonly open: boolean;
  readonly updates: ReadonlyArray<string>;
}

export type TrySettlement = Data.TaggedEnum<{
  Failed: TryRefusal;
  Answered: TryAnswer;
  Deferred: { readonly visibility: TryAnswerVisibility; readonly streaming: boolean };
}>;

export interface TryTarget {
  readonly appId: string;
  readonly appName: string;
  readonly versionId: string;
  readonly versionNumber: number;
  readonly installId: string;
  readonly manifest: unknown;
}

export interface TryDelivery {
  readonly invocationId: string;
  readonly interactionToken: string;
}

type TryDeliveryError =
  | Effect.Effect.Error<ReturnType<AppInteractiveDeliveries["commandRun"]>>
  | Effect.Effect.Error<ReturnType<AppInteractiveDeliveries["messageActionRun"]>>;

export interface TryInvocationColumns {
  readonly kind: "Command" | "MessageAction";
  readonly name: string;
  readonly options?: AppCommandOptionValues;
  readonly optionsSummary?: string | null;
  readonly context?: AppMessageActionContext;
}

export interface PreparedTry {
  readonly columns: TryInvocationColumns;
  readonly deliver: (
    delivery: TryDelivery,
  ) => Effect.Effect<
    AppInteractiveCompleted<AppInvocationAnswer> | AppInvocationDeferred,
    TryDeliveryError
  >;
}
