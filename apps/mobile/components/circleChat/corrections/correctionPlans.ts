import type {
  MergeConversationsArgsSchema,
  MoveMessagesArgsSchema,
  RenameConversationArgsSchema,
  SetConversationStatusArgsSchema,
  SplitConversationArgsSchema,
  StartConversationArgsSchema,
  UnmergeConversationArgsSchema,
} from "@reintersect/zero/mutations";
import type { ConversationTarget, StatusMenuOption } from "./correctionOptions";
import { m } from "@reintersect/copy/messages";

export type CorrectionCall =
  | { readonly kind: "move"; readonly args: typeof MoveMessagesArgsSchema.Type }
  | { readonly kind: "start"; readonly args: typeof StartConversationArgsSchema.Type }
  | { readonly kind: "split"; readonly args: typeof SplitConversationArgsSchema.Type }
  | { readonly kind: "merge"; readonly args: typeof MergeConversationsArgsSchema.Type }
  | { readonly kind: "unmerge"; readonly args: typeof UnmergeConversationArgsSchema.Type }
  | { readonly kind: "rename"; readonly args: typeof RenameConversationArgsSchema.Type }
  | { readonly kind: "status"; readonly args: typeof SetConversationStatusArgsSchema.Type };

export interface CorrectionUndo {
  readonly message: string;
  readonly call: (correctionId: string) => CorrectionCall;
}

export interface CorrectionPlan {
  readonly correctionId: string;
  readonly call: CorrectionCall;
  readonly failure: string;
  readonly undo: CorrectionUndo | null;
}

interface PlanScope {
  readonly teamId: string;
  readonly nextId: () => string;
}

interface MovePlanOptions extends PlanScope {
  readonly messageIds: ReadonlyArray<string>;
  readonly from: ConversationTarget | null;
  readonly to: ConversationTarget;
}

interface UnfilePlanOptions extends PlanScope {
  readonly messageIds: ReadonlyArray<string>;
  readonly from: ConversationTarget;
}

interface StartPlanOptions extends PlanScope {
  readonly messageId: string;
}

interface MoveToNewPlanOptions extends PlanScope {
  readonly messageId: string;
  readonly from: ConversationTarget;
}

interface SplitPlanOptions extends PlanScope {
  readonly postId: string;
  readonly fromMessageId: string;
}

interface MergePlanOptions extends PlanScope {
  readonly sourcePostId: string;
  readonly target: ConversationTarget;
  readonly messageIds: ReadonlyArray<string>;
}

interface RenamePlanOptions extends PlanScope {
  readonly postId: string;
  readonly title: string;
}

interface StatusPlanOptions extends PlanScope {
  readonly postId: string;
  readonly option: StatusMenuOption;
}

interface MoveBackOptions {
  readonly teamId: string;
  readonly messageIds: ReadonlyArray<string>;
  readonly from: ConversationTarget | null;
}

interface MergeBackOptions {
  readonly teamId: string;
  readonly sourcePostId: string;
  readonly targetPostId: string;
}

const moveBack =
  ({ teamId, messageIds, from }: MoveBackOptions) =>
  (correctionId: string): CorrectionCall => ({
    kind: "move",
    args: { teamId, messageIds, toPostId: from?.postId ?? null, correctionId },
  });

const mergeBack =
  ({ teamId, sourcePostId, targetPostId }: MergeBackOptions) =>
  (correctionId: string): CorrectionCall => ({
    kind: "merge",
    args: { teamId, sourcePostId, targetPostId, correctionId },
  });

export const moveToPlan = ({ teamId, nextId, messageIds, from, to }: MovePlanOptions) => {
  const correctionId = nextId();

  return {
    correctionId,
    call: { kind: "move", args: { teamId, messageIds, toPostId: to.postId, correctionId } },
    failure: m.circle_chat_machine_move_failed(),
    undo: {
      message: m.circle_chat_machine_moved({ title: to.title }),
      call: moveBack({ teamId, messageIds, from }),
    },
  } satisfies CorrectionPlan;
};

export const unfilePlan = ({ teamId, nextId, messageIds, from }: UnfilePlanOptions) => {
  const correctionId = nextId();

  return {
    correctionId,
    call: { kind: "move", args: { teamId, messageIds, toPostId: null, correctionId } },
    failure: m.circle_chat_machine_move_failed(),
    undo: {
      message: m.circle_chat_machine_unfiled({ title: from.title }),
      call: moveBack({ teamId, messageIds, from }),
    },
  } satisfies CorrectionPlan;
};

export const startConversationPlan = ({ teamId, nextId, messageId }: StartPlanOptions) => {
  const postId = nextId();
  const correctionId = nextId();

  return {
    correctionId,
    call: { kind: "start", args: { teamId, messageId, postId, correctionId } },
    failure: m.circle_chat_machine_start_failed(),
    undo: null,
  } satisfies CorrectionPlan;
};

export const moveToNewPlan = ({ teamId, nextId, messageId, from }: MoveToNewPlanOptions) => {
  const postId = nextId();
  const correctionId = nextId();

  return {
    correctionId,
    call: { kind: "start", args: { teamId, messageId, postId, correctionId } },
    failure: m.circle_chat_machine_start_failed(),
    undo: {
      message: m.circle_chat_machine_moved_new(),
      call: mergeBack({ teamId, sourcePostId: postId, targetPostId: from.postId }),
    },
  } satisfies CorrectionPlan;
};

export const splitPlan = ({ teamId, nextId, postId, fromMessageId }: SplitPlanOptions) => {
  const newPostId = nextId();
  const correctionId = nextId();

  return {
    correctionId,
    call: { kind: "split", args: { teamId, postId, fromMessageId, newPostId, correctionId } },
    failure: m.circle_chat_machine_split_failed(),
    undo: {
      message: m.circle_chat_machine_split_done(),
      call: mergeBack({ teamId, sourcePostId: newPostId, targetPostId: postId }),
    },
  } satisfies CorrectionPlan;
};

export const mergePlan = ({
  teamId,
  nextId,
  sourcePostId,
  target,
  messageIds,
}: MergePlanOptions) => {
  const correctionId = nextId();

  return {
    correctionId,
    call: {
      kind: "merge",
      args: { teamId, sourcePostId, targetPostId: target.postId, correctionId },
    },
    failure: m.circle_chat_machine_merge_failed(),
    undo: {
      message: m.circle_chat_machine_merged({ title: target.title }),
      call: (undoId: string): CorrectionCall => ({
        kind: "unmerge",
        args: {
          teamId,
          postId: sourcePostId,
          mergeCorrectionId: correctionId,
          messageIds,
          correctionId: undoId,
        },
      }),
    },
  } satisfies CorrectionPlan;
};

export const renamePlan = ({ teamId, nextId, postId, title }: RenamePlanOptions) => {
  const correctionId = nextId();

  return {
    correctionId,
    call: { kind: "rename", args: { teamId, postId, title, correctionId } },
    failure: m.circle_chat_machine_rename_failed(),
    undo: null,
  } satisfies CorrectionPlan;
};

export const statusPlan = ({ teamId, nextId, postId, option }: StatusPlanOptions) => {
  const changeId = nextId();
  const correctionId = nextId();

  return {
    correctionId,
    call: {
      kind: "status",
      args: {
        teamId,
        postId,
        phase: option.phase,
        circleStatusId: option.circleStatusId,
        changeId,
        correctionId,
      },
    },
    failure: m.circle_chat_machine_status_failed(),
    undo: null,
  } satisfies CorrectionPlan;
};
