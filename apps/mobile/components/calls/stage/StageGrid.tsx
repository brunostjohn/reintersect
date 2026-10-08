import type { LayoutChangeEvent } from "react-native";
import type { CallParticipantView, CameraFacing } from "@/components/calls/stage/types";
import { useState } from "react";
import { ScrollView, View } from "react-native";
import { ParticipantTile } from "@/components/calls/stage/ParticipantTile";
import { displayName } from "@/components/calls/stage/participantView";

const GAP = 6;
const SCROLLING_ROWS = 3;
const FULL_GRID = 4;

interface Area {
  width: number;
  height: number;
}

const gridShape = (count: number) => {
  if (count <= 2) return { columns: 1, rows: Math.max(count, 1) };
  if (count <= FULL_GRID) return { columns: 2, rows: 2 };

  return { columns: 2, rows: SCROLLING_ROWS };
};

const span = (total: number, parts: number) => (total - GAP * (parts - 1)) / parts;

export interface StageGridProps {
  participants: readonly CallParticipantView[];
  names: ReadonlyMap<string, string>;
  facing: CameraFacing;
}

export const StageGrid = ({ participants, names, facing }: StageGridProps) => {
  const [area, setArea] = useState<Area | null>(null);
  const { columns, rows } = gridShape(participants.length);

  const measure = ({ nativeEvent }: LayoutChangeEvent) =>
    setArea({ width: nativeEvent.layout.width, height: nativeEvent.layout.height });

  return (
    <View className="flex-1" onLayout={measure}>
      {area === null ? null : (
        <ScrollView
          scrollEnabled={participants.length > FULL_GRID}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{
            columnGap: GAP,
            flexDirection: "row",
            flexWrap: "wrap",
            justifyContent: "center",
            rowGap: GAP,
          }}
        >
          {participants.map((participant) => (
            <ParticipantTile
              key={participant.identity}
              participant={participant}
              name={displayName(participant, names)}
              mirror={participant.isLocal && facing === "user"}
              size="grid"
              style={{ height: span(area.height, rows), width: span(area.width, columns) }}
            />
          ))}
        </ScrollView>
      )}
    </View>
  );
};
