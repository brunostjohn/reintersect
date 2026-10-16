/// <reference types="jest" />

import type { ReactNode } from "react";
import { act, fireEvent, render, within } from "@testing-library/react-native";
import { Pressable, View } from "react-native";
import {
  BlockClamp,
  BlockLabel,
  BlockTooltip,
  LabelRevealContext,
  useLabelReveal,
} from "./BlockLabel";
import { BlockLiveContext } from "./live";
import { ShowMoreHostContext, useShowMoreHost } from "./ShowMore";
import { BlockWidthContext } from "./width";

const mockOpen = jest.fn();

jest.mock("@reintersect/ui-react-native", () => {
  const { createContext, forwardRef, useImperativeHandle } =
    jest.requireActual<typeof import("react")>("react");
  const { Text, View: MockView } = require("react-native");
  const Trigger = forwardRef(({ children }: { children: ReactNode }, ref) => {
    useImperativeHandle(ref, () => ({ open: mockOpen, close: () => undefined }));

    return children;
  });

  return {
    Text,
    TextClassContext: createContext<string | undefined>(undefined),
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    Tooltip: {
      Root: ({ children }: { children: ReactNode }) => (
        <MockView testID="tooltip">{children}</MockView>
      ),
      Trigger,
      Content: ({ children }: { children: ReactNode }) => (
        <MockView testID="tooltip-content">{children}</MockView>
      ),
    },
  };
});

const HIDDEN = { includeHiddenElements: true } as const;

const lines = (...texts: ReadonlyArray<string>) => ({
  nativeEvent: { lines: texts.map((text) => ({ text })) },
});

const layoutContent = (screen: ReturnType<typeof render>, height: number) =>
  act(() => {
    for (const host of screen.UNSAFE_root.findAll(
      (element) => typeof element.type === "string" && typeof element.props.onLayout === "function",
    )) {
      host.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 320, height } } });
    }
  });

const ForwardingParent = ({ children }: { children: ReactNode }) => {
  const { reveal, onLongPress } = useLabelReveal();

  return (
    <LabelRevealContext value={reveal}>
      <Pressable testID="parent" onLongPress={onLongPress}>
        {children}
      </Pressable>
    </LabelRevealContext>
  );
};

beforeEach(() => mockOpen.mockClear());

