import { Blobatar as StillBlobatar } from "@blobatar/react-native";
import { AnimatedBlobatar } from "@blobatar/react-native/animated";
import { DEFAULT_COLORS, getColor, stringHash } from "@reintersect/facehash/core";
import { View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";

const FACEHASH_INK = "#000000";

export const blobatarPalette = (id: string) => ({
  head: getColor(DEFAULT_COLORS, stringHash(id)),
  eye: FACEHASH_INK,
});

export interface BlobatarProps {
  id: string;
  size?: number;
  name?: string;
}

export const Blobatar = ({ id, size = 32, name }: BlobatarProps) => (
  <View className="overflow-hidden rounded-full" style={{ height: size, width: size }}>
    <StillBlobatar name={id} size={size} palette={blobatarPalette(id)} title={name} />
  </View>
);

export interface LiveBlobatarProps extends BlobatarProps {
  active: boolean;
}

export const LiveBlobatar = ({ id, size = 32, name, active }: LiveBlobatarProps) => {
  const reduceMotion = useReducedMotion();

  if (!active || reduceMotion) return <Blobatar id={id} size={size} name={name} />;

  return (
    <View className="overflow-hidden rounded-full" style={{ height: size, width: size }}>
      <AnimatedBlobatar name={id} size={size} palette={blobatarPalette(id)} title={name} animate />
    </View>
  );
};
