import { RemoteImage } from "@reintersect/ui-react-native";
import { useState } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { circleBannerSource } from "@/components/circles/circleBanner";
import { useAuthHeaders } from "@/hooks/useAuthHeaders";

const STRIP_ASPECT = 44 / 9;

export const CircleBannerPlaceholder = () => (
  <View className="w-full shrink-0 bg-muted/60" style={{ aspectRatio: STRIP_ASPECT }} />
);

export interface CircleBannerStripProps {
  slug: string;
  image: string | null;
  imageTransformedAt: number | null;
}

export const CircleBannerStrip = ({ slug, image, imageTransformedAt }: CircleBannerStripProps) => {
  const headers = useAuthHeaders();
  const { width } = useWindowDimensions();
  const [failedVariant, setFailedVariant] = useState<string | null>(null);
  const [failedOriginal, setFailedOriginal] = useState<string | null>(null);

  if (image === null || failedOriginal === image) return <CircleBannerPlaceholder />;

  const variant = imageTransformedAt !== null && failedVariant !== image;

  return (
    <View
      className="w-full shrink-0 overflow-hidden bg-muted/60"
      style={{ aspectRatio: STRIP_ASPECT }}
    >
      <RemoteImage
        source={circleBannerSource({
          headers,
          image,
          imageTransformedAt: variant ? imageTransformedAt : null,
          slug,
          width,
        })}
        contentFit="cover"
        transition={150}
        style={StyleSheet.absoluteFill}
        accessibilityIgnoresInvertColors
        onError={() => (variant ? setFailedVariant(image) : setFailedOriginal(image))}
      />
    </View>
  );
};
