/// <reference types="jest" />

import type { BlockUiNode } from "@reintersect/tiptap/isomorphic/blockUi";
import type {
  DispatchOutcome,
  IntegrationBlockMode,
  PrimaryZone,
} from "@reintersect/tiptap/isomorphic/blockUiView";
import type { NodeRendererProps } from "@reintersect/tiptap/react-native";
import type { ReactNode } from "react";
import type { ActionScope } from "@/components/blocks/core/primary";
import type { BlockFormHost, BlockSession } from "@/components/blocks/core/types";
import { dispatchFailureText, tabsKeysOf } from "@reintersect/tiptap/isomorphic/blockUiView";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { AccessibilityInfo, Alert } from "react-native";
import { BlockUiContent } from "@/components/blocks/core/BlockUiTree";
import {
  BlockFormContext,
  BlockScope,
  BlockSectionsScope,
  TabsKeysContext,
} from "@/components/blocks/core/context";
import { ActionScopeContext, BlockUiPrimaryContext } from "@/components/blocks/core/primary";
import { STATIC_SESSION } from "@/components/blocks/core/session";
import { IntegrationBlockStore } from "@/components/blocks/core/store";

const mockOpenLink = jest.fn();
const mockToast = jest.fn();
const mockCopy = jest.fn<Promise<boolean>, [string]>(() => Promise.resolve(true));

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
  submenu?: ReadonlyArray<MockMenuItem>;
}

jest.mock("@sentry/react-native", () => ({
  ErrorBoundary: ({ children }: { children: ReactNode }) => children,
}));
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
jest.mock("@/components/blocks/frame", () => {
  const SlotNode = (props: NodeRendererProps) => {
    const { AudienceSlotNode } = jest.requireActual("@/components/blocks/frame/AudienceSlot");

    return <AudienceSlotNode {...props} />;
  };

  return { frameNodes: { uiAudienceSlot: SlotNode } };
});
jest.mock("@/components/blocks/layout", () => ({ layoutNodes: {} }));
jest.mock("@/components/blocks/data", () => ({ dataNodes: {} }));
jest.mock("@/components/blocks/inputs", () => ({ inputNodes: {} }));
jest.mock("@/components/blocks/text", () => ({
  textNodes: {
    uiText: ({ children }: MockNodeProps) => {
      const { Text } = require("react-native");

      return <Text>{children}</Text>;
    },
  },
}));
jest.mock("@/components/blocks/core/useBlockOpenLink", () => ({
  useBlockOpenLink: () => mockOpenLink,
}));
jest.mock("@/components/blocks/core/BlockIcon", () => ({
  BlockIcon: ({ name }: { name: string }) => {
    const { Text } = require("react-native");

    return <Text testID={`block-icon-${name}`} />;
  },
}));
jest.mock("@/components/native/Icon", () => ({
  Icon: ({ icon }: { icon: { displayName?: string } }) => {
    const { Text } = require("react-native");

    return <Text testID={`icon-${icon.displayName}`} />;
  },
}));
jest.mock("@/components/menus/NativeDropdown", () => ({
  NativeDropdown: ({ items, children }: { items: MockMenuItem[]; children: ReactNode }) => {
    const { Pressable, Text, View } = require("react-native");

    return (
      <View>
        {children}
        {items.map((group) => (
          <View key={group.submenu?.[0]?.label ?? group.label} testID="menu-group">
            {(group.submenu ?? [group]).map((item) => (
              <Pressable
                key={item.label}
                testID={`menu-item-${item.label}`}
                accessibilityState={{ disabled: item.disabled === true }}
                accessibilityHint={item.destructive ? "destructive" : undefined}
                disabled={item.disabled}
                onPress={item.onPress}
              >
                <Text>{item.label}</Text>
                {item.subtitle ? <Text>{item.subtitle}</Text> : null}
              </Pressable>
            ))}
          </View>
        ))}
      </View>
    );
  },
}));
jest.mock("@reintersect/ui-react-native", () => {
  const { createContext } = jest.requireActual<typeof import("react")>("react");
  const { Text, View } = require("react-native");
  const passthrough = ({ children }: { children?: ReactNode }) => children;

  return {
    Text,
    TextClassContext: createContext<string | undefined>(undefined),
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    Tooltip: { Root: View, Trigger: passthrough, Content: passthrough },
  };
});
jest.mock("@/hooks/useTheme", () => ({
  useTheme: () => ({
    destructive: "#e5484d",
    foreground: "#09090b",
    mutedForeground: "#71717a",
    primaryForeground: "#fafafa",
    toneDangerInk: "#b91c1c",
    toneNeutralInk: "#5f5f66",
  }),
}));
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: require("react-native").View },
  useAnimatedStyle: (updater: () => unknown) => updater(),
  useReducedMotion: () => false,
  withTiming: (value: unknown) => value,
}));
jest.mock("expo-clipboard", () => ({ setStringAsync: (text: string) => mockCopy(text) }));
jest.mock("@/lib/toast", () => ({ showToast: (...args: unknown[]) => mockToast(...args) }));
jest.mock("@/lib/haptics", () => ({ haptics: { select: jest.fn() } }));

