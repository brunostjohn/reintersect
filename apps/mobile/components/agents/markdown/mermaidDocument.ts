const MERMAID_SCRIPT = "https://cdn.jsdelivr.net/npm/mermaid@11.16.0/dist/mermaid.min.js";

const RASTER_PIXEL_CAP = 3_000_000;

const THEME_VARIABLES = {
  light: {
    darkMode: false,
    background: "#ffffff",
    primaryColor: "#f4f4f5",
    primaryTextColor: "#09090b",
    primaryBorderColor: "#d4d4d8",
    secondaryColor: "#fafafa",
    tertiaryColor: "#ffffff",
    lineColor: "#52525b",
    textColor: "#09090b",
    edgeLabelBackground: "#ffffff",
    clusterBkg: "#fafafa",
    clusterBorder: "#e4e4e7",
  },
  dark: {
    darkMode: true,
    background: "#09090b",
    primaryColor: "#27272a",
    primaryTextColor: "#fafafa",
    primaryBorderColor: "#3f3f46",
    secondaryColor: "#18181b",
    tertiaryColor: "#111113",
    lineColor: "#71717a",
    textColor: "#fafafa",
    edgeLabelBackground: "#09090b",
    clusterBkg: "#18181b",
    clusterBorder: "#3f3f46",
  },
} as const;

export type MermaidScheme = keyof typeof THEME_VARIABLES;

export type MermaidMessage =
  | { type: "size"; height: number }
  | { type: "rendered"; scheme: MermaidScheme; svg: string; height: number }
  | { type: "raster"; scheme: MermaidScheme; png: string; width: number; height: number }
  | { type: "error" };

interface MermaidSnapshotOptions {
  readonly code: string;
  readonly svg: string;
  readonly scheme: MermaidScheme;
}

const scriptJson = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c");

const documentShell = (scripts: string) => `<!doctype html>
<html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
<style>
html,body{margin:0;padding:0;background:transparent;}
body{font-family:ui-monospace,Menlo,monospace;-webkit-text-size-adjust:100%;overflow-x:auto;overflow-y:hidden;}
body::-webkit-scrollbar{display:none;}
#diagram{width:max-content;margin:0 auto;}
#diagram svg{display:block;max-width:none;height:auto;}
</style></head>
<body><div id="diagram"></div>
${scripts}</body></html>`;

const rasterScript = `const rasterize = (scheme) => {
  try {
    const svg = document.querySelector("#diagram svg");
    const width = svg ? Math.ceil(svg.getBoundingClientRect().width) : 0;
    const height = measured();
    if (!svg || width === 0 || height === 0) return;
    const copy = svg.cloneNode(true);
    copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    copy.setAttribute("width", String(width));
    copy.setAttribute("height", String(height));
    const markup = new XMLSerializer().serializeToString(copy);
    if (markup.includes("<foreignObject")) return;
    const scale = Math.min(window.devicePixelRatio || 1, Math.sqrt(${RASTER_PIXEL_CAP} / (width * height)));
    const image = new Image();
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
        post({ type: "raster", scheme, png: canvas.toDataURL("image/png"), width, height });
      } catch {}
    };
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(markup);
  } catch {}
};`;

const drawScript = (
  code: string,
) => `const post = (message) => window.ReactNativeWebView.postMessage(JSON.stringify(message));
const measured = () => {
  const svg = document.querySelector("#diagram svg");
  return svg ? Math.ceil(svg.getBoundingClientRect().height) : 0;
};
const report = () => {
  if (document.querySelector("#diagram svg")) post({ type: "size", height: measured() });
};
${rasterScript}
const themes = ${scriptJson(THEME_VARIABLES)};
const loadMermaid = () =>
  window.mermaid
    ? Promise.resolve()
    : new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = "${MERMAID_SCRIPT}";
        script.onload = resolve;
        script.onerror = reject;
        document.head.appendChild(script);
      });
window.drawDiagram = async (scheme) => {
  try {
    await loadMermaid();
    window.mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "base",
      htmlLabels: false,
      fontFamily: "ui-monospace, Menlo, monospace",
      flowchart: {
        useMaxWidth: false,
        curve: "basis",
        wrappingWidth: 136,
        nodeSpacing: 16,
        rankSpacing: 36,
        padding: 8,
        diagramPadding: 4,
      },
      sequence: {
        useMaxWidth: false,
        wrap: true,
        width: 100,
        height: 40,
        actorMargin: 8,
        boxMargin: 6,
        diagramMarginX: 4,
        diagramMarginY: 4,
        actorFontSize: 14,
        messageFontSize: 14,
        noteFontSize: 14,
      },
      themeVariables: { ...themes[scheme], fontSize: "14px" },
    });
    const { svg } = await window.mermaid.render("diagram-" + Date.now(), ${scriptJson(code)});
    document.getElementById("diagram").innerHTML = svg;
    post({ type: "rendered", scheme, svg, height: measured() });
  } catch {
    post({ type: "error" });
    return;
  }
  rasterize(scheme);
};
new ResizeObserver(report).observe(document.body);`;

export const mermaidDocument = (code: string, scheme: MermaidScheme) =>
  documentShell(`<script src="${MERMAID_SCRIPT}"></script>
<script>
${drawScript(code)}
window.drawDiagram(${scriptJson(scheme)});
</script>`);

export const mermaidSnapshotDocument = ({ code, svg, scheme }: MermaidSnapshotOptions) =>
  documentShell(`<script>
${drawScript(code)}
document.getElementById("diagram").innerHTML = ${scriptJson(svg)};
report();
rasterize(${scriptJson(scheme)});
</script>`);

export const redrawMermaidScript = (scheme: MermaidScheme) =>
  // i18n-ignore: injected WebView script
  `window.drawDiagram && window.drawDiagram(${scriptJson(scheme)}); true;`;
