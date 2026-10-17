import type { MermaidRaster } from "./types";
import { Image } from "expo-image";
import { ScrollView } from "react-native";

const CENTERED = { flexGrow: 1, justifyContent: "center" } as const;

export const MermaidRasterImage = ({ raster }: { raster: MermaidRaster }) => (
  <ScrollView
    horizontal
    bounces={false}
    showsHorizontalScrollIndicator={false}
    style={{ height: raster.height }}
    contentContainerStyle={CENTERED}
  >
    <Image
      testID="mermaidRaster"
      source={raster.image}
      contentFit="fill"
      style={{ width: raster.width, height: raster.height }}
    />
  </ScrollView>
);