const INTERACTIVE: IntegrationBlockMode = { kind: "interactive" };
const CLOSED: IntegrationBlockMode = { kind: "cannot-act", reason: "This block is closed" };
const STATIC: IntegrationBlockMode = { kind: "static" };

const sessionOf = (
  mode: IntegrationBlockMode,
  dispatch: BlockSession["dispatch"] = () => Promise.resolve({ status: "completed" }),
): BlockSession => ({
  ...STATIC_SESSION,
  mode,
  writable: mode.kind === "interactive",
  block: { id: "block_1", revision: 1, final: false },
  dispatch,
});

interface RenderOptions {
  readonly mode?: IntegrationBlockMode;
  readonly dispatch?: BlockSession["dispatch"];
  readonly form?: BlockFormHost;
  readonly store?: IntegrationBlockStore;
  readonly primary?: PrimaryZone;
  readonly scope?: ActionScope;
  readonly slots?: ReadonlyArray<{ slot: string; tree: unknown }>;
}

const renderNodes = (
  content: ReadonlyArray<BlockUiNode>,
  {
    mode = INTERACTIVE,
    dispatch,
    form,
    store = new IntegrationBlockStore("block_1"),
    primary = "root",
    scope,
    slots = [],
  }: RenderOptions = {},
) => {
  const root: BlockUiNode = { type: "uiBlock", content };

  return render(
    <BlockScope
      session={sessionOf(mode, dispatch)}
      store={store}
      frame={{ bare: false, fromDevInstall: false }}
      audienceSlots={slots}
    >
      <BlockSectionsScope defaults={new Map([["s:details", false]])}>
        <TabsKeysContext value={tabsKeysOf(root, "block")}>
          <BlockUiPrimaryContext value={primary}>
            <ActionScopeContext value={scope}>
              <BlockFormContext value={form}>
                <BlockUiContent nodes={content} />
              </BlockFormContext>
            </ActionScopeContext>
          </BlockUiPrimaryContext>
        </TabsKeysContext>
      </BlockSectionsScope>
    </BlockScope>,
  );
};

const button = (attrs: Record<string, unknown>): BlockUiNode => ({
  type: "uiButton",
  attrs: { label: attrs.buttonType, ...attrs },
});

const actions = (...content: BlockUiNode[]): BlockUiNode => ({ type: "uiActions", content });

const slot = (name: string): BlockUiNode => ({ type: "uiAudienceSlot", attrs: { slot: name } });

const slotTree = (...content: BlockUiNode[]) => ({
  type: "uiBlock",
  attrs: { catalog: 1, summary: "Slot" },
  content,
});

