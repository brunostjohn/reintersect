import type { VoiceSpeakerView } from "$lib/components/circleChat/tray/types";

export interface StoryMemoTurn {
  readonly key: number;
  readonly speaker: VoiceSpeakerView | undefined;
  readonly text: string;
}
