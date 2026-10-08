import type { ImageProps } from "expo-image";
import { Image } from "expo-image";

export const RemoteImage = (props: ImageProps) => <Image cachePolicy="memory-disk" {...props} />;
