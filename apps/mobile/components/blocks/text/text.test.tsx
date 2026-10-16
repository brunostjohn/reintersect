/// <reference types="jest" />

import type { ReactNode } from "react";
import type { BlockFrameHost } from "@/components/blocks/core/types";
import { LUCIDE_ICON_NAMES } from "@reintersect/tiptap/isomorphic/blockUi";
import { TiptapContentProvider } from "@reintersect/tiptap/react-native";
import { act, fireEvent, render } from "@testing-library/react-native";
import { BlockUiTree } from "@/components/blocks/core/BlockUiTree";
import { BlockLiveContext } from "@/components/blocks/core/live";

const mockOpenLink = jest.fn();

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
jest.mock("@/components/AvatarWrapper", () => ({ AvatarWrapper: () => null }));
jest.mock("@/components/Facehash", () => ({
  Facehash: () => null,
  facehashInitials: (name: string) => name.slice(0, 1),
}));
jest.mock("@/components/blocks/data", () => ({ dataNodes: {} }));
jest.mock("@/components/blocks/actions", () => ({ actionNodes: {} }));
jest.mock("@/components/blocks/inputs", () => ({ inputNodes: {} }));

const text = (value: string) => ({ type: "text", text: value });

const root = (...content: unknown[]) => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Status" },
  content,
});

const inline = (...content: unknown[]) => root({ type: "uiText", content });

const NOW = Date.parse("2026-10-08T12:00:00.000Z");

const SENTENCE = "Rolled back the eu-west deploy after the health check failed twice. ";

const renderTree = (tree: unknown, frame?: BlockFrameHost, width?: number) =>
  render(
    <TiptapContentProvider onOpenLink={mockOpenLink}>
      <BlockUiTree tree={tree} standalone frame={frame} width={width} />
    </TiptapContentProvider>,
  );

const layoutAll = (screen: ReturnType<typeof render>, height: number) =>
  act(() => {
    for (const host of screen.UNSAFE_root.findAll(
      (element) => typeof element.type === "string" && typeof element.props.onLayout === "function",
    )) {
      host.props.onLayout({ nativeEvent: { layout: { x: 0, y: 0, width: 320, height } } });
    }
  });

beforeEach(() => mockOpenLink.mockClear());

describe("uiText", () => {
  const LONG = "Rolled back the eu-west deploy after the health check failed twice. "
    .repeat(6)
    .trimEnd();

  it("clamps clearly long text to maxLines with Show more from the first frame", () => {
    const screen = renderTree(
      root({ type: "uiText", attrs: { maxLines: 2 }, content: [text(LONG)] }),
      undefined,
      360,
    );

    expect(screen.getByText(LONG).props.numberOfLines).toBe(2);

    fireEvent.press(screen.getByText("Show more"));

    expect(screen.getByText(LONG).props.numberOfLines).toBeUndefined();
  });

  it("leaves short maxLines text unclamped without a toggle", () => {
    const screen = renderTree(
      root({ type: "uiText", attrs: { maxLines: 2 }, content: [text("Shipped")] }),
      undefined,
      360,
    );

    expect(screen.getByText("Shipped").props.numberOfLines).toBeUndefined();
    expect(screen.queryByText("Show more", { includeHiddenElements: true })).toBeNull();
  });

  it("never clamps plain text without maxLines", () => {
    const screen = renderTree(root({ type: "uiText", content: [text("Plain")] }));

    expect(screen.getByText("Plain").props.numberOfLines).toBeUndefined();
  });
});