describe("BlockLabel", () => {
  it("clamps tooltip roles to two lines and adds no tooltip while the text fits", () => {
    const screen = render(<BlockLabel labelRole="chip" text="Deploying" />);
    const label = screen.getByText("Deploying");

    fireEvent(label, "textLayout", lines("Deploying"));

    expect(label.props.numberOfLines).toBe(2);
    expect(label.props.onLongPress).toBeUndefined();
    expect(screen.queryByTestId("tooltip", HIDDEN)).toBeNull();
  });

  it("reveals a label that reports more lines than its clamp on long-press", () => {
    const screen = render(<BlockLabel labelRole="title" text="A long deploy title" />);
    const label = screen.getByText("A long deploy title");

    fireEvent(label, "textLayout", lines("A long ", "deploy ", "title"));

    expect(screen.getByTestId("tooltip-content", HIDDEN)).toBeTruthy();

    fireEvent(screen.getByText("A long deploy title"), "longPress");

    expect(mockOpen).toHaveBeenCalledTimes(1);
  });

  it("treats a shortened last line as clamped", () => {
    const screen = render(<BlockLabel labelRole="meta" text="Ran on the eu-west runner pool" />);

    fireEvent(
      screen.getByText("Ran on the eu-west runner pool"),
      "textLayout",
      lines("Ran on ", "the eu…"),
    );

    expect(screen.getByTestId("tooltip", HIDDEN)).toBeTruthy();
  });

  it("lets a pressable parent own the long-press so taps still reach it", () => {
    const screen = render(
      <ForwardingParent>
        <BlockLabel labelRole="action" text="Approve the production deploy" />
      </ForwardingParent>,
    );
    const label = screen.getByText("Approve the production deploy");

    fireEvent(label, "textLayout", lines("Approve the ", "production ", "deploy"));

    expect(screen.getByText("Approve the production deploy").props.onLongPress).toBeUndefined();

    fireEvent(screen.getByTestId("parent"), "longPress");

    expect(mockOpen).toHaveBeenCalledTimes(1);
  });

  it("keeps a dormant label free of tooltips and long-press, then upgrades in place", () => {
    const title = "A long deploy title that wraps";
    const screen = render(
      <BlockLiveContext value={false}>
        <BlockLabel labelRole="title" text={title} />
      </BlockLiveContext>,
    );

    fireEvent(screen.getByText(title), "textLayout", lines("A long ", "deploy ", "title"));

    expect(screen.queryByTestId("tooltip", HIDDEN)).toBeNull();
    expect(screen.getByText(title).props.onLongPress).toBeUndefined();

    screen.rerender(
      <BlockLiveContext value={true}>
        <BlockLabel labelRole="title" text={title} />
      </BlockLiveContext>,
    );

    expect(screen.getByTestId("tooltip", HIDDEN)).toBeTruthy();

    fireEvent(screen.getByText(title), "longPress");

    expect(mockOpen).toHaveBeenCalledTimes(1);
  });

  it("gives a dormant pressable parent no long-press", () => {
    const screen = render(
      <BlockLiveContext value={false}>
        <ForwardingParent>
          <BlockLabel labelRole="action" text="Approve" />
        </ForwardingParent>
      </BlockLiveContext>,
    );

    expect(screen.UNSAFE_getByProps({ testID: "parent" }).props.onLongPress).toBeUndefined();
  });

  it("mounts an icon tooltip only once the block is live", () => {
    const tooltip = (live: boolean) => (
      <BlockLiveContext value={live}>
        <BlockTooltip text="Copy">
          <View />
        </BlockTooltip>
      </BlockLiveContext>
    );
    const screen = render(tooltip(false));

    expect(screen.queryByTestId("tooltip", HIDDEN)).toBeNull();

    screen.rerender(tooltip(true));

    expect(screen.getByTestId("tooltip", HIDDEN)).toBeTruthy();
  });

  it("applies a body text's own line limit", () => {
    const text = "Rolled back ".repeat(10).trimEnd();
    const screen = render(
      <BlockWidthContext value={300}>
        <BlockLabel labelRole="body" maxLines={1} text={text} />
      </BlockWidthContext>,
    );

    expect(screen.getByText(text).props.numberOfLines).toBe(1);
  });
});

const NARROW_PX = 300;

const words = (count: number) =>
  "Rolled back "
    .repeat(Math.ceil(count / 12))
    .slice(0, count)
    .trimEnd();

const atWidth = (node: ReactNode) =>
  render(<BlockWidthContext value={NARROW_PX}>{node}</BlockWidthContext>);

