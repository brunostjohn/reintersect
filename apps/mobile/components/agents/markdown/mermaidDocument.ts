const MERMAID_SCRIPT = "https://cdn.jsdelivr.net/npm/mermaid@11.16.0/dist/mermaid.min.js";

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

export type MermaidMessage = { type: "size"; height: number } | { type: "error" };

const scriptJson = (value: unknown) => JSON.stringify(value).replaceAll("<", "\\u003c");

export const mermaidDocument = (code: string, scheme: MermaidScheme) => `<!doctype html>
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
<script src="${MERMAID_SCRIPT}"></script>
<script>
const post = (message) => window.ReactNativeWebView.postMessage(JSON.stringify(message));
const report = () => {
  const svg = document.querySelector("#diagram svg");
  if (svg) post({ type: "size", height: Math.ceil(svg.getBoundingClientRect().height) });
};
const themes = ${scriptJson(THEME_VARIABLES)};
window.drawDiagram = async (scheme) => {
  if (!window.mermaid) return post({ type: "error" });
  try {
    window.mermaid.initialize({
      startOnLoad: false,
      securityLevel: "strict",
      theme: "base",
      fontFamily: "ui-monospace, Menlo, monospace",
      flowchart: {
        useMaxWidth: false,
        htmlLabels: true,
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
    report();
  } catch {
    post({ type: "error" });
  }
};
new ResizeObserver(report).observe(document.body);
window.drawDiagram(${scriptJson(scheme)});
</script></body></html>`;

export const redrawMermaidScript = (scheme: MermaidScheme) =>
  // i18n-ignore: injected WebView script
  `window.drawDiagram && window.drawDiagram(${scriptJson(scheme)}); true;`;
