/// <reference types="jest" />

import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
import type { DispatchOutcome } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import type { ReactNode } from "react";
import type { BlockSession } from "@/components/blocks/core/types";
import {
  dispatchFailureText,
  formatBlockNumber,
  LIST_PREVIEW_LIMIT,
  LIST_PREVIEW_SIZE,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import { act, fireEvent, render, within } from "@testing-library/react-native";
import { Alert, Dimensions, PixelRatio, ScrollView, StyleSheet, Text } from "react-native";
import Svg, { Circle, Path, Polygon, Polyline, Rect, Text as SvgText } from "react-native-svg";
import { BlockUiContent } from "@/components/blocks/core/BlockUiTree";
import { BlockScope } from "@/components/blocks/core/context";
import { STATIC_SESSION } from "@/components/blocks/core/session";
import { IntegrationBlockStore } from "@/components/blocks/core/store";

const HIDDEN = { includeHiddenElements: true } as const;

const mockOpenLink = jest.fn();
const mockToast = jest.fn();
const mockLightbox = jest.fn();
const mockPressMention = jest.fn();
const mockRenderReferenceBlock = jest.fn((attrs: { provider: string }) => (
  <Text>{`block:${attrs.provider}`}</Text>
));
const mockRenderReferenceChip = jest.fn((attrs: { provider: string }) => (
  <Text>{`chip:${attrs.provider}`}</Text>
));

interface MockNodeProps {
  node: { text?: string };
  children?: ReactNode;
}

interface MockMenuItem {
  label: string;
  subtitle?: string;
  disabled?: boolean;
  destructive?: boolean;
  onPress?: () => void;
}

jest.mock("@sentry/react-native", () => ({
  ErrorBoundary: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@legendapp/list/react-native", () => {
  const { View } = require("react-native") as typeof import("react-native");

  return {
    LegendList: <Item,>({
      data,
      keyExtractor,
      renderItem,
    }: {
      data: ReadonlyArray<Item>;
      keyExtractor: (item: Item, index: number) => string;
      renderItem: (info: { item: Item; index: number }) => ReactNode;
    }) => (
      <View>
        {data.map((item, index) => (
          <View key={keyExtractor(item, index)}>{renderItem({ item, index })}</View>
        ))}
      </View>
    ),
  };
});
jest.mock("@reintersect/tiptap/react-native", () => {
  const passthrough = ({ children }: { children?: ReactNode }) => children;

  return {
    TextNode: ({ node }: MockNodeProps) => node.text,
    UnhandledNode: passthrough,
    BlockquoteNode: passthrough,
    BulletListNode: passthrough,
    CodeBlockNode: passthrough,
    EmojiNode: () => null,
    HardBreakNode: () => "\n",
    HeadingNode: passthrough,
    ListItemNode: passthrough,
    MentionNode: ({ node }: { node: { attrs: { text: string } } }) => {
      const { Text: MockText } = require("react-native");

      return (
        <MockText accessibilityRole="link" onPress={() => mockPressMention(node.attrs)}>
          {node.attrs.text}
        </MockText>
      );
    },
    mentionFallbackLabel: (attrs: { text?: string; id?: string }) => attrs.text ?? attrs.id ?? "",
    OrderedListNode: passthrough,
    ParagraphNode: passthrough,
    BoldMark: passthrough,
    CodeMark: passthrough,
    ItalicMark: passthrough,
    LinkMark: passthrough,
    StrikeMark: passthrough,
    UnderlineMark: passthrough,
    useTiptapContentOptions: () => ({
      assetBaseUrl: "https://api.test",
      assetHeaders: { Cookie: "session" },
      onPressMention: mockPressMention,
      renderReferenceBlock: mockRenderReferenceBlock,
      renderReferenceChip: mockRenderReferenceChip,
    }),
    ReferenceCard: () => null,
    ReferenceChip: () => null,
  };
});
jest.mock("@/components/blocks/frame", () => ({ frameNodes: {} }));
jest.mock("@/components/blocks/layout", () => ({ layoutNodes: {} }));
jest.mock("@/components/blocks/text", () => {
  const MentionStub = (props: NodeRendererProps) => {
    const { BlockMentionNode } = jest.requireActual("@/components/blocks/text/Mention");

    return <BlockMentionNode {...props} />;
  };

  return { textNodes: { mention: MentionStub } };
});
jest.mock("@/components/blocks/actions", () => ({ actionNodes: {} }));
jest.mock("@/components/blocks/inputs", () => ({ inputNodes: {} }));
jest.mock("@/components/blocks/core/useBlockOpenLink", () => ({
  useBlockOpenLink: () => mockOpenLink,
}));
jest.mock("@/components/blocks/core/BlockIcon", () => ({ BlockIcon: () => null }));
jest.mock("@/components/blocks/core/StatusIcon", () => ({ StatusIcon: () => null }));
jest.mock("@/components/native/Icon", () => ({
  Icon: ({ icon }: { icon: { displayName?: string } }) => {
    const { Text: MockText } = require("react-native");

    return <MockText testID={`icon-${icon.displayName}`} />;
  },
}));
jest.mock("@/components/AvatarWrapper", () => ({
  AvatarWrapper: ({ memberId }: { memberId: string }) => {
    const { View } = require("react-native");

    return <View testID={`avatar-${memberId}`} />;
  },
}));
jest.mock("@/components/Facehash", () => ({
  Facehash: ({ id }: { id: string }) => {
    const { View } = require("react-native");

    return <View testID={`facehash-${id}`} />;
  },
  facehashInitials: (name: string) => name.slice(0, 1),
}));
jest.mock("expo-image", () => ({
  Image: (props: Record<string, unknown>) => {
    const { View } = require("react-native");

    return <View testID="expo-image" {...props} />;
  },
}));
jest.mock("@/components/ImageLightbox", () => ({
  useImageLightbox: () => ({ open: mockLightbox }),
}));
jest.mock("@/components/native/NativeSheet", () => ({
  NativeSheet: ({
    visible,
    title,
    children,
  }: {
    visible: boolean;
    title: string;
    children: ReactNode;
  }) => {
    const { Text: MockText, View } = require("react-native");

    return visible ? (
      <View testID="native-sheet">
        <MockText>{title}</MockText>
        {children}
      </View>
    ) : null;
  },
}));
jest.mock("@/components/menus/NativeDropdown", () => ({
  NativeDropdown: ({ items, children }: { items: MockMenuItem[]; children: ReactNode }) => {
    const { Pressable, Text: MockText, View } = require("react-native");

    return (
      <View>
        {children}
        {items.map((item) => (
          <Pressable
            key={item.label}
            testID={`menu-item-${item.label}`}
            accessibilityState={{ disabled: item.disabled === true }}
            accessibilityHint={item.destructive ? "destructive" : undefined}
            disabled={item.disabled}
            onPress={item.onPress}
          >
            <MockText>{item.label}</MockText>
            {item.subtitle ? <MockText>{item.subtitle}</MockText> : null}
          </Pressable>
        ))}
      </View>
    );
  },
}));
jest.mock("@reintersect/ui-react-native", () => {
  const passthrough = ({ children }: { children?: ReactNode }) => children ?? null;

  return {
    Text: require("react-native").Text,
    TextClassContext: require("react").createContext(undefined),
    Tooltip: { Root: passthrough, Trigger: passthrough, Content: passthrough },
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
  };
});
jest.mock("@/hooks/useTheme", () => ({
  useTheme: () => ({
    background: "#ffffff",
    border: "#e4e4e7",
    destructive: "#e5484d",
    foreground: "#09090b",
    mutedForeground: "#71717a",
    info: "#2563eb",
    success: "#16a34a",
    warning: "#d97706",
    toneNeutralInk: "#5f5f66",
    toneInfoInk: "#1d5fb3",
    toneSuccessInk: "#1c7032",
    toneWarningInk: "#874f04",
    toneDangerInk: "#bd1e1e",
    blockChart1: "#171717",
    blockChart2: "#353535",
    blockChart3: "#505050",
    blockChart4: "#696969",
    blockChart5: "#808080",
  }),
}));
jest.mock("expo-clipboard", () => ({ setStringAsync: () => Promise.resolve(true) }));
jest.mock("@/lib/toast", () => ({ showToast: (...args: unknown[]) => mockToast(...args) }));

const sessionOf = (
  kind: "interactive" | "static",
  dispatch: BlockSession["dispatch"] = () => Promise.resolve({ status: "completed" }),
): BlockSession => ({
  ...STATIC_SESSION,
  mode: { kind },
  writable: kind === "interactive",
  block: { id: "block_1", revision: 1, final: false },
  dispatch,
});

const renderNodes = (content: ReadonlyArray<BlockUiNode>, session = STATIC_SESSION) =>
  render(
    <BlockScope
      session={session}
      store={new IntegrationBlockStore("block_1")}
      frame={{ bare: false, fromDevInstall: false }}
      audienceSlots={[]}
    >
      <BlockUiContent nodes={content} />
    </BlockScope>,
  );

const layoutAt = (screen: ReturnType<typeof render>, width: number) =>
  act(() => {
    for (const host of screen.UNSAFE_root.findAll(
      (element) => typeof element.type === "string" && typeof element.props.onLayout === "function",
    )) {
      host.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width, height: 40 } } });
    }
  });