describe("BlockLabel Show more bands", () => {
  it("clamps clearly long text and shows the toggle from the first frame", () => {
    const text = words(200);
    const screen = atWidth(<BlockLabel labelRole="description" text={text} />);

    expect(screen.getByText(text).props.numberOfLines).toBe(3);
    expect(screen.getByText("Show more")).toBeTruthy();

    fireEvent.press(screen.getByText("Show more"));

    expect(screen.getByText(text).props.numberOfLines).toBeUndefined();
    expect(screen.getByRole("button", { name: "Show less" })).toBeExpanded();
  });

  it("renders clearly short text unclamped with no toggle", () => {
    const text = words(60);
    const screen = atWidth(<BlockLabel labelRole="description" text={text} />);

    expect(screen.getByText(text).props.numberOfLines).toBeUndefined();
    expect(screen.queryByText("Show more", HIDDEN)).toBeNull();
  });

  it("reserves an invisible toggle when unsure, then reveals it in the same place", () => {
    const text = words(130);
    const screen = atWidth(<BlockLabel labelRole="description" text={text} />);

    expect(screen.getByText(text).props.numberOfLines).toBe(3);
    expect(screen.getByTestId("blockShowMore-reserved", HIDDEN)).toBeDisabled();
    expect(screen.queryByText("Show more")).toBeNull();

    fireEvent(screen.getByText(text), "textLayout", lines("a", "b", "c", "d"));

    expect(screen.getByTestId("blockShowMore")).toBeEnabled();
    expect(screen.getByText("Show more")).toBeTruthy();
  });

  it("keeps the reserved row when unsure text turns out to fit", () => {
    const text = words(132);
    const screen = atWidth(<BlockLabel labelRole="description" text={text} />);

    fireEvent(
      screen.getByText(text),
      "textLayout",
      lines(text.slice(0, 45), text.slice(45, 90), text.slice(90)),
    );

    expect(screen.getByTestId("blockShowMore-reserved", HIDDEN)).toBeTruthy();
    expect(screen.queryByText("Show more")).toBeNull();
  });

  it("never clamps a short estimate after paint, even when it measures long", () => {
    const text = words(60);
    const screen = atWidth(<BlockLabel labelRole="description" text={text} />);

    fireEvent(screen.getByText(text), "textLayout", lines("a", "b", "c", "d", "e"));

    expect(screen.getByText(text).props.numberOfLines).toBeUndefined();
    expect(screen.queryByText("Show more", HIDDEN)).toBeNull();
  });

  it("hides the toggle of a long estimate that measures short without dropping its row", () => {
    const text = words(198);
    const screen = atWidth(<BlockLabel labelRole="description" text={text} />);

    fireEvent(screen.getByText(text), "textLayout", lines(text.slice(0, 100), text.slice(100)));

    expect(screen.queryByText("Show more")).toBeNull();
    expect(screen.getByTestId("blockShowMore-reserved", HIDDEN)).toBeTruthy();
  });

  it("remembers a measured overflow so the next mount shows the toggle on its first frame", () => {
    const text = words(134);
    const first = atWidth(<BlockLabel labelRole="description" text={text} />);

    fireEvent(first.getByText(text), "textLayout", lines("a", "b", "c", "d"));
    first.unmount();

    const second = atWidth(<BlockLabel labelRole="description" text={text} />);

    expect(second.getByTestId("blockShowMore")).toBeEnabled();
  });
});

const HostedRow = ({ text }: { readonly text: string }) => {
  const { host, toggle } = useShowMoreHost();

  return (
    <View>
      <ShowMoreHostContext value={host}>
        <Pressable testID="row" accessibilityLabel="Option">
          <BlockLabel labelRole="description" text={text} />
        </Pressable>
      </ShowMoreHostContext>
      {toggle}
    </View>
  );
};

describe("hosted Show more", () => {
  it("renders the toggle beside a parent pressable, never inside it", () => {
    const screen = atWidth(<HostedRow text={words(200)} />);

    expect(within(screen.getByTestId("row")).queryByText("Show more", HIDDEN)).toBeNull();
    expect(screen.getByText("Show more")).toBeTruthy();
    expect(screen.getByTestId("row").props.accessibilityLabel).toBe("Option");
  });
});

describe("BlockClamp bands", () => {
  const clamp = (text: string) =>
    atWidth(
      <BlockClamp labelRole="prose" lineHeight={22} text={text} breaks={0}>
        <View />
      </BlockClamp>,
    );

  it("clamps clearly long prose with the toggle from the first frame", () => {
    const screen = clamp(words(3000));

    expect(screen.getByText("Show more")).toBeTruthy();
  });

  it("leaves clearly short prose alone", () => {
    const screen = clamp(words(80));

    expect(screen.queryByText("Show more", HIDDEN)).toBeNull();
  });

  it("reserves the toggle when unsure and reveals it once the content runs past twelve lines", () => {
    const screen = clamp(words(500));

    expect(screen.getByTestId("blockShowMore-reserved", HIDDEN)).toBeTruthy();

    layoutContent(screen, 22 * 20);

    expect(screen.getByText("Show more")).toBeTruthy();
  });

  it("keeps short prose unclamped even when it measures past the clamp", () => {
    const screen = clamp(words(80));

    layoutContent(screen, 22 * 20);

    expect(screen.queryByText("Show more", HIDDEN)).toBeNull();
  });
});
