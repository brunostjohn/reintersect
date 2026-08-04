import Confirmation from "#lib/components/ai-elements/confirmation/Confirmation.svelte";
import ConfirmationTitle from "#lib/components/ai-elements/confirmation/ConfirmationTitle.svelte";
import ConfirmationRequest from "#lib/components/ai-elements/confirmation/ConfirmationRequest.svelte";
import ConfirmationAccepted from "#lib/components/ai-elements/confirmation/ConfirmationAccepted.svelte";
import ConfirmationRejected from "#lib/components/ai-elements/confirmation/ConfirmationRejected.svelte";
import ConfirmationActions from "#lib/components/ai-elements/confirmation/ConfirmationActions.svelte";
import ConfirmationAction from "#lib/components/ai-elements/confirmation/ConfirmationAction.svelte";

import type { ConfirmationProps } from "#lib/components/ai-elements/confirmation/Confirmation.svelte";
import type { ConfirmationTitleProps } from "#lib/components/ai-elements/confirmation/ConfirmationTitle.svelte";
import type { ConfirmationRequestProps } from "#lib/components/ai-elements/confirmation/ConfirmationRequest.svelte";
import type { ConfirmationAcceptedProps } from "#lib/components/ai-elements/confirmation/ConfirmationAccepted.svelte";
import type { ConfirmationRejectedProps } from "#lib/components/ai-elements/confirmation/ConfirmationRejected.svelte";
import type { ConfirmationActionsProps } from "#lib/components/ai-elements/confirmation/ConfirmationActions.svelte";
import type { ConfirmationActionProps } from "#lib/components/ai-elements/confirmation/ConfirmationAction.svelte";

export type {
  ToolUIPartApproval,
  ToolUIPartState,
  ConfirmationContextValue,
} from "#lib/components/ai-elements/confirmation/confirmation-context.svelte.js";

export {
  Confirmation,
  ConfirmationTitle,
  ConfirmationRequest,
  ConfirmationAccepted,
  ConfirmationRejected,
  ConfirmationActions,
  ConfirmationAction,
  //
  Confirmation as Root,
  ConfirmationTitle as Title,
  ConfirmationRequest as Request,
  ConfirmationAccepted as Accepted,
  ConfirmationRejected as Rejected,
  ConfirmationActions as Actions,
  ConfirmationAction as Action,
};

export type {
  ConfirmationProps,
  ConfirmationTitleProps,
  ConfirmationRequestProps,
  ConfirmationAcceptedProps,
  ConfirmationRejectedProps,
  ConfirmationActionsProps,
  ConfirmationActionProps,
};