describe("uiTime", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(NOW);
  });

  afterEach(() => jest.useRealTimers());

  it("ticks a relative time every 30 seconds", () => {
    const screen = renderTree(
      inline({
        type: "uiTime",
        attrs: { datetime: "2026-10-08T11:55:00.000Z", format: "relative" },
      }),
    );

    expect(screen.getByText("5 minutes ago")).toBeTruthy();
    act(() => jest.advanceTimersByTime(120_000));
    expect(screen.getByText("7 minutes ago")).toBeTruthy();
  });

  it("holds a dormant relative time still and catches up when the block goes live", () => {
    const time = inline({
      type: "uiTime",
      attrs: { datetime: "2026-10-08T11:55:00.000Z", format: "relative" },
    });
    const tree = (live: boolean) => (
      <BlockLiveContext value={live}>
        <TiptapContentProvider onOpenLink={mockOpenLink}>
          <BlockUiTree tree={time} standalone />
        </TiptapContentProvider>
      </BlockLiveContext>
    );
    const screen = render(tree(false));

    act(() => jest.advanceTimersByTime(120_000));
    expect(screen.getByText("5 minutes ago")).toBeTruthy();

    screen.rerender(tree(true));
    expect(screen.getByText("7 minutes ago")).toBeTruthy();
  });

  it("counts weeks from calendar days", () => {
    const screen = renderTree(
      inline({ type: "uiTime", attrs: { datetime: "2026-09-24", format: "relative" } }),
    );

    expect(screen.getByText("2 weeks ago")).toBeTruthy();
  });

  it("formats an absolute date-only value in UTC", () => {
    const screen = renderTree(
      inline({ type: "uiTime", attrs: { datetime: "2026-03-14", format: "date" } }),
    );
    const expected = new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeZone: "UTC",
    }).format(Date.parse("2026-03-14"));

    expect(screen.getByText(expected)).toBeTruthy();
  });

  it("renders nothing for an invalid datetime", () => {
    const screen = renderTree(inline(text("At "), { type: "uiTime", attrs: { datetime: "soon" } }));

    expect(screen.getByText("At")).toBeTruthy();
  });
});

describe("uiDuration", () => {
  it("formats at most two adjacent units", () => {
    const screen = renderTree(inline({ type: "uiDuration", attrs: { ms: 5_400_000 } }));

    expect(screen.getByText("1h 30m")).toBeTruthy();
  });
});

describe("Hermes Intl gaps", () => {
  it("formats durations with unit letters when unit style is missing", () => {
    const { NumberFormat } = Intl;
    const unitless = jest
      .spyOn(Intl, "NumberFormat")
      .mockImplementation((locales?: Intl.LocalesArgument, options?: Intl.NumberFormatOptions) => {
        if (options?.style === "unit") throw new RangeError("unit style unsupported");

        return new NumberFormat(locales, options);
      });
    const screen = renderTree(inline({ type: "uiDuration", attrs: { ms: 5_400_000 } }));

    expect(screen.getByText("1h 30m")).toBeTruthy();
    unitless.mockRestore();
  });

  it("counts label graphemes by code point when Segmenter is missing", () => {
    const segmenter = Intl.Segmenter;

    Reflect.deleteProperty(Intl, "Segmenter");

    try {
      jest.isolateModules(() => {
        const {
          ChipLabelSchema,
          graphemeLength,
        } = require("@reintersect/tiptap/isomorphic/blockUi");
        const { Schema } = require("effect");

        expect(graphemeLength("👍🏽")).toBe(2);
        expect(Schema.decodeUnknownSync(ChipLabelSchema)("Ship 🚀")).toBe("Ship 🚀");
      });
    } finally {
      Reflect.defineProperty(Intl, "Segmenter", {
        value: segmenter,
        configurable: true,
        writable: true,
      });
    }
  });
});

describe("uiIcon", () => {
  it("renders every allowed lucide name", () => {
    const screen = renderTree(
      inline(
        ...LUCIDE_ICON_NAMES.map((name) => ({ type: "uiIcon", attrs: { name, label: name } })),
      ),
    );

    expect(screen.getAllByRole("image")).toHaveLength(LUCIDE_ICON_NAMES.length);
  });

  it("renders the app mark for the app icon", () => {
    const screen = renderTree(
      inline({ type: "uiIcon", attrs: { name: "app", label: "Deployer" } }),
      {
        attribution: { name: "Deployer" },
        bare: true,
        fromDevInstall: false,
      },
    );

    expect(screen.getAllByLabelText("Deployer").length).toBeGreaterThan(0);
  });
});

