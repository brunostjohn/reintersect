import type { RefObject } from "react";
import type { View } from "react-native";
import { Array } from "effect";
import { useCallback, useRef, useState } from "react";
import { useReducedMotion } from "react-native-reanimated";

const DROP_DISTANCE_PX = 28;

export interface EmojiDrop {
  readonly key: string;
  readonly emoji: string;
  readonly fromX: number;
  readonly fromY: number;
  readonly dx: number;
  readonly dy: number;
}

export interface DropRequest {
  readonly emoji: string;
  readonly pageX: number;
  readonly pageY: number;
  readonly fraction: number;
}

interface EmojiDropsOptions {
  readonly columnRef: RefObject<View | null>;
  readonly trackRef: RefObject<View | null>;
}

export const useEmojiDrops = ({ columnRef, trackRef }: EmojiDropsOptions) => {
  const reduceMotion = useReducedMotion();
  const count = useRef(0);
  const [drops, setDrops] = useState<ReadonlyArray<EmojiDrop>>([]);
  const remove = useCallback(
    (key: string) => setDrops((current) => Array.filter(current, (entry) => entry.key !== key)),
    [],
  );

  const drop = ({ emoji, pageX, pageY, fraction }: DropRequest) => {
    const column = columnRef.current;

    if (reduceMotion || column === null) return;

    column.measureInWindow((columnX, columnY) => {
      const key = `drop:${count.current}`;
      const add = (dx: number, dy: number) =>
        setDrops((current) => [
          ...current,
          { key, emoji, fromX: pageX - columnX, fromY: pageY - columnY, dx, dy },
        ]);

      count.current += 1;

      const track = trackRef.current;
      if (track === null) {
        add(0, DROP_DISTANCE_PX);
        return;
      }

      track.measureInWindow((trackX, trackY, trackWidth, trackHeight) =>
        add(trackX + fraction * trackWidth - pageX, trackY + trackHeight / 2 - pageY),
      );
    });
  };

  return { drops, drop, remove };
};