const ACTION = button({ buttonType: "action", label: "Approve", action: { ref: "a0" } });
const LINK = button({ buttonType: "link", label: "Open", href: "https://example.com/pr/1" });
const COPY = button({ buttonType: "copy", label: "Copy id", copy: "PR-1" });
const TOGGLE = button({ buttonType: "toggle", label: "Details", section: "s:details" });
const SUBMIT = button({ buttonType: "submit", label: "Send" });
const DELETE = button({
  buttonType: "action",
  label: "Delete branch",
  action: { ref: "a9" },
  intent: "destructive",
  confirm: { title: "Delete this branch?", body: "This can't be undone." },
});
const MERGE = button({ buttonType: "action", label: "Merge", action: { ref: "a3" } });

const FORM: BlockFormHost = {
  feedback: {
    clear: () => undefined,
    fail: () => undefined,
    report: () => undefined,
  },
  submitting: false,
  submit: jest.fn(),
};

const alertButtons = () => {
  const [, , buttons] = jest.mocked(Alert.alert).mock.calls[0] ?? [];

  return buttons ?? [];
};

const roles = (screen: ReturnType<typeof render>) =>
  screen
    .getAllByTestId(/^block(Button|Menu)-/)
    .map((node) => [node.props.accessibilityLabel, node.props.testID]);

const layoutWidths = (screen: ReturnType<typeof render>, widths: ReadonlyArray<number>) =>
  act(() => {
    const hosts = screen.UNSAFE_root.findAll(
      (element) => typeof element.type === "string" && typeof element.props.onLayout === "function",
    );

    hosts.forEach((host, index) => {
      host.props.onLayout({
        nativeEvent: { layout: { x: 0, y: 0, width: widths[index] ?? 0, height: 40 } },
      });
    });
  });

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, "alert").mockImplementation(() => undefined);
});

