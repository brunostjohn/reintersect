import type { VoiceNumberParticipant } from "./types";
import { Array, Option, Order, pipe, Record } from "effect";

interface DeviceVoice {
  readonly id: string;
  readonly deviceParticipantId: string;
  readonly voiceIndex: number;
}

const byVoiceIndex = Order.mapInput(Order.number, ({ voiceIndex }: DeviceVoice) => voiceIndex);

export const voiceDisplayNumbers = (
  participants: ReadonlyArray<VoiceNumberParticipant>,
): ReadonlyMap<string, number> =>
  new Map(
    pipe(
      participants,
      Array.filterMap(({ id, deviceParticipantId, voiceIndex }) =>
        Option.map(
          Option.all({
            deviceParticipantId: Option.fromNullable(deviceParticipantId),
            voiceIndex: Option.fromNullable(voiceIndex),
          }),
          (voice): DeviceVoice => ({ id, ...voice }),
        ),
      ),
      Array.groupBy(({ deviceParticipantId }) => deviceParticipantId),
      Record.values,
      Array.flatMap((voices) =>
        pipe(
          voices,
          Array.sort(byVoiceIndex),
          Array.map(({ id }, index) => [id, index + 1] as const),
        ),
      ),
    ),
  );
