import autoprefixer from "autoprefixer";
import tailwindcss from "tailwindcss";

const LAYERCHART_SOURCE = /node_modules[/\\].*layerchart/;

const unwrapLayerchartLayers = {
  postcssPlugin: "unwrap-layerchart-layers",
  Once(root) {
    if (!LAYERCHART_SOURCE.test(root.source?.input?.file ?? "")) return;

    root.walkAtRules("layer", (rule) => {
      rule.replaceWith(rule.nodes ?? []);
    });
  },
};

export default {
  plugins: [unwrapLayerchartLayers, tailwindcss(), autoprefixer()],
};
