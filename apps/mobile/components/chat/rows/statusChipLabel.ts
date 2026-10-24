import type { ConversationPhase, LineVisibility, StatusChip } from "@/components/chat/model/types";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";

export const phaseLabel = (phase: ConversationPhase) => m.circle_chat_status_phase({ phase });

export const showsStatus = ({ phase, engaged }: Pick<StatusChip, "phase" | "engaged">) =>
  engaged || phase !== "discussing";

export const showsLine = ({ lineShown, engaged }: LineVisibility) => lineShown && engaged;

const waitingOnLabel = ({ waitingOn, waitingOnRoom }: StatusChip) => {
  const others = waitingOn.length - 1;

  if (Array.some(waitingOn, (author) => author.isViewer)) {
    return others === 0
      ? m.circle_chat_status_waiting_on_you()
      : m.circle_chat_status_waiting_on_you_group({ count: others });
  }

  return Option.match(Array.head(waitingOn), {
    onNone: () =>
      waitingOnRoom ? m.circle_chat_status_waiting_for_answer() : phaseLabel("waiting"),
    onSome: ({ shortName }) =>
      others === 0
        ? m.circle_chat_status_waiting_on({ name: shortName })
        : m.circle_chat_status_waiting_on_group({ name: shortName, count: others }),
  });
};

export const statusChipLabel = (status: StatusChip) => {
  if (status.label !== null) return status.label;
  if (status.phase === "waiting") return waitingOnLabel(status);

  return phaseLabel(status.phase);
};