const uiNode = (type: string, attrs: Record<string, unknown> = {}): BlockUiNode => ({
  type,
  attrs,
});

const container = (type: string, content: BlockUiNode[]): BlockUiNode => ({ type, content });

const text = (value: string): BlockUiNode => ({ type: "text", text: value });

const people = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ name: `Person ${index + 1}` }));

beforeEach(() => {
  jest.clearAllMocks();
});

describe("avatar stack", () => {
  it("folds people past five into a +N button that opens every name in a sheet", () => {
    const screen = renderNodes([
      uiNode("uiAvatarStack", { label: "Reviewers", people: people(8) }),
    ]);

    expect(screen.getAllByTestId(/^facehash-/)).toHaveLength(5);
    expect(screen.queryByTestId("native-sheet")).toBeNull();

    fireEvent.press(screen.getByRole("button", { name: "Show 3 more people" }));

    const sheet = within(screen.getByTestId("native-sheet"));

    expect(sheet.getAllByText("Reviewers").length).toBeGreaterThan(0);
    expect(sheet.getAllByTestId("avatarStackPerson")).toHaveLength(8);
    expect(sheet.getByText("Person 8")).toBeTruthy();
  });

  it("shows a sixth person instead of a +1", () => {
    const screen = renderNodes([uiNode("uiAvatarStack", { people: people(6) })]);

    expect(screen.getAllByTestId(/^facehash-/)).toHaveLength(6);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("opens a hidden person's link from the sheet", () => {
    const screen = renderNodes([
      uiNode("uiAvatarStack", {
        people: [...people(6), { name: "Grace", href: "https://example.com/grace" }],
      }),
    ]);

    fireEvent.press(screen.getByRole("button", { name: "Show 2 more people" }));
    fireEvent.press(screen.getByText("Grace"));

    expect(mockOpenLink).toHaveBeenCalledWith("https://example.com/grace");
  });
});

describe("image", () => {
  const image = (attrs: Record<string, unknown>) =>
    uiNode("uiImage", { assetId: "asset_1", alt: "Deploy graph", size: "full", ...attrs });

  afterEach(() => jest.restoreAllMocks());

  it.each([
    [1, 390, "full", 768],
    [3, 390, "full", 1536],
    [3, 1024, "full", 2560],
    [3, 390, "thumb", 320],
  ])("sizes %sx %s-point %s images to generated rungs", (density, width, size, expected) => {
    jest.spyOn(PixelRatio, "get").mockReturnValue(density);
    jest
      .spyOn(Dimensions, "get")
      .mockReturnValue({ width, height: 844, scale: density, fontScale: 1 });

    const screen = renderNodes([image({ aspect: "16:9", size })]);

    expect(screen.getByTestId("expo-image").props.source).toEqual({
      uri: `https://api.test/asset/image/asset_1?w=${expected}&f=webp`,
      headers: { Cookie: "session" },
    });
  });

  it("opens the authenticated asset in the lightbox", () => {
    const screen = renderNodes([image({ aspect: "16:9" })]);

    fireEvent.press(screen.getByLabelText(/Deploy graph/));

    expect(mockLightbox).toHaveBeenCalledWith({
      uri: "https://api.test/asset/image/asset_1?w=2560&f=webp",
      headers: { Cookie: "session" },
      alt: "Deploy graph",
    });
  });

  it("shows the alt text with a broken-image glyph when loading fails", () => {
    const screen = renderNodes([image({ aspect: "16:9" })]);

    fireEvent(screen.getByTestId("expo-image"), "error");

    expect(screen.queryByTestId("expo-image")).toBeNull();
    expect(screen.getByTestId("icon-ImageOff")).toBeTruthy();
    expect(screen.getByText("Deploy graph")).toBeTruthy();
  });

  it("clamps an extreme auto image to 3:1 with a 48px floor", () => {
    const screen = renderNodes([image({ aspect: "auto" })]);

    fireEvent(screen.getByTestId("expo-image"), "load", { source: { width: 4000, height: 40 } });

    const style = StyleSheet.flatten(screen.getByLabelText(/Deploy graph/).props.style);

    expect(style.aspectRatio).toBe(3);
    expect(style.minHeight).toBe(48);
  });

  it("reserves an auto image's ratio from its intrinsic size before it loads", () => {
    const screen = renderNodes([
      image({ aspect: "auto", assetId: "asset_wide", width: 1600, height: 900 }),
    ]);
    const style = StyleSheet.flatten(screen.getByLabelText(/Deploy graph/).props.style);

    expect(style.aspectRatio).toBeCloseTo(16 / 9);
  });

  it("remembers a loaded size so the next mount paints at its ratio", () => {
    const first = renderNodes([image({ aspect: "auto", assetId: "asset_seen" })]);

    fireEvent(first.getByTestId("expo-image"), "load", { source: { width: 1200, height: 600 } });
    first.unmount();

    const second = renderNodes([image({ aspect: "auto", assetId: "asset_seen" })]);
    const style = StyleSheet.flatten(second.getByLabelText(/Deploy graph/).props.style);

    expect(style.aspectRatio).toBe(2);
  });
});

describe("reference", () => {
  const url = "https://github.com/reintersect/reintersect/pull/1";

  it("routes chips and blocks through the host's reference renderers", () => {
    const screen = renderNodes([
      uiNode("uiReference", { url, display: "chip" }),
      uiNode("uiReference", { url, display: "block" }),
    ]);

    expect(screen.getByText("chip:github")).toBeTruthy();
    expect(screen.getByText("block:github")).toBeTruthy();
    expect(mockRenderReferenceChip).toHaveBeenCalledWith(expect.objectContaining({ url }));
  });

  it("renders the link display as a short url that opens the link", () => {
    const screen = renderNodes([
      uiNode("uiReference", { url: "https://example.com/changelog/", display: "link" }),
    ]);

    fireEvent.press(screen.getByText("example.com/changelog"));

    expect(mockOpenLink).toHaveBeenCalledWith("https://example.com/changelog/");
    expect(mockRenderReferenceChip).not.toHaveBeenCalled();
  });
});

describe("people and items", () => {
  it("opens a member's profile and an external person's link", () => {
    const screen = renderNodes([
      container("uiItemList", [
        container("uiItem", [
          container("uiItemTitle", [
            uiNode("uiPerson", { name: "Ada", memberId: "member_1" }),
            uiNode("uiPerson", { name: "Grace", href: "https://example.com/grace" }),
          ]),
        ]),
      ]),
    ]);

    fireEvent.press(screen.getByLabelText("Ada"));
    fireEvent.press(screen.getByLabelText("Grace"));

    expect(mockPressMention).toHaveBeenCalledWith({
      id: "member_1",
      itemType: "person",
      text: "Ada",
    });
    expect(mockOpenLink).toHaveBeenCalledWith("https://example.com/grace");
  });

  it("opens a linked item when its row is pressed and shows the link glyph", () => {
    const screen = renderNodes([
      container("uiItemList", [
        {
          ...uiNode("uiItem", { href: "https://linear.app/acme/issue/ENG-1" }),
          content: [
            container("uiItemTitle", [text("ENG-1 Checkout")]),
            container("uiItemDescription", [text("Payments")]),
          ],
        },
      ]),
    ]);

    fireEvent.press(screen.getByRole("link"));

    expect(mockOpenLink).toHaveBeenCalledWith("https://linear.app/acme/issue/ENG-1");
    expect(screen.queryByTestId("icon-ArrowUpRight")).toBeNull();
    expect(screen.getByTestId("icon-ArrowUpRight", HIDDEN)).toBeTruthy();
  });

  it("keeps a linked row's inline content inert so links never nest", () => {
    const screen = renderNodes([
      container("uiItemList", [
        {
          ...uiNode("uiItem", { href: "https://linear.app/acme/issue/ENG-2" }),
          content: [
            container("uiItemTitle", [
              text("Owner "),
              uiNode("uiPerson", { name: "Grace", href: "https://example.com/grace" }),
              text(" with "),
              uiNode("mention", { id: "member_9", text: "Ada", itemType: "person" }),
            ]),
          ],
        },
      ]),
    ]);

    expect(screen.getAllByRole("link")).toHaveLength(1);

    fireEvent.press(screen.getByText("Grace"));
    fireEvent.press(screen.getByText("Ada"));

    expect(mockOpenLink).toHaveBeenCalledTimes(2);
    expect(mockOpenLink).toHaveBeenNthCalledWith(1, "https://linear.app/acme/issue/ENG-2");
    expect(mockOpenLink).toHaveBeenNthCalledWith(2, "https://linear.app/acme/issue/ENG-2");
    expect(mockPressMention).not.toHaveBeenCalled();
  });

  it("keeps a mention tappable outside linked rows", () => {
    const screen = renderNodes([
      container("uiItemList", [
        container("uiItem", [
          container("uiItemTitle", [
            uiNode("mention", { id: "member_9", text: "Ada", itemType: "person" }),
          ]),
        ]),
      ]),
    ]);

    fireEvent.press(screen.getByRole("link", { name: "Ada" }));

    expect(mockPressMention).toHaveBeenCalledWith(
      expect.objectContaining({ id: "member_9", text: "Ada" }),
    );
  });

  it("speaks a status leading glyph by its state", () => {
    const screen = renderNodes([
      container("uiItemList", [
        container("uiItem", [
          container("uiItemLeading", [uiNode("uiStatus", { state: "failure" })]),
          container("uiItemTitle", [text("Deploy")]),
        ]),
      ]),
    ]);

    expect(screen.getByLabelText("Failed")).toBeTruthy();
  });
});

describe("callout", () => {
  it("prefixes its tone word for screen readers", () => {
    const screen = renderNodes([
      {
        ...uiNode("uiCallout", { tone: "warning", title: "Heads up" }),
        content: [container("uiText", [text("Rotate the key")])],
      },
    ]);

    expect(screen.getByLabelText("Warning")).toBeTruthy();
    expect(screen.getByText("Heads up")).toBeTruthy();
  });
});

describe("metrics", () => {
  const JOBS = { value: 18_402, unit: "jobs" };
  const metric = (label: string, attrs: Record<string, unknown> = JOBS) =>
    uiNode("uiMetric", { label, ...attrs });

  it("balances four tiles into two columns where three would fit", () => {
    const screen = renderNodes([
      container("uiMetrics", [metric("A"), metric("B"), metric("C"), metric("D")]),
    ]);

    layoutAt(screen, 420);

    expect(
      screen.getAllByTestId("metricTile").map((tile) => StyleSheet.flatten(tile.props.style).width),
    ).toEqual([206, 206, 206, 206]);
  });

  it("formats the numeric value with its unit and keeps the exact value spoken", () => {
    const screen = renderNodes([container("uiMetrics", [metric("Jobs")])]);

    expect(screen.getByText("18,402 jobs")).toBeTruthy();
    expect(screen.getByLabelText("18,402 jobs")).toBeTruthy();
  });

  it("derives the delta sign, glyph and spoken sentiment", () => {
    const screen = renderNodes([
      container("uiMetrics", [
        metric("Conversion", {
          value: 0.42,
          format: "percent",
          delta: { value: 0.08, percent: true, goodWhen: "up" },
        }),
      ]),
    ]);

    expect(screen.getByText("+8%")).toBeTruthy();
    expect(screen.getByLabelText("Up 8%, better")).toBeTruthy();
    expect(screen.queryByTestId("icon-ArrowUpRight")).toBeNull();
    expect(screen.getByTestId("icon-ArrowUpRight", HIDDEN)).toBeTruthy();
  });
});

describe("progress", () => {
  it("derives its text and speaks the percent", () => {
    const screen = renderNodes([
      uiNode("uiProgress", { label: "Checks", value: 3, max: 4, unit: "checks" }),
    ]);

    expect(screen.getByText("3 of 4 checks")).toBeTruthy();
    expect(screen.getByRole("progressbar").props.accessibilityValue).toEqual(
      expect.objectContaining({ now: 75, text: "3 of 4 checks, 75%" }),
    );
  });
});

describe("list previews", () => {
  const REPEATERS = [
    {
      list: "uiSteps",
      label: /^Step \d+$/,
      child: (index: number) => uiNode("uiStep", { label: `Step ${index}`, state: "neutral" }),
    },
    {
      list: "uiItemList",
      label: /^Item \d+$/,
      child: (index: number) =>
        container("uiItem", [container("uiItemTitle", [text(`Item ${index}`)])]),
    },
    {
      list: "uiFacts",
      label: /^Fact \d+$/,
      child: (index: number) => ({
        ...uiNode("uiFact", { label: `Fact ${index}` }),
        content: [text("Value")],
      }),
    },
  ] as const;

  const listOf = ({ list, child }: (typeof REPEATERS)[number], count: number) =>
    container(
      list,
      Array.from({ length: count }, (_, index) => child(index + 1)),
    );

  it.each(REPEATERS)("renders a short $list in full without a toggle", (repeater) => {
    const screen = renderNodes([listOf(repeater, LIST_PREVIEW_LIMIT)]);

    expect(screen.getAllByText(repeater.label)).toHaveLength(LIST_PREVIEW_LIMIT);
    expect(screen.queryByText(/^Show all/)).toBeNull();
  });

  it.each(REPEATERS)("shows the first slice of a long $list and toggles the rest", (repeater) => {
    const total = LIST_PREVIEW_LIMIT + 12;
    const screen = renderNodes([listOf(repeater, total)]);

    expect(screen.getAllByText(repeater.label)).toHaveLength(LIST_PREVIEW_SIZE);

    fireEvent.press(screen.getByText(`Show all ${total} items`));

    expect(screen.getAllByText(repeater.label)).toHaveLength(total);

    fireEvent.press(screen.getByText("Show fewer"));

    expect(screen.getAllByText(repeater.label)).toHaveLength(LIST_PREVIEW_SIZE);
  });

  it("separates meta items with a hidden middle dot", () => {
    const screen = renderNodes([
      container("uiMetaList", [
        container("uiMetaItem", [text("main")]),
        container("uiMetaItem", [text("3 files")]),
      ]),
    ]);

    expect(screen.getByText("main")).toBeTruthy();
    expect(screen.queryByText("·")).toBeNull();
    expect(screen.getByText("·", HIDDEN)).toBeTruthy();
  });
});

describe("chart", () => {
  const week = (name: string, values: ReadonlyArray<number>) => ({
    name,
    points: values.map((value, index) => ({ label: ["Mon", "Tue", "Wed", "Thu"][index], value })),
  });

  it("draws labelled bars with an accessible summary", () => {
    const screen = renderNodes([
      uiNode("uiChart", { kind: "bar", title: "Deploys", series: [week("Deploys", [3, 5, 2])] }),
    ]);

    layoutAt(screen, 320);

    expect(screen.UNSAFE_getAllByType(SvgText).map((label) => label.props.children)).toEqual([
      "3",
      "5",
      "2",
      "Mon",
      "Tue",
      "Wed",
    ]);
    expect(screen.getByLabelText("Deploys. Mon: 3. Tue: 5. Wed: 2")).toBeTruthy();
  });

  it("tells line series apart by dash and marker, not lightness alone", () => {
    const screen = renderNodes([
      uiNode("uiChart", {
        kind: "line",
        title: "Builds",
        series: [week("Passed", [9, 8, 7]), week("Failed", [1, 2, 0])],
      }),
    ]);

    layoutAt(screen, 320);

    const lines = screen.UNSAFE_getAllByType(Polyline);

    expect(lines).toHaveLength(2);
    expect(lines.map((line) => line.props.strokeDasharray)).toEqual([undefined, "6 4"]);
    expect(screen.UNSAFE_getAllByType(Circle).length).toBeGreaterThanOrEqual(3);
    expect(screen.UNSAFE_getAllByType(Rect).length).toBeGreaterThanOrEqual(3);
    expect(screen.getAllByText("Passed").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Failed").length).toBeGreaterThan(0);
  });

  it("fills the area under an area chart", () => {
    const screen = renderNodes([
      uiNode("uiChart", { kind: "area", title: "Load", series: [week("Load", [4, 6, 5])] }),
    ]);

    layoutAt(screen, 320);

    expect(screen.UNSAFE_getAllByType(Polygon).length).toBeGreaterThanOrEqual(1);
  });

  it("draws donut slices with value and share in the legend", () => {
    const screen = renderNodes([
      uiNode("uiChart", { kind: "donut", title: "Plans", series: [week("Plans", [40, 0, 60])] }),
    ]);

    layoutAt(screen, 320);

    expect(screen.UNSAFE_getAllByType(Path)).toHaveLength(2);
    expect(screen.getByText("60 · 60%")).toBeTruthy();
  });

  it("merges two or more tiny donut slices into Other", () => {
    const screen = renderNodes([
      uiNode("uiChart", { kind: "donut", title: "Plans", series: [week("Plans", [50, 48, 1, 1])] }),
    ]);

    layoutAt(screen, 320);

    expect(screen.getByText("Other")).toBeTruthy();
    expect(screen.UNSAFE_getAllByType(Path)).toHaveLength(3);
  });

  it("says when there are no values instead of drawing an empty plot", () => {
    const screen = renderNodes([
      uiNode("uiChart", { kind: "bar", title: "Deploys", series: [week("Deploys", [0, 0, 0])] }),
    ]);

    layoutAt(screen, 320);

    expect(screen.getByText("No values yet.")).toBeTruthy();
    expect(screen.UNSAFE_queryAllByType(Svg)).toHaveLength(0);
  });

  it("reveals the exact values in a data table", () => {
    const screen = renderNodes([
      uiNode("uiChart", {
        kind: "bar",
        title: "Revenue",
        format: "currency",
        currency: "USD",
        series: [week("Revenue", [18_400_000, 2, 3])],
      }),
    ]);

    expect(screen.queryByText("Label")).toBeNull();

    fireEvent.press(screen.getByRole("button", { name: "Show data" }));

    expect(screen.getByText("Label")).toBeTruthy();
    expect(
      screen.getByText(
        formatBlockNumber({
          value: 18_400_000,
          format: "currency",
          currency: "USD",
          density: "full",
          hydrated: true,
        }).exact,
      ),
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: "Hide data" })).toBeTruthy();
  });
});

const tableRows = (count: number, menu?: ReadonlyArray<Record<string, unknown>>) =>
  Array.from({ length: count }, (_, index) => ({
    key: `r${index}`,
    cells: { name: `Row ${String(count - index).padStart(2, "0")}`, score: index },
    ...(menu === undefined ? {} : { menu }),
  }));

const table = (rows: ReadonlyArray<Record<string, unknown>>) =>
  uiNode("uiTable", {
    label: "Runs",
    columns: [
      { key: "name", label: "Name", kind: "text", sortable: true },
      { key: "score", label: "Score", kind: "number", unit: "pts" },
    ],
    rows,
  });

const rowNames = (screen: ReturnType<typeof render>) =>
  screen.getAllByText(/^Row \d+$/).map((element) => element.props.children);

describe("table", () => {
  it("cycles a sortable column through ascending, descending and source order", () => {
    const screen = renderNodes([table(tableRows(3))]);
    const sort = screen.getByLabelText("Sort by Name");

    expect(rowNames(screen)).toEqual(["Row 03", "Row 02", "Row 01"]);
    fireEvent.press(sort);
    expect(rowNames(screen)).toEqual(["Row 01", "Row 02", "Row 03"]);
    fireEvent.press(sort);
    expect(rowNames(screen)).toEqual(["Row 03", "Row 02", "Row 01"]);
    fireEvent.press(sort);
    expect(rowNames(screen)).toEqual(["Row 03", "Row 02", "Row 01"]);
  });

  it("pages past ten rows and returns to the first page after sorting", () => {
    const screen = renderNodes([table(tableRows(12))]);

    expect(screen.getByText("12 rows")).toBeTruthy();
    expect(screen.getByText("Page 1 of 2")).toBeTruthy();
    expect(rowNames(screen)).toHaveLength(10);

    fireEvent.press(screen.getByLabelText("Next page"));

    expect(screen.getByText("Page 2 of 2")).toBeTruthy();
    expect(rowNames(screen)).toEqual(["Row 02", "Row 01"]);

    fireEvent.press(screen.getByLabelText("Sort by Name"));

    expect(screen.getByText("Page 1 of 2")).toBeTruthy();
    expect(rowNames(screen)[0]).toBe("Row 01");
  });

  it("says when there are no rows", () => {
    const screen = renderNodes([table([])]);

    expect(screen.getByText("No rows to show.")).toBeTruthy();
    expect(screen.queryByText(/Page/)).toBeNull();
  });

  it("stacks into cards below 400 and never scrolls sideways", () => {
    const screen = renderNodes([table(tableRows(2))], sessionOf("interactive"));

    layoutAt(screen, 360);

    expect(screen.UNSAFE_queryAllByType(ScrollView)).toHaveLength(0);
    expect(screen.getAllByTestId("tableCard")).toHaveLength(2);
    expect(screen.getAllByText("Score").length).toBe(2);
    expect(screen.getByText("1 pts")).toBeTruthy();
  });

  it("lays out columns from 400 without a horizontal scroller", () => {
    const screen = renderNodes([table(tableRows(2))]);

    layoutAt(screen, 480);

    expect(screen.UNSAFE_queryAllByType(ScrollView)).toHaveLength(0);
    expect(screen.getAllByText("Score")).toHaveLength(1);
  });

  it("pages stacked cards five at a time", () => {
    const screen = renderNodes([table(tableRows(12))]);

    layoutAt(screen, 360);

    expect(screen.getAllByTestId("tableCard")).toHaveLength(5);
    expect(screen.getByText("Page 1 of 3")).toBeTruthy();
  });

  it("sorts stacked cards from one compact Sort menu", () => {
    const screen = renderNodes([table(tableRows(3))]);

    layoutAt(screen, 360);

    expect(screen.queryByLabelText("Sort by Name")).toBeNull();
    expect(screen.getByLabelText("Sort")).toBeTruthy();
    expect(screen.queryByTestId("menu-item-Score")).toBeNull();

    fireEvent.press(screen.getByTestId("menu-item-Name"));

    expect(rowNames(screen)).toEqual(["Row 01", "Row 02", "Row 03"]);
    expect(screen.getByLabelText("Sorted by Name, ascending")).toBeTruthy();

    fireEvent.press(screen.getByTestId("menu-item-Name"));

    expect(rowNames(screen)).toEqual(["Row 03", "Row 02", "Row 01"]);
    expect(screen.getByLabelText("Sorted by Name, descending")).toBeTruthy();
  });

  it("shows no Sort menu on stacked cards without a sortable column", () => {
    const screen = renderNodes([
      uiNode("uiTable", {
        label: "Runs",
        columns: [{ key: "name", label: "Name", kind: "text" }],
        rows: tableRows(2),
      }),
    ]);

    layoutAt(screen, 360);

    expect(screen.queryByTestId("tableSortMenu")).toBeNull();
  });

  describe("row menu", () => {
    const menu = [
      {
        itemType: "action",
        label: "Cancel run",
        action: { ref: "a1" },
        intent: "destructive",
        confirm: { title: "Cancel this run?" },
      },
      { itemType: "link", label: "Open logs", href: "https://example.com/logs" },
    ];

    it("is hidden when the block is static", () => {
      const screen = renderNodes([table(tableRows(1, menu))]);

      expect(screen.queryByLabelText("Actions for Row 01")).toBeNull();
    });

    it("sits at the top-right of each stacked card", () => {
      const screen = renderNodes([table(tableRows(1, menu))], sessionOf("interactive"));

      layoutAt(screen, 360);

      const [card] = screen.getAllByTestId("tableCard");

      expect(within(card).getByLabelText("Actions for Row 01")).toBeTruthy();
      expect(within(card).getByText("Row 01")).toBeTruthy();
    });

    it("confirms with the item's label, dispatches and shows the notice inline", async () => {
      const alert = jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
      const dispatch = jest.fn<Promise<DispatchOutcome>, [string]>(() =>
        Promise.resolve({
          status: "completed",
          notice: { tone: "success", text: "Run cancelled" },
        }),
      );
      const screen = renderNodes([table(tableRows(1, menu))], sessionOf("interactive", dispatch));

      expect(screen.getByTestId("menu-item-Cancel run").props.accessibilityHint).toBe(
        "destructive",
      );
      fireEvent.press(screen.getByTestId("menu-item-Cancel run"));

      const [title, , buttons] = alert.mock.calls[0] ?? [];
      const confirm = buttons?.find((button) => button.style === "destructive");

      expect(title).toBe("Cancel this run?");
      expect(confirm?.text).toBe("Cancel run");
      expect(dispatch).not.toHaveBeenCalled();

      await act(async () => confirm?.onPress?.());

      expect(dispatch).toHaveBeenCalledWith("a1");
      expect(await screen.findByText("Run cancelled")).toBeTruthy();
      expect(mockToast).not.toHaveBeenCalled();
      alert.mockRestore();
    });

    it("shows the failure inline when the dispatch fails", async () => {
      const screen = renderNodes(
        [table(tableRows(1, [{ itemType: "action", label: "Retry", action: { ref: "a2" } }]))],
        sessionOf("interactive", () => Promise.resolve({ status: "failed", reason: "stale" })),
      );

      await act(async () => fireEvent.press(screen.getByTestId("menu-item-Retry")));

      expect(screen.getByText(dispatchFailureText("stale"))).toBeTruthy();
      expect(mockToast).not.toHaveBeenCalled();
    });

    it("opens link items", () => {
      const screen = renderNodes([table(tableRows(1, menu))], sessionOf("interactive"));

      fireEvent.press(within(screen.getByTestId("menu-item-Open logs")).getByText("Open logs"));

      expect(mockOpenLink).toHaveBeenCalledWith("https://example.com/logs");
    });
  });
});