describe("uiQuote", () => {
  const quote = (attrs: Record<string, unknown>) =>
    root({ type: "uiQuote", attrs, content: [{ type: "paragraph", content: [text("Ship it")] }] });

  it("credits the author and links the caption", () => {
    const screen = renderTree(quote({ by: "Ada", href: "https://example.com/q" }));

    expect(screen.getByText("Ship it")).toBeTruthy();
    expect(screen.getByText("Ada")).toBeTruthy();
    fireEvent.press(screen.getByRole("link"));
    expect(mockOpenLink).toHaveBeenCalledWith("https://example.com/q");
  });

  it("falls back to the source label when only a link is given", () => {
    const screen = renderTree(quote({ href: "https://example.com/q" }));

    expect(screen.getByText("Source")).toBeTruthy();
  });

  it("has no caption without a credit or link", () => {
    const screen = renderTree(quote({}));

    expect(screen.queryByText("Source")).toBeNull();
  });

  it("clamps a long quote past six lines with Show more from the first frame", () => {
    const screen = renderTree(
      root({
        type: "uiQuote",
        attrs: { by: "Ada" },
        content: [{ type: "paragraph", content: [text(SENTENCE.repeat(14))] }],
      }),
    );

    expect(screen.getByText("Show more")).toBeTruthy();
  });

  it("never clamps a short quote after paint", () => {
    const screen = renderTree(quote({ by: "Ada" }));

    layoutAll(screen, 22 * 9);

    expect(screen.queryByText("Show more", { includeHiddenElements: true })).toBeNull();
  });
});

describe("uiProse", () => {
  const prose = (...content: unknown[]) => root({ type: "uiProse", content });

  it("renders headings, lists and wrapped code", () => {
    const screen = renderTree(
      prose(
        { type: "heading", attrs: { level: 2 }, content: [text("Release")] },
        { type: "paragraph", content: [text("Notes below")] },
        {
          type: "orderedList",
          attrs: { start: 3 },
          content: [
            { type: "listItem", content: [{ type: "paragraph", content: [text("Third")] }] },
            { type: "listItem", content: [{ type: "paragraph", content: [text("Fourth")] }] },
          ],
        },
        { type: "codeBlock", content: [text("pnpm ship\n")] },
      ),
    );

    expect(screen.getByRole("heading", { name: "Release" })).toBeTruthy();
    expect(screen.getByText("3.")).toBeTruthy();
    expect(screen.getByText("4.")).toBeTruthy();
    expect(screen.getByText("Fourth")).toBeTruthy();
    expect(screen.getByText("pnpm ship")).toBeTruthy();
    expect(screen.UNSAFE_queryAllByProps({ horizontal: true })).toHaveLength(0);
  });

  it("ranks prose headings below the block header and its sections", () => {
    const screen = renderTree(
      prose(
        { type: "heading", attrs: { level: 1 }, content: [text("Summary")] },
        { type: "heading", attrs: { level: 3 }, content: [text("Detail")] },
      ),
    );

    expect(screen.getByRole("heading", { name: "Summary" }).props["aria-level"]).toBe(5);
    expect(screen.getByRole("heading", { name: "Detail" }).props["aria-level"]).toBe(6);
  });

  it("follows the host's heading base", () => {
    const screen = renderTree(
      prose({ type: "heading", attrs: { level: 1 }, content: [text("Summary")] }),
      { bare: true, fromDevInstall: false, headingBase: 2 },
    );

    expect(screen.getByRole("heading", { name: "Summary" }).props["aria-level"]).toBe(4);
  });

  it("offers Show more from the first frame for prose well past twelve lines", () => {
    const screen = renderTree(prose({ type: "paragraph", content: [text(SENTENCE.repeat(25))] }));

    expect(screen.getByText("Show more")).toBeTruthy();
  });

  it("keeps short prose unclamped even when it lays out past twelve lines", () => {
    const screen = renderTree(prose({ type: "paragraph", content: [text("Long notes")] }));

    layoutAll(screen, 22 * 20);

    expect(screen.queryByText("Show more", { includeHiddenElements: true })).toBeNull();
  });
});
