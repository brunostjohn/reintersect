import type { PublicChatCardSchema } from "@reintersect/effect/types/publicLink";
import { m } from "@reintersect/copy/messages";
import { Array, Option } from "effect";

export type PublicChatCardWire = typeof PublicChatCardSchema.Encoded;

export type PublicChatStatusWire = PublicChatCardWire["status"];

export type PublicChatPhase = PublicChatStatusWire["phase"];

export const phaseLabel = (phase: PublicChatPhase) => m.circle_chat_status_phase({ phase });

export const showsStatus = ({ phase, engaged }: Pick<PublicChatStatusWire, "phase" | "engaged">) =>
  engaged !== false || phase !== "discussing";

interface LineVisibilityWire {
  readonly lineShown?: boolean | undefined;
  readonly engaged?: boolean | undefined;
}

export const showsLine = ({ lineShown, engaged }: LineVisibilityWire) =>
  lineShown !== false && engaged !== false;

interface ShownLineCard {
  readonly whereStands: string | null;
  readonly lineShown?: boolean | undefined;
  readonly status: Pick<LineVisibilityWire, "engaged">;
}

export const shownWhereStands = ({ whereStands, lineShown, status }: ShownLineCard) =>
  showsLine({ lineShown, engaged: status.engaged }) ? whereStands : null;

const waitingOnLabel = (waitingOn: PublicChatStatusWire["waitingOn"]) =>
  Option.match(Array.head(waitingOn), {
    onNone: () => phaseLabel("waiting"),
    onSome: ({ name }) =>
      waitingOn.length === 1
        ? m.circle_chat_status_waiting_on({ name })
        : m.circle_chat_status_waiting_on_group({ name, count: waitingOn.length - 1 }),
  });

export const publicStatusLabel = (status: PublicChatStatusWire) => {
  if (status.label !== null) return status.label;
  if (status.phase === "waiting") return waitingOnLabel(status.waitingOn);

  return phaseLabel(status.phase);
};
