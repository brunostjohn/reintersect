import type { ZeroMutationFailure, ZeroMutationServerOutcome } from "@reintersect/zero-svelte";
import type { StagedHeld } from "./stagedHeld.svelte";
import type { StagedDiscard, StagedEntry } from "./types";
import { createId } from "@paralleldrive/cuid2";
import { m } from "@reintersect/copy/messages";
import { mutators } from "@reintersect/zero";
import { Option, Schema } from "effect";
import { toast } from "svelte-sonner";
import { circleSendArgs, directSendArgs } from "$lib/components/chatSurface/sendArgs";
import { useZeroMutation } from "$lib/components/zero";
import { queueBehind } from "./stagedQueue";
import { stagedUploadsOf } from "./stagedUploads";

export interface StagedSenderOptions {
  readonly held: StagedHeld;
  readonly onRejected: (messageId: string) => void;
  readonly onResent: (messageId: string) => void;
  readonly onConfirmed: (messageId: string) => void;
}

interface SentMessage {
  readonly id: string;
}

const QueueHeadRefusalSchema = Schema.Struct({
  details: Schema.Struct({
    _tag: Schema.Literal("InvalidArgumentException"),
    argumentName: Schema.Literal("queuedBehind"),
  }),
});

const isQueueHeadRefusal = Schema.is(QueueHeadRefusalSchema);

export const createStagedSender = ({
  held,
  onRejected,
  onResent,
  onConfirmed,
}: StagedSenderOptions) => {
  const failed =
    (message: () => string) =>
    ({ error }: ZeroMutationFailure, { id }: SentMessage) => {
      const queued = held.get(id);

      if (queued !== undefined && isQueueHeadRefusal(error)) {
        sendNow({ ...queued.entry, messageId: createId() });
        onResent(id);
        return;
      }

      toast.error(message());
      onRejected(id);
    };

  const settled = ({ type }: ZeroMutationServerOutcome, { id }: SentMessage) => {
    if (type === "success" && held.has(id)) onConfirmed(id);
  };

  const sendCircle = useZeroMutation(() => ({
    mutator: mutators.circleChat.send,
    notifyError: false,
    onError: failed(() => m.circle_chat_composer_send_failed()),
    onServerFailure: failed(() => m.circle_chat_composer_send_failed()),
    onServerSettled: settled,
  }));
  const sendDirect = useZeroMutation(() => ({
    mutator: mutators.message.create,
    notifyError: false,
    onError: failed(() => m.dms_chat_send_failed()),
    onServerFailure: failed(() => m.dms_chat_send_failed()),
    onServerSettled: settled,
  }));
  const dropCircle = useZeroMutation(() => ({ mutator: mutators.circleChat.dropStaged }));
  const dropDirect = useZeroMutation(() => ({ mutator: mutators.message.dropStaged }));

  const messageOf = ({ messageId, body, replyToMessageId, sentAt }: StagedEntry) => ({
    id: messageId,
    createdAt: sentAt,
    content: body,
    replyToMessageId,
  });

  const sendNow = (entry: StagedEntry) => {
    const { target } = entry;

    if (target.kind === "circle") {
      void sendCircle.mutate(circleSendArgs({ ...messageOf(entry), ...target }));
    } else {
      void sendDirect.mutate(directSendArgs({ ...messageOf(entry), ...target }));
    }
  };

  const sendRow = (entry: StagedEntry, deviceId: string) => {
    const { messageId, target, files } = entry;
    const behind = queueBehind(entry, held.entries);

    if (files.length === 0 && Option.isNone(behind)) {
      held.forget(messageId);
      sendNow(entry);

      return false;
    }

    const staged = {
      uploadStaged: true,
      stagedUploads: stagedUploadsOf(files, deviceId),
      ...(files.length === 0 ? { queuedBehind: Option.getOrUndefined(behind) } : {}),
    };

    if (target.kind === "circle") {
      void sendCircle.mutate({ ...circleSendArgs({ ...messageOf(entry), ...target }), ...staged });
    } else {
      void sendDirect.mutate({ ...directSendArgs({ ...messageOf(entry), ...target }), ...staged });
    }

    return true;
  };

  const drop = ({ messageId, kind }: StagedDiscard) => {
    if (kind === "circle") void dropCircle.mutate({ messageId });
    else void dropDirect.mutate({ messageId });
  };

  return { sendRow, drop };
};