describe("uiButton", () => {
  it.each([
    [STATIC, undefined, ["Open", "Copy id"]],
    [STATIC, FORM, ["Open", "Copy id"]],
    [INTERACTIVE, undefined, ["Approve", "Open", "Copy id", "Details"]],
    [INTERACTIVE, FORM, ["Approve", "Open", "Copy id", "Details", "Send"]],
    [CLOSED, FORM, ["Approve", "Open", "Copy id", "Details", "Send"]],
  ])("shows the right buttons in %o mode with form %#", (mode, form, labels) => {
    const screen = renderNodes([ACTION, LINK, COPY, TOGGLE, SUBMIT], { mode, form });

    expect(screen.getAllByRole(/button|link/).map((node) => node.props.accessibilityLabel)).toEqual(
      labels,
    );
  });

  it("dims actions and submits only while the host cannot act, with the reason as a hint", () => {
    const screen = renderNodes([ACTION, LINK, SUBMIT], { mode: CLOSED, form: FORM });

    expect(screen.getByLabelText("Approve")).toBeDisabled();
    expect(screen.getByLabelText("Approve").props.accessibilityHint).toBe("This block is closed");
    expect(screen.getByLabelText("Send")).toBeDisabled();
    expect(screen.getByLabelText("Open")).toBeEnabled();
    expect(screen.getByText("This block is closed")).toBeTruthy();
  });

  it("ignores an author's disabled flag", () => {
    const screen = renderNodes([
      button({ ...ACTION.attrs, disabled: true, disabledReason: "Only reviewers can approve" }),
    ]);

    expect(screen.getByLabelText("Approve")).toBeEnabled();
    expect(screen.getByLabelText("Approve").props.accessibilityHint).toBeUndefined();
  });

  it("draws a lone button as a small accessory and a destructive one in danger", () => {
    const screen = renderNodes([ACTION, DELETE]);

    expect(roles(screen)).toEqual([
      ["Approve", "blockButton-accessory"],
      ["Delete branch", "blockButton-destructive"],
    ]);
  });

  it("dispatches an action and shows the failure in its footnote", async () => {
    const dispatch = jest.fn<Promise<DispatchOutcome>, [string]>(() =>
      Promise.resolve({ status: "failed", reason: "unavailable" }),
    );
    const screen = renderNodes([ACTION], { dispatch });

    fireEvent.press(screen.getByLabelText("Approve"));

    expect(dispatch).toHaveBeenCalledWith("a0");
    expect(await screen.findByText(dispatchFailureText("unavailable"))).toBeTruthy();
  });

  it("confirms a destructive action with its own label and dispatches only once confirmed", async () => {
    const dispatch = jest.fn(() => Promise.resolve<DispatchOutcome>({ status: "completed" }));
    const screen = renderNodes([DELETE], { dispatch });

    fireEvent.press(screen.getByLabelText("Delete branch"));

    expect(Alert.alert).toHaveBeenCalledWith(
      "Delete this branch?",
      "This can't be undone.",
      expect.any(Array),
    );
    expect(alertButtons().map(({ text, style }) => [text, style])).toEqual([
      ["Cancel", "cancel"],
      ["Delete branch", "destructive"],
    ]);
    expect(dispatch).not.toHaveBeenCalled();

    await act(async () => alertButtons()[1]?.onPress?.());

    expect(dispatch).toHaveBeenCalledWith("a9");
  });

  it("uses a plain confirm for a non-destructive action", () => {
    const screen = renderNodes([button({ ...ACTION.attrs, confirm: { title: "Merge now?" } })]);

    fireEvent.press(screen.getByLabelText("Approve"));

    expect(alertButtons().map(({ text, style }) => [text, style])).toEqual([
      ["Cancel", "cancel"],
      ["Approve", "default"],
    ]);
  });

  it("copies with an inline check and a spoken confirmation, never a toast", async () => {
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    const screen = renderNodes([COPY], { mode: STATIC });

    fireEvent.press(screen.getByLabelText("Copy id"));

    expect(mockCopy).toHaveBeenCalledWith("PR-1");
    expect(await screen.findByTestId("icon-Check")).toBeTruthy();
    expect(announce).toHaveBeenCalledWith("Copied");
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("shows the cross and an error toast when copying fails", async () => {
    mockCopy.mockImplementationOnce(() => Promise.reject(new Error("denied")));
    const screen = renderNodes([COPY]);

    fireEvent.press(screen.getByLabelText("Copy id"));

    expect(await screen.findByTestId("icon-X")).toBeTruthy();
    expect(mockToast).toHaveBeenCalledWith(expect.objectContaining({ kind: "error" }));
  });

  it("opens links through the host", () => {
    const screen = renderNodes([LINK], { mode: STATIC });

    fireEvent.press(screen.getByRole("link"));

    expect(mockOpenLink).toHaveBeenCalledWith("https://example.com/pr/1");
  });

  it("toggles its section", () => {
    const screen = renderNodes([TOGGLE]);

    expect(screen.getByLabelText("Details")).not.toBeExpanded();

    fireEvent.press(screen.getByLabelText("Details"));

    expect(screen.getByLabelText("Details")).toBeExpanded();
  });

  it("submits its form and spins while the form submits", () => {
    const screen = renderNodes([SUBMIT], { form: FORM });

    fireEvent.press(screen.getByLabelText("Send"));

    expect(FORM.submit).toHaveBeenCalled();

    const busy = renderNodes([SUBMIT], { form: { ...FORM, submitting: true } });

    expect(busy.getByLabelText("Send")).toBeBusy();
  });
});

describe("uiActions", () => {
  it("makes the first non-destructive button primary and the rest secondary", () => {
    const screen = renderNodes([actions(DELETE, ACTION, LINK)]);

    expect(roles(screen)).toEqual([
      ["Delete branch", "blockButton-destructive"],
      ["Approve", "blockButton-primary"],
      ["Open", "blockButton-secondary"],
    ]);
  });

  it("has no primary when the block's plan points elsewhere", () => {
    const screen = renderNodes([actions(ACTION, LINK)], { primary: "none" });

    expect(roles(screen)).toEqual([
      ["Approve", "blockButton-secondary"],
      ["Open", "blockButton-secondary"],
    ]);
  });

  it("makes a form's submit primary when the plan picks the form", () => {
    const screen = renderNodes([actions(SUBMIT)], { form: FORM, primary: "form", scope: "form" });

    expect(roles(screen)).toEqual([["Send", "blockButton-primary"]]);
  });

  it("picks the primary from the buttons this viewer can see", () => {
    const viewer = renderNodes([actions(slot("maintainers"), LINK)]);

    expect(roles(viewer)).toEqual([["Open", "blockButton-primary"]]);

    const maintainer = renderNodes([actions(slot("maintainers"), LINK)], {
      slots: [{ slot: "maintainers", tree: slotTree(MERGE) }],
    });

    expect(roles(maintainer)).toEqual([
      ["Merge", "blockButton-primary"],
      ["Open", "blockButton-secondary"],
    ]);
  });

  it("renders nothing when every button is hidden from the viewer", () => {
    const screen = renderNodes([actions(slot("maintainers"))], { mode: CLOSED });

    expect(screen.queryAllByTestId(/^blockButton-/)).toHaveLength(0);
    expect(screen.queryByText("This block is closed")).toBeNull();
  });

  it("stacks full-width with the primary first in a narrow zone", () => {
    const screen = renderNodes([actions(DELETE, LINK, ACTION)]);

    layoutWidths(screen, [240]);

    expect(roles(screen).map(([label]) => label)).toEqual(["Open", "Delete branch", "Approve"]);
  });

  it("hides a static group with only action buttons", () => {
    const screen = renderNodes([actions(ACTION)], { mode: STATIC });

    expect(screen.queryByLabelText("Approve")).toBeNull();
  });

  it("keeps a static group with a link or copy button", () => {
    const screen = renderNodes([actions(ACTION, LINK)], { mode: STATIC });

    expect(screen.getByLabelText("Open")).toBeTruthy();
    expect(screen.queryByLabelText("Approve")).toBeNull();
  });

  it("shows the cannot-act reason once for the whole group", () => {
    const screen = renderNodes([actions(ACTION, button({ ...ACTION.attrs, label: "Reject" }))], {
      mode: CLOSED,
    });

    expect(screen.getAllByText("This block is closed")).toHaveLength(1);
  });

  it("leaves the reason to the form inside one", () => {
    const screen = renderNodes([actions(SUBMIT)], { mode: CLOSED, form: FORM, scope: "form" });

    expect(screen.queryByText("This block is closed")).toBeNull();
  });

  it("reports a member's outcome in the shared footnote", async () => {
    const screen = renderNodes([actions(ACTION)], {
      dispatch: () =>
        Promise.resolve({ status: "completed", notice: { tone: "success", text: "Approved" } }),
    });

    fireEvent.press(screen.getByLabelText("Approve"));

    expect(await screen.findByText("Approved")).toBeTruthy();
  });
});

describe("uiMenu", () => {
  const item = (attrs: Record<string, unknown>): BlockUiNode => ({ type: "uiMenuItem", attrs });
  const separator: BlockUiNode = { type: "uiMenuSeparator" };
  const menu = (...content: BlockUiNode[]): BlockUiNode => ({
    type: "uiMenu",
    attrs: { label: "More" },
    content,
  });
  const RERUN = item({ itemType: "action", label: "Re-run", action: { ref: "a1" } });
  const VIEW = item({ itemType: "link", label: "View logs", href: "https://example.com/logs" });
  const COPY_SHA = item({ itemType: "copy", label: "Copy SHA", copy: "abc123" });
  const DELETE_RUN = item({
    itemType: "action",
    label: "Delete run",
    action: { ref: "a2" },
    intent: "destructive",
    confirm: { title: "Delete this run?" },
  });

  it("is hidden in static mode", () => {
    const screen = renderNodes([menu(RERUN, VIEW)], { mode: STATIC });

    expect(screen.queryByLabelText("More")).toBeNull();
  });

  it("renders a one-item menu as that item's button", () => {
    const screen = renderNodes([menu(separator, VIEW, separator)]);

    expect(screen.queryByLabelText("More")).toBeNull();
    fireEvent.press(screen.getByRole("link", { name: "View logs" }));
    expect(mockOpenLink).toHaveBeenCalledWith("https://example.com/logs");
  });

  it("trims leading, trailing and doubled separators into groups", () => {
    const screen = renderNodes([
      menu(separator, RERUN, separator, separator, VIEW, COPY_SHA, separator),
    ]);

    expect(screen.getAllByTestId("menu-group")).toHaveLength(2);
    expect(screen.getByText("Re-run")).toBeTruthy();
    expect(screen.getByText("Copy SHA")).toBeTruthy();
  });

  it("ignores an author's disabled flag on items", () => {
    const screen = renderNodes([menu(item({ ...RERUN.attrs, disabled: true }), VIEW)]);

    expect(screen.getByTestId("menu-item-Re-run")).toBeEnabled();
  });

  it("blocks action items with the cannot-act reason but keeps links and copies", () => {
    const screen = renderNodes([menu(RERUN, VIEW, COPY_SHA)], { mode: CLOSED });

    expect(screen.getByTestId("menu-item-Re-run")).toBeDisabled();
    expect(screen.getByText("This block is closed")).toBeTruthy();
    expect(screen.getByTestId("menu-item-View logs")).toBeEnabled();
    expect(screen.getByTestId("menu-item-Copy SHA")).toBeEnabled();
  });

  it("marks destructive items and confirms with the item's label", async () => {
    const dispatch = jest.fn(() => Promise.resolve<DispatchOutcome>({ status: "completed" }));
    const screen = renderNodes([menu(RERUN, DELETE_RUN)], { dispatch });

    expect(screen.getByTestId("menu-item-Delete run").props.accessibilityHint).toBe("destructive");
    expect(screen.getByTestId("menu-item-Re-run").props.accessibilityHint).toBeUndefined();

    fireEvent.press(screen.getByTestId("menu-item-Delete run"));

    expect(alertButtons().map(({ text, style }) => [text, style])).toEqual([
      ["Cancel", "cancel"],
      ["Delete run", "destructive"],
    ]);
    expect(dispatch).not.toHaveBeenCalled();

    await act(async () => alertButtons()[1]?.onPress?.());

    expect(dispatch).toHaveBeenCalledWith("a2");
  });

  it("disables actions and spins the trigger while one runs", async () => {
    const pending: { resolve?: (outcome: DispatchOutcome) => void } = {};
    const dispatch = () =>
      new Promise<DispatchOutcome>((resolve) => {
        pending.resolve = resolve;
      });
    const screen = renderNodes([menu(RERUN, VIEW)], { dispatch });

    fireEvent.press(screen.getByTestId("menu-item-Re-run"));

    expect(screen.getByLabelText("More")).toBeBusy();
    expect(screen.getByTestId("menu-item-Re-run")).toBeDisabled();

    await act(async () => pending.resolve?.({ status: "failed", reason: "stale" }));

    expect(screen.getByLabelText("More")).not.toBeBusy();
    expect(screen.getByText(dispatchFailureText("stale"))).toBeTruthy();
  });

  it("copies inline without a toast and opens links", async () => {
    const screen = renderNodes([menu(VIEW, COPY_SHA)]);

    fireEvent.press(screen.getByTestId("menu-item-Copy SHA"));
    fireEvent.press(screen.getByTestId("menu-item-View logs"));

    expect(mockCopy).toHaveBeenCalledWith("abc123");
    expect(mockOpenLink).toHaveBeenCalledWith("https://example.com/logs");
    expect(await screen.findByTestId("icon-Check")).toBeTruthy();
    await waitFor(() => expect(mockToast).not.toHaveBeenCalled());
  });

  it("is a secondary trigger inside a zone", () => {
    const screen = renderNodes([actions(ACTION, menu(RERUN, VIEW))]);

    expect(roles(screen)).toEqual([
      ["Approve", "blockButton-primary"],
      ["More", "blockMenu-secondary"],
    ]);
  });
});

describe("uiTabs", () => {
  const panel = (
    label: string,
    text: string,
    attrs: Record<string, unknown> = {},
  ): BlockUiNode => ({
    type: "uiTab",
    attrs: { label, ...attrs },
    content: [{ type: "uiText", content: [{ type: "text", text }] }],
  });
  const TABS: BlockUiNode = {
    type: "uiTabs",
    attrs: { label: "Checks" },
    content: [panel("Passing", "All green", { count: 12 }), panel("Failing", "Lint failed")],
  };
  const MANY: BlockUiNode = {
    type: "uiTabs",
    attrs: { label: "Regions" },
    content: [
      panel("Tab 1", "One"),
      panel("Tab 2", "Two"),
      panel("Tab 3", "Three"),
      panel("Tab 4", "Four"),
    ],
  };

  it("stacks every panel under its heading in static mode", () => {
    const screen = renderNodes([TABS], { mode: STATIC });

    expect(screen.getByText("Passing")).toBeTruthy();
    expect(screen.getByText("12")).toBeTruthy();
    expect(screen.getByText("All green")).toBeTruthy();
    expect(screen.getByText("Lint failed")).toBeTruthy();
    expect(screen.queryByRole("tab")).toBeNull();
  });

  it("shows one panel and keeps the selection in the block store", () => {
    const store = new IntegrationBlockStore("block_1");
    const screen = renderNodes([TABS], { store });

    expect(screen.getByRole("tab", { name: "Passing" })).toBeSelected();
    expect(screen.queryByText("Lint failed")).toBeNull();

    fireEvent.press(screen.getByRole("tab", { name: "Failing" }));

    expect(screen.getByText("Lint failed")).toBeTruthy();
    expect(screen.queryByText("All green")).toBeNull();
    expect(store.tab("tabs:block:0")).toBe("1");

    screen.unmount();
    const remounted = renderNodes([TABS], { store });

    expect(remounted.getByRole("tab", { name: "Failing" })).toBeSelected();
    expect(remounted.getByText("Lint failed")).toBeTruthy();
  });

  it("falls back to the first tab when the stored one is gone", () => {
    const store = new IntegrationBlockStore("block_1");
    store.selectTab("tabs:block:0", "7");
    const screen = renderNodes([TABS], { store });

    expect(screen.getByRole("tab", { name: "Passing" })).toBeSelected();
  });

  it("moves tabs that don't fit into a More menu and keeps the selected tab visible", () => {
    const screen = renderNodes([MANY]);

    layoutWidths(screen, [80, 80, 80, 80, 60, 200]);

    expect(screen.getAllByRole("tab").map((tab) => tab.props.accessibilityLabel)).toEqual([
      "Tab 1",
    ]);
    expect(screen.getByLabelText("3 more tabs")).toBeTruthy();

    fireEvent.press(screen.getByTestId("menu-item-Tab 3"));

    expect(screen.getByRole("tab", { name: "Tab 3" })).toBeSelected();
    expect(screen.getByText("Three")).toBeTruthy();
    expect(screen.getByLabelText("3 more tabs")).toBeTruthy();
  });

  it("shows every tab when they all fit", () => {
    const screen = renderNodes([MANY]);

    layoutWidths(screen, [60, 60, 60, 60, 60, 400]);

    expect(screen.getAllByRole("tab")).toHaveLength(4);
    expect(screen.queryByLabelText(/more tab/)).toBeNull();
  });
});
