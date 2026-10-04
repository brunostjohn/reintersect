import { m } from "@reintersect/copy/messages";
import { toast } from "svelte-sonner";

interface RestoreUnsentReplyOptions {
  readonly draftEmpty: () => boolean;
  readonly restore: () => void;
}

export const restoreUnsentReply = ({ draftEmpty, restore }: RestoreUnsentReplyOptions) => {
  if (draftEmpty()) {
    restore();
    return;
  }

  const notice = toast.error(m.circles_reply_unsent_notice(), {
    duration: Number.POSITIVE_INFINITY,
    action: {
      label: m.circles_reply_restore_unsent(),
      onClick: (event) => {
        event.preventDefault();
        if (!draftEmpty()) {
          toast.info(m.circles_reply_restore_blocked());
          return;
        }
        restore();
        toast.dismiss(notice);
      },
    },
  });
};
