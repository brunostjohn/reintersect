/// <reference types="jest" />

import type { ImageRef } from "expo-image";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { MermaidDiagram } from "./MermaidDiagram";
import { rememberMermaid, rememberMermaidRaster } from "./mermaidCache";
import { mermaidDocument } from "./mermaidDocument";

jest.mock("./MarkdownCodeBlock", () => ({
  MarkdownCodeBlock: ({ code }: { code: string }) => {
    const { Text } = require("react-native");
    return <Text testID="mermaidFallback">{code}</Text>;
  },
}));
jest.mock("@/hooks/useTheme", () => ({ useResolvedScheme: () => "dark" }));
jest.mock("expo-image", () => ({
  Image: Object.assign(
    ({ testID }: { testID?: string }) => {
      const { View } = require("react-native");
      return <View testID={testID} />;
    },
    { loadAsync: jest.fn(async () => ({ width: 900, height: 540, scale: 1 })) },
  ),
}));

const message = (data: object) => ({ nativeEvent: { data: JSON.stringify(data) } });

it("sizes the diagram to the height the page reports", () => {
  const screen = render(<MermaidDiagram code="flowchart TD; A-->B" />);
  fireEvent(screen.getByTestId("webview"), "message", message({ type: "size", height: 240 }));
  expect(screen.getByTestId("webview").props.style).toMatchObject({ height: 240, opacity: 1 });
});

it("falls back to the code block when mermaid cannot render", () => {
  const screen = render(<MermaidDiagram code="not a diagram" />);
  act(() => {
    fireEvent(screen.getByTestId("webview"), "message", message({ type: "error" }));
  });
  expect(screen.getByTestId("mermaidFallback").props.children).toBe("not a diagram");
});

it("embeds the source as data so markup in the diagram cannot close the script", () => {
  const html = mermaidDocument('A["</script><script>alert(1)</script>"]', "light");
  expect(html).not.toContain("</script><script>alert(1)");
});

it("redraws a diagram it has already rendered at its height without loading mermaid again", () => {
  const code = "sequenceDiagram; A->>B: hi";
  const first = render(<MermaidDiagram code={code} />);
  act(() => {
    fireEvent(
      first.getByTestId("webview"),
      "message",
      message({ type: "rendered", scheme: "dark", svg: "<svg></svg>", height: 180 }),
    );
  });
  first.unmount();

  const second = render(<MermaidDiagram code={code} />);
  const webview = second.getByTestId("webview");

  expect(webview.props.style).toMatchObject({ height: 180, opacity: 1 });
  expect(webview.props.source.html).not.toContain("<script src=");
  expect(webview.props.source.html).toContain("\\u003csvg>\\u003c/svg>");
});

it("swaps the page for its raster snapshot and paints the snapshot on the next mount's first frame", async () => {
  const code = "flowchart LR; Raster-->Hit";
  const first = render(<MermaidDiagram code={code} />);

  act(() => {
    fireEvent(
      first.getByTestId("webview"),
      "message",
      message({ type: "rendered", scheme: "dark", svg: "<svg></svg>", height: 180 }),
    );
    fireEvent(
      first.getByTestId("webview"),
      "message",
      message({
        type: "raster",
        scheme: "dark",
        png: "data:image/png;base64,AA",
        width: 300,
        height: 180,
      }),
    );
  });

  await waitFor(() => expect(first.getByTestId("mermaidRaster")).toBeTruthy());
  expect(first.queryByTestId("webview")).toBeNull();
  first.unmount();

  const second = render(<MermaidDiagram code={code} />);

  expect(second.getByTestId("mermaidRaster").props).toBeDefined();
  expect(second.queryByTestId("webview")).toBeNull();
});

it("mounts the page when the only snapshot was drawn for the other scheme", () => {
  const code = "flowchart LR; Raster-->Miss";

  rememberMermaid({ code, scheme: "light", svg: "<svg></svg>", height: 150 });
  rememberMermaidRaster({
    code,
    scheme: "light",
    raster: {
      image: { width: 900, height: 450, scale: 1 } as unknown as ImageRef,
      width: 300,
      height: 150,
      pixels: 405_000,
    },
  });

  const screen = render(<MermaidDiagram code={code} />);

  expect(screen.queryByTestId("mermaidRaster")).toBeNull();
  expect(screen.getByTestId("webview").props.style).toMatchObject({ height: 150, opacity: 0 });
});
