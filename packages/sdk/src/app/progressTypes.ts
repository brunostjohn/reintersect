import type { Deferred, Option } from "effect";
import type { ReintersectSdkInvalidInputError } from "#errors";
import type { AnswerBlock, DecodedAnswer } from "./answers";
import type {
  ReintersectAppHandlerFailedError,
  ReintersectAppPieceUnknownError,
  ReintersectAppSchemaRejectedError,
} from "./errors";
import type { AnswerInvocationOptions } from "./invocationAnswers";
import type { InvocationVisibility } from "./invocationTypes";

export type ProgressFailure =
  | ReintersectAppHandlerFailedError
  | ReintersectAppPieceUnknownError
  | ReintersectAppSchemaRejectedError
  | ReintersectSdkInvalidInputError;

export type Placement = "answered" | "deferred" | "failed";

export interface ProgressRun {
  readonly options: AnswerInvocationOptions;
  readonly first: Deferred.Deferred<Option.Option<unknown>, ProgressFailure>;
  readonly placement: Deferred.Deferred<Placement>;
}

export interface CheckedAnswer {
  readonly answer: DecodedAnswer;
  readonly block: Option.Option<AnswerBlock>;
}

export interface Established {
  readonly visibility: InvocationVisibility;
  readonly blockType: Option.Option<string>;
}

export interface PendingAnswer {
  readonly latest: Option.Option<CheckedAnswer>;
  readonly final: boolean;
}

export type ProgressMode = "answer" | "blocks" | "closed";

export interface ProgressState {
  readonly established: Option.Option<Established>;
  readonly sent: DecodedAnswer;
  readonly mode: ProgressMode;
}
