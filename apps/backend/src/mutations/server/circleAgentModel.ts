import type { ModelProvider } from "@reintersect/database";
import type { ReasoningEffort } from "@reintersect/effect/schema";
import type { SessionCtx } from "@reintersect/zero/helpers";
import { validateModelSelection } from "@reintersect/effect/services";
import { NotAllowedException } from "@reintersect/zero/effect/errors";
import { requireWorkspaceAdmin } from "@reintersect/zero/mutations";
import { Effect } from "effect";

interface ValidateCircleAgentModelOptions {
  readonly provider: ModelProvider;
  readonly modelId: string;
  readonly reasoningEffort: ReasoningEffort | null;
  readonly userId: string;
}

export const requireWorkspaceModelAdmin = (ctx: SessionCtx) =>
  requireWorkspaceAdmin(ctx).pipe(
    Effect.asVoid,
    Effect.catchTag("NoSuchElementException", () =>
      Effect.fail(
        new NotAllowedException({
          message: "Only workspace owners and admins can change the workspace model.",
        }),
      ),
    ),
  );

export const validateCircleAgentModel = ({
  provider,
  modelId,
  reasoningEffort,
  userId,
}: ValidateCircleAgentModelOptions) =>
  validateModelSelection({
    modelProvider: provider,
    modelId,
    reasoningEffort: reasoningEffort ?? undefined,
    userId,
  }).pipe(
    Effect.catchTags({
      ModelCredentialsMissingError: () =>
        new NotAllowedException({
          message: "Connect this model provider before choosing one of its models.",
        }),
      ModelNotAvailableError: () =>
        new NotAllowedException({
          message: "This model isn't available on your subscription.",
        }),
      ReasoningEffortUnsupportedError: () =>
        new NotAllowedException({
          message: "This model doesn't support the selected reasoning effort.",
        }),
    }),
    Effect.asVoid,
  );
