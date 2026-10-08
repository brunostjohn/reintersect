import type { WebViewMessageEvent } from "react-native-webview";
import type { MermaidMessage } from "./mermaidDocument";
import { m } from "@reintersect/copy/messages";
import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";
import { useResolvedScheme } from "@/hooks/useTheme";
import { MarkdownCodeBlock } from "./MarkdownCodeBlock";
import { mermaidDocument, redrawMermaidScript } from "./mermaidDocument";

const RENDER_TIMEOUT_MS = 12_000;
const SETTLE_MS = 600;
const PLACEHOLDER_HEIGHT = 160;

type DiagramState = { kind: "loading" } | { kind: "ready"; height: number } | { kind: "failed" };

const parseMessage = (event: WebViewMessageEvent): MermaidMessage | undefined => {
  try {
    return JSON.parse(event.nativeEvent.data) as MermaidMessage;
  } catch {
    return undefined;
  }
};

const RenderedDiagram = ({ code }: { code: string }) => {
  const scheme = useResolvedScheme();
  const webView = useRef<WebView>(null);
  const [initialScheme] = useState(scheme);
  const [state, setState] = useState<DiagramState>({ kind: "loading" });
  const html = useMemo(() => mermaidDocument(code, initialScheme), [code, initialScheme]);

  useEffect(() => {
    webView.current?.injectJavaScript(redrawMermaidScript(scheme));
  }, [scheme]);

  useEffect(() => {
    if (state.kind !== "loading") return;
    const timeout = setTimeout(() => setState({ kind: "failed" }), RENDER_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [state.kind]);

  if (state.kind === "failed") return <MarkdownCodeBlock language="mermaid" code={code} />;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={m.mobile_agents_markdown_diagram()}
      className="overflow-hidden rounded-xl border border-border px-2 py-4"
      style={{ borderCurve: "continuous" }}
    >
      <WebView
        ref={webView}
        source={{ html }}
        originWhitelist={["about:blank", "https://cdn.jsdelivr.net"]}
        onShouldStartLoadWithRequest={(request) => request.url === "about:blank"}
        onMessage={(event) => {
          const message = parseMessage(event);
          if (message?.type === "error") setState({ kind: "failed" });
          if (message?.type === "size" && message.height > 0)
            setState({ kind: "ready", height: message.height });
        }}
        onError={() => setState({ kind: "failed" })}
        bounces={false}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        javaScriptEnabled
        allowsLinkPreview={false}
        dataDetectorTypes="none"
        style={{
          height: state.kind === "ready" ? state.height : PLACEHOLDER_HEIGHT,
          backgroundColor: "transparent",
          opacity: state.kind === "ready" ? 1 : 0,
        }}
        containerStyle={{ backgroundColor: "transparent" }}
      />
    </View>
  );
};

export const MermaidDiagram = ({ code }: { code: string }) => {
  const [settled, setSettled] = useState(code);

  useEffect(() => {
    if (code === settled) return;
    const timeout = setTimeout(() => setSettled(code), SETTLE_MS);
    return () => clearTimeout(timeout);
  }, [code, settled]);

  if (code !== settled) return <MarkdownCodeBlock language="mermaid" code={code} />;
  return <RenderedDiagram key={settled} code={settled} />;
};
