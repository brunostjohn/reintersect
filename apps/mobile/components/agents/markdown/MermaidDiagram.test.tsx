/// <reference types="jest" />

import { act, fireEvent, render } from "@testing-library/react-native";
import { MermaidDiagram } from "./MermaidDiagram";
import { mermaidDocument } from "./mermaidDocument";

jest.mock("./MarkdownCodeBlock", () => ({
  MarkdownCodeBlock: ({ code }: { code: string }) => {
    const { Text } = require("react-native");
    return <Text testID="mermaidFallback">{code}</Text>;
  },
}));
jest.mock("@/hooks/useTheme", () => ({ useResolvedScheme: () => "dark" }));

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
