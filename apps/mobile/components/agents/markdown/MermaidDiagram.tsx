import type { MermaidScheme } from "./mermaidDocument";
import type { HeldMermaidRaster } from "./types";
import { m } from "@reintersect/copy/messages";
import { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { useResolvedScheme } from "@/hooks/useTheme";
import { useRowOwnedState } from "@/lib/lists/listRowKey";
import { MarkdownCodeBlock } from "./MarkdownCodeBlock";
import { MermaidRasterImage } from "./MermaidRasterImage";
import { MermaidWebView } from "./MermaidWebView";
import { peekMermaid, touchMermaid } from "./mermaidCache";

const SETTLE_MS = 600;

const FRAME_STYLE = { borderCurve: "continuous" } as const;

const heldFromCache = (code: string, scheme: MermaidScheme) => {
  const raster = peekMermaid(code, scheme)?.raster;

  return raster === undefined ? undefined : { scheme, raster };
};

const RenderedDiagram = ({ code }: { code: string }) => {
  const scheme = useResolvedScheme();
  const [held, setHeld] = useState<HeldMermaidRaster | undefined>(() =>
    heldFromCache(code, scheme),
  );
  const [failed, setFailed] = useState(false);
  const fail = useCallback(() => setFailed(true), []);
  const raster = held?.scheme === scheme ? held.raster : peekMermaid(code, scheme)?.raster;

  useEffect(() => {
    touchMermaid(code, scheme);
  }, [code, scheme]);

  if (failed) return <MarkdownCodeBlock language="mermaid" code={code} />;

  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={m.mobile_agents_markdown_diagram()}
      className="overflow-hidden rounded-xl border border-border px-2 py-4"
      style={FRAME_STYLE}
    >
      {raster === undefined ? (
        <MermaidWebView
          code={code}
          scheme={scheme}
          cover={held?.raster}
          onRaster={setHeld}
          onFailed={fail}
        />
      ) : (
        <MermaidRasterImage raster={raster} />
      )}
    </View>
  );
};

export const MermaidDiagram = ({ code }: { code: string }) => {
  const [settled, setSettled] = useRowOwnedState(code);

  useEffect(() => {
    if (code === settled) return;
    const timeout = setTimeout(() => setSettled(code), SETTLE_MS);
    return () => clearTimeout(timeout);
  }, [code, settled, setSettled]);

  if (code !== settled) return <MarkdownCodeBlock language="mermaid" code={code} />;
  return <RenderedDiagram key={settled} code={settled} />;
};
