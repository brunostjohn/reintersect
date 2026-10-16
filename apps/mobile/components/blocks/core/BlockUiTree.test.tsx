/// <reference types="jest" />

import type { ReactNode } from "react";
import { render } from "@testing-library/react-native";
import { Text } from "react-native";
import { BlockUiTree } from "./BlockUiTree";

interface MockNodeProps {
  node: { type: string; text?: string; content?: unknown[] };
  children?: ReactNode;
}

jest.mock("@sentry/react-native", () => {
  const { Component } = jest.requireActual<typeof import("react")>("react");

  // biome-ignore lint/style/useReactFunctionComponents: React error boundaries are class components
  class ErrorBoundary extends Component<
    { fallback: () => ReactNode; children: ReactNode },
    { failed: boolean }
  > {
    state = { failed: false };

    static getDerivedStateFromError() {
      return { failed: true };
    }

    render() {
      return this.state.failed ? this.props.fallback() : this.props.children;
    }
  }

  return { ErrorBoundary };
});

jest.mock("@reintersect/tiptap/react-native", () => {
  const passthrough = ({ children }: { children?: ReactNode }) => children;

  return {
    TextNode: ({ node }: MockNodeProps) => node.text,
    UnhandledNode: ({ node, children }: MockNodeProps) => (node.content?.length ? children : null),
    BlockquoteNode: passthrough,
    BulletListNode: passthrough,
    CodeBlockNode: passthrough,
    EmojiNode: () => null,
    HardBreakNode: () => "\n",
    HeadingNode: passthrough,
    ListItemNode: passthrough,
    MentionNode: () => null,
    OrderedListNode: passthrough,
    ParagraphNode: passthrough,
    BoldMark: passthrough,
    CodeMark: passthrough,
    ItalicMark: passthrough,
    LinkMark: passthrough,
    StrikeMark: passthrough,
  };
});

jest.mock("@/components/blocks/layout", () => ({ layoutNodes: {} }));
jest.mock("@/components/blocks/text", () => ({ textNodes: {} }));
jest.mock("@/components/blocks/data", () => ({ dataNodes: {} }));
jest.mock("@/components/blocks/actions", () => ({ actionNodes: {} }));
jest.mock("@/components/blocks/inputs", () => ({ inputNodes: {} }));

jest.mock("@/components/blocks/frame", () => {
  const { Text: MockText, View } = require("react-native");
  const { useBlockFrame, useBlockSession } = require("./context");

  const Root = ({ children }: MockNodeProps) => {
    const session = useBlockSession();
    const frame = useBlockFrame();

    return (
      <View>
        <MockText>{`${session.mode.kind}:${frame.bare ? "bare" : "framed"}`}</MockText>
        {children}
      </View>
    );
  };

  return {
    frameNodes: {
      uiBlock: Root,
      uiText: ({ children }: MockNodeProps) => <MockText>{children}</MockText>,
      uiChoiceGroup: ({ children }: MockNodeProps) => <View testID="choices">{children}</View>,
      uiCallout: () => {
        throw new Error("renderer crashed");
      },
    },
  };
});

const uiText = (text: string) => ({ type: "uiText", content: [{ type: "text", text }] });

const tree = (...content: unknown[]) => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Deploy" },
  content,
});

describe("BlockUiTree", () => {
  it("renders supported nodes and drops unknown ones and parent-owned children", () => {
    const screen = render(
      <BlockUiTree
        tree={tree(
          uiText("Shipped"),
          { type: "uiNotInTheCatalog", content: [uiText("Hidden")] },
          {
            type: "uiChoiceGroup",
            attrs: { input: "slot", label: "When", scope: "shared", results: "none" },
            content: [{ type: "uiChoice", attrs: { value: "monday", label: "Monday" } }],
          },
        )}
        fallback={<Text>fallback</Text>}
      />,
    );

    expect(screen.getByText("Shipped")).toBeTruthy();
    expect(screen.queryByText("Hidden")).toBeNull();
    expect(screen.queryByText("Monday")).toBeNull();
    expect(screen.getByTestId("choices")).toBeTruthy();
    expect(screen.queryByText("fallback")).toBeNull();
  });

  it("shows the fallback for a tree with no supported content", () => {
    const screen = render(
      <BlockUiTree tree={tree({ type: "uiNotInTheCatalog" })} fallback={<Text>fallback</Text>} />,
    );

    expect(screen.getByText("fallback")).toBeTruthy();
  });

  it("shows the fallback when a renderer crashes", () => {
    const error = jest.spyOn(console, "error").mockImplementation(() => undefined);
    const screen = render(
      <BlockUiTree
        tree={tree(uiText("Shipped"), { type: "uiCallout", content: [uiText("Boom")] })}
        fallback={<Text>fallback</Text>}
      />,
    );

    expect(screen.getByText("fallback")).toBeTruthy();
    expect(screen.queryByText("Shipped")).toBeNull();
    error.mockRestore();
  });

  it("renders a standalone tree static and bare by default", () => {
    const screen = render(<BlockUiTree tree={tree(uiText("Shipped"))} standalone />);

    expect(screen.getByText("static:bare")).toBeTruthy();
  });
});
