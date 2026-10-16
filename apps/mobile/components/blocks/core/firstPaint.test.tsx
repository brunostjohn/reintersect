/// <reference types="jest" />

import type { ReactNode } from "react";
import { TiptapContentProvider } from "@reintersect/tiptap/react-native";
import { render } from "@testing-library/react-native";
import { BlockUiTree } from "./BlockUiTree";

jest.mock("@sentry/react-native", () => ({
  ErrorBoundary: ({ children }: { children: unknown }) => children,
}));
jest.mock("@reintersect/ui-react-native", () => {
  const { createContext } = jest.requireActual<typeof import("react")>("react");
  const { Text, View } = require("react-native");
  const passthrough = ({ children }: { children?: ReactNode }) => children;

  return {
    ...jest.requireActual("@reintersect/ui-react-native/theme"),
    Text,
    TextClassContext: createContext<string | undefined>(undefined),
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    Tooltip: { Root: View, Trigger: passthrough, Content: passthrough },
  };
});
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: require("react-native").View },
  Easing: { linear: undefined },
  useAnimatedStyle: (updater: () => unknown) => updater(),
  useReducedMotion: () => true,
  useSharedValue: (value: unknown) => ({ get: () => value, set: () => undefined }),
  withRepeat: (value: unknown) => value,
  withTiming: (value: unknown) => value,
}));
jest.mock("lowlight", () => ({ common: {}, createLowlight: () => ({ registered: () => false }) }));
jest.mock("expo-image", () => ({ Image: () => null }));
jest.mock("expo-clipboard", () => ({ setStringAsync: () => Promise.resolve(true) }));
jest.mock("@/lib/toast", () => ({ showToast: () => undefined }));
jest.mock("@/lib/haptics", () => ({ haptics: { select: () => undefined, tap: () => undefined } }));
jest.mock("@/components/AvatarWrapper", () => ({ AvatarWrapper: () => null }));
jest.mock("@/components/Facehash", () => ({
  Facehash: () => null,
  facehashInitials: (name: string) => name.slice(0, 1),
}));
jest.mock("@/components/ImageLightbox", () => ({
  useImageLightbox: () => ({ open: () => undefined }),
}));
jest.mock("@/components/native/NativeSheet", () => ({
  NativeSheet: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@/components/menus/NativeDropdown", () => ({
  NativeDropdown: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@/components/blocks/actions", () => ({ actionNodes: {} }));
jest.mock("@/components/blocks/inputs", () => ({ inputNodes: {} }));

const text = (value: string) => ({ type: "text", text: value });

const uiText = (value: string) => ({ type: "uiText", content: [text(value)] });

const column = (value: string) => ({ type: "uiColumn", content: [uiText(value)] });

const BLOCK = {
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Runs" },
  content: [
    {
      type: "uiTable",
      attrs: {
        label: "Runs",
        columns: [
          { key: "name", label: "Name", kind: "text" },
          { key: "score", label: "Score", kind: "number" },
        ],
        rows: [
          { key: "r1", cells: { name: "Alpha", score: 1 } },
          { key: "r2", cells: { name: "Beta", score: 2 } },
        ],
      },
    },
    { type: "uiColumns", content: [column("Left"), column("Right")] },
  ],
};

const renderAt = (width: number) =>
  render(
    <TiptapContentProvider onOpenLink={() => undefined}>
      <BlockUiTree
        tree={BLOCK}
        standalone
        width={width}
        frame={{ bare: false, fromDevInstall: false }}
      />
    </TiptapContentProvider>,
  );

describe("first paint", () => {
  it("stacks tables into cards and columns into one track for a 360-wide host", () => {
    const screen = renderAt(360);

    expect(screen.getAllByText("Score")).toHaveLength(2);
    expect(screen.getByTestId("blockColumns-1")).toBeTruthy();
  });

  it("lays out a table grid and side-by-side columns for a 700-wide host", () => {
    const screen = renderAt(700);

    expect(screen.getAllByText("Score")).toHaveLength(1);
    expect(screen.getByTestId("blockColumns-2")).toBeTruthy();
  });
});
