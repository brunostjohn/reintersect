import type {
  ConversationPhase,
  LineVisibility,
  StatusChip,
  StatusSetter,
} from "$lib/components/circleChat/types";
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

export const waitsOnExternalFirst = ({ label, phase, waitingOn }: StatusChip) =>
  label === null &&
  phase === "waiting" &&
  !Array.some(waitingOn, (author) => author.isViewer) &&
  Option.match(Array.head(waitingOn), {
    onNone: () => false,
    onSome: ({ personId }) => personId !== undefined,
  });

export const statusChipLabel = (status: StatusChip) => {
  if (status.label !== null) return status.label;
  if (status.phase === "waiting") return waitingOnLabel(status);

  return phaseLabel(status.phase);
};

export const statusCauseLabel = (setter: StatusSetter) =>
  setter.kind === "machine" && setter.cause !== null
    ? Option.some(m.circle_chat_status_cause({ cause: setter.cause }))
    : Option.none();

export const statusSetterLabel = (setter: StatusSetter) => {
  if (setter.kind === "machine") return m.circle_chat_status_set_by_reintersect();
  if (setter.author === null) return m.circle_chat_status_set_by_person();
  if (setter.author.isViewer) return m.circle_chat_status_set_by_you();

  return m.circle_chat_status_set_by({ name: setter.author.shortName });
};
