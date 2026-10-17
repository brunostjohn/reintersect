import type { WebViewMessageEvent } from "react-native-webview";
import type { MermaidMessage, MermaidScheme } from "./mermaidDocument";
import type { HeldMermaidRaster, MermaidRaster } from "./types";
import { useEffect, useMemo, useRef, useState } from "react";
import { View } from "react-native";
import { WebView } from "react-native-webview";
import { MermaidRasterImage } from "./MermaidRasterImage";
import { knownMermaidHeight, peekMermaid, rememberMermaid } from "./mermaidCache";
import { mermaidDocument, mermaidSnapshotDocument, redrawMermaidScript } from "./mermaidDocument";
import { captureMermaidRaster } from "./mermaidRaster";

const RENDER_TIMEOUT_MS = 12_000;
const PLACEHOLDER_HEIGHT = 160;

const BEHIND_COVER = { position: "absolute", top: 0, left: 0, right: 0 } as const;

const ORIGINS = ["about:blank", "https://cdn.jsdelivr.net"];

const parseMessage = (event: WebViewMessageEvent): MermaidMessage | undefined => {
  try {
    return JSON.parse(event.nativeEvent.data) as MermaidMessage;
  } catch {
    return undefined;
  }
};

interface MermaidWebViewProps {
  code: string;
  scheme: MermaidScheme;
  cover: MermaidRaster | undefined;
  onRaster: (held: HeldMermaidRaster) => void;
  onFailed: () => void;
}

export const MermaidWebView = ({
  code,
  scheme,
  cover,
  onRaster,
  onFailed,
}: MermaidWebViewProps) => {
  const webView = useRef<WebView>(null);
  const [initialScheme] = useState(scheme);
  const [snapshot] = useState(() => peekMermaid(code, initialScheme));
  const [placeholder] = useState(() => knownMermaidHeight(code) ?? PLACEHOLDER_HEIGHT);
  const [height, setHeight] = useState(snapshot?.height);
  const [painted, setPainted] = useState(snapshot !== undefined);
  const html = useMemo(
    () =>
      snapshot === undefined
        ? mermaidDocument(code, initialScheme)
        : mermaidSnapshotDocument({ code, svg: snapshot.svg, scheme: initialScheme }),
    [code, initialScheme, snapshot],
  );
  const shownCover = painted ? undefined : cover;

  useEffect(() => {
    webView.current?.injectJavaScript(redrawMermaidScript(scheme));
  }, [scheme]);

  useEffect(() => {
    if (height !== undefined) return;
    const timeout = setTimeout(onFailed, RENDER_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [height, onFailed]);

  const show = (next: number) => {
    if (next <= 0) return;
    setHeight(next);
    setPainted(true);
  };

  const receive = (message: MermaidMessage) => {
    switch (message.type) {
      case "error":
        onFailed();
        return;
      case "rendered":
        if (message.height > 0) {
          rememberMermaid({
            code,
            scheme: message.scheme,
            svg: message.svg,
            height: message.height,
          });
        }
        show(message.height);
        return;
      case "size":
        show(message.height);
        return;
      case "raster": {
        const { scheme: rasterScheme, png, width, height: rasterHeight } = message;

        captureMermaidRaster(
          { code, scheme: rasterScheme, png, width, height: rasterHeight },
          (raster) => onRaster({ scheme: rasterScheme, raster }),
        );
        return;
      }
    }
  };

  const frameStyle = {
    height: height ?? cover?.height ?? placeholder,
    backgroundColor: "transparent",
    opacity: painted ? 1 : 0,
  };

  return (
    <View>
      {shownCover === undefined ? null : <MermaidRasterImage raster={shownCover} />}
      <WebView
        ref={webView}
        source={{ html }}
        originWhitelist={ORIGINS}
        onShouldStartLoadWithRequest={(request) => request.url === "about:blank"}
        onMessage={(event) => {
          const message = parseMessage(event);
          if (message !== undefined) receive(message);
        }}
        onError={onFailed}
        bounces={false}
        showsHorizontalScrollIndicator={false}
        showsVerticalScrollIndicator={false}
        javaScriptEnabled
        allowsLinkPreview={false}
        dataDetectorTypes="none"
        style={shownCover === undefined ? frameStyle : [frameStyle, BEHIND_COVER]}
        containerStyle={{ backgroundColor: "transparent" }}
      />
    </View>
  );
};
