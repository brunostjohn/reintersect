import { defineConfig, minimal2023Preset } from "@vite-pwa/assets-generator/config";

export default defineConfig({
  headLinkOptions: {
    preset: "2023",
  },
  preset: {
    ...minimal2023Preset,
    // The generator defaults to sharp's quality: 60, which palette-quantizes
    // output to 256 colors and dithers the icon's gradient. palette: false
    // overrides the implied quantization and keeps truecolor output.
    png: {
      compressionLevel: 9,
      palette: false,
    },
    // app-icon.png is full-bleed brand purple, so no padding anywhere; the
    // background values only backstop stray transparency in resized output.
    transparent: {
      sizes: [64, 192, 512],
      favicons: [[48, "favicon.ico"]],
      padding: 0,
    },
    maskable: {
      sizes: [512],
      padding: 0,
      resizeOptions: { fit: "contain", background: "#9068F7" },
    },
    apple: {
      sizes: [180],
      padding: 0,
      resizeOptions: { fit: "contain", background: "#9068F7" },
    },
  },
  images: ["app-icon.png"],
});
