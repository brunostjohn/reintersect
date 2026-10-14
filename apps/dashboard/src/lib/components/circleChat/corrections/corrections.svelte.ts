import type { ConversationTarget, StatusMenuOption } from "./correctionOptions";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { getContext, setContext } from "svelte";
import { toast } from "svelte-sonner";
import { useZeroMutation } from "$lib/components/zero";

interface CorrectionArgs {
  readonly correctionId: string;
}

interface MoveOptions {
  readonly messageIds: ReadonlyArray<string>;
  readonly from: ConversationTarget | null;
  readonly to: ConversationTarget;
}

interface UnfileOptions {
  readonly messageIds: ReadonlyArray<string>;
  readonly from: ConversationTarget;
}

interface MoveToNewOptions {
  readonly messageId: string;
  readonly from: ConversationTarget;
}

interface SplitOptions {
  readonly postId: string;
  readonly fromMessageId: string;
}

interface MergeOptions {
  readonly sourcePostId: string;
  readonly target: ConversationTarget;
  readonly messageIds: ReadonlyArray<string>;
}

interface RenameOptions {
  readonly postId: string;
  readonly title: string;
}

interface StatusOptions {
  readonly postId: string;
  readonly option: StatusMenuOption;
}

interface UndoOptions {
  readonly id: string;
  readonly message: string;
  readonly undo: () => void;
}

const UNDO_TOAST_MS = 8000;

const CORRECTIONS_KEY = Symbol("circleChatCorrections");

const withdrawUndo = (_failure: unknown, { correctionId }: CorrectionArgs) => {
  toast.dismiss(correctionId);
};

const offerUndo = ({ id, message, undo }: UndoOptions) => {
  toast(message, {
    id,
    duration: UNDO_TOAST_MS,
    action: { label: m.common_actions_undo(), onClick: undo },
  });
};

class ConversationCorrections {
  readonly #teamId: () => string;
  readonly #move = useZeroMutation(() => ({
    mutator: mutators.circleChat.moveMessages,
    errorMessage: m.circle_chat_machine_move_failed(),
    onError: withdrawUndo,
  }));
  readonly #start = useZeroMutation(() => ({
    mutator: mutators.circleChat.startConversation,
    errorMessage: m.circle_chat_machine_start_failed(),
    onError: withdrawUndo,
  }));
  readonly #split = useZeroMutation(() => ({
    mutator: mutators.circleChat.splitConversation,
    errorMessage: m.circle_chat_machine_split_failed(),
    onError: withdrawUndo,
  }));
  readonly #merge = useZeroMutation(() => ({
    mutator: mutators.circleChat.mergeConversations,
    errorMessage: m.circle_chat_machine_merge_failed(),
    onError: withdrawUndo,
  }));
  readonly #undoMove = useZeroMutation(() => ({
    mutator: mutators.circleChat.moveMessages,
    errorMessage: m.circle_chat_machine_undo_failed(),
  }));
  readonly #undoMerge = useZeroMutation(() => ({
    mutator: mutators.circleChat.mergeConversations,
    errorMessage: m.circle_chat_machine_undo_failed(),
  }));
  readonly #unmerge = useZeroMutation(() => ({
    mutator: mutators.circleChat.unmergeConversation,
    errorMessage: m.circle_chat_machine_undo_failed(),
  }));
  readonly #rename = useZeroMutation(() => ({
    mutator: mutators.circleChat.renameConversation,
    errorMessage: m.circle_chat_machine_rename_failed(),
  }));
  readonly #status = useZeroMutation(() => ({
    mutator: mutators.circleChat.setStatus,
    errorMessage: m.circle_chat_machine_status_failed(),
  }));

  constructor(teamId: () => string) {
    this.#teamId = teamId;
  }

  #moveBack = (messageIds: ReadonlyArray<string>, from: ConversationTarget | null) => () => {
    void this.#undoMove.mutate({
      teamId: this.#teamId(),
      messageIds,
      toPostId: from?.postId ?? null,
      correctionId: createId(),
    });
  };

  #mergeBack = (sourcePostId: string, targetPostId: string) => () => {
    void this.#undoMerge.mutate({
      teamId: this.#teamId(),
      sourcePostId,
      targetPostId,
      correctionId: createId(),
    });
  };

  moveTo = ({ messageIds, from, to }: MoveOptions) => {
    const correctionId = createId();

    void this.#move.mutate({
      teamId: this.#teamId(),
      messageIds,
      toPostId: to.postId,
      correctionId,
    });
    offerUndo({
      id: correctionId,
      message: m.circle_chat_machine_moved({ title: to.title }),
      undo: this.#moveBack(messageIds, from),
    });
  };

  unfile = ({ messageIds, from }: UnfileOptions) => {
    const correctionId = createId();

    void this.#move.mutate({ teamId: this.#teamId(), messageIds, toPostId: null, correctionId });
    offerUndo({
      id: correctionId,
      message: m.circle_chat_machine_unfiled({ title: from.title }),
      undo: this.#moveBack(messageIds, from),
    });
  };

  startConversation = (messageId: string) => {
    void this.#start.mutate({
      teamId: this.#teamId(),
      messageId,
      postId: createId(),
      correctionId: createId(),
    });
  };

  moveToNew = ({ messageId, from }: MoveToNewOptions) => {
    const postId = createId();
    const correctionId = createId();

    void this.#start.mutate({ teamId: this.#teamId(), messageId, postId, correctionId });
    offerUndo({
      id: correctionId,
      message: m.circle_chat_machine_moved_new(),
      undo: this.#mergeBack(postId, from.postId),
    });
  };

  split = ({ postId, fromMessageId }: SplitOptions) => {
    const newPostId = createId();
    const correctionId = createId();

    void this.#split.mutate({
      teamId: this.#teamId(),
      postId,
      fromMessageId,
      newPostId,
      correctionId,
    });
    offerUndo({
      id: correctionId,
      message: m.circle_chat_machine_split_done(),
      undo: this.#mergeBack(newPostId, postId),
    });
  };

  merge = ({ sourcePostId, target, messageIds }: MergeOptions) => {
    const correctionId = createId();

    void this.#merge.mutate({
      teamId: this.#teamId(),
      sourcePostId,
      targetPostId: target.postId,
      correctionId,
    });
    offerUndo({
      id: correctionId,
      message: m.circle_chat_machine_merged({ title: target.title }),
      undo: () => {
        void this.#unmerge.mutate({
          teamId: this.#teamId(),
          postId: sourcePostId,
          mergeCorrectionId: correctionId,
          messageIds,
          correctionId: createId(),
        });
      },
    });
  };

  rename = ({ postId, title }: RenameOptions) => {
    void this.#rename.mutate({ teamId: this.#teamId(), postId, title, correctionId: createId() });
  };

  setStatus = ({ postId, option }: StatusOptions) => {
    void this.#status.mutate({
      teamId: this.#teamId(),
      postId,
      phase: option.phase,
      circleStatusId: option.circleStatusId,
      changeId: createId(),
      correctionId: createId(),
    });
  };
}

export type { ConversationCorrections };

export const provideConversationCorrections = (teamId: () => string) =>
  setContext(CORRECTIONS_KEY, new ConversationCorrections(teamId));

export const useOptionalConversationCorrections = () =>
  getContext<ConversationCorrections | undefined>(CORRECTIONS_KEY);

export const useConversationCorrections = () => {
  const corrections = useOptionalConversationCorrections();

  if (corrections === undefined) {
    throw new Error("useConversationCorrections needs provideConversationCorrections above it");
  }

  return corrections;
};
