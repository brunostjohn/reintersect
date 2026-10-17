/// <reference types="jest" />

import type { DispatchOutcome, SearchOutcome } from "@reintersect/tiptap/isomorphic/blockUiView";
import type { ReactNode } from "react";
import type { BlockSession } from "@/components/blocks/core/types";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { act, fireEvent, render } from "@testing-library/react-native";
import { BlockScope } from "@/components/blocks/core/context";
import { STATIC_SESSION } from "@/components/blocks/core/session";
import { IntegrationBlockStore } from "@/components/blocks/core/store";
import { UiSelect } from "./UiSelect";

jest.mock("@reintersect/tiptap/react-native", () => ({ useTiptapContentOptions: () => ({}) }));
jest.mock("@/lib/haptics", () => ({ haptics: { select: jest.fn(), tap: jest.fn() } }));
jest.mock("@legendapp/list/react-native", () => {
  const { View: MockView } = require("react-native");

  return {
    LegendList: <Item,>({
      data,
      keyExtractor,
      renderItem,
      ListFooterComponent,
    }: {
      data: ReadonlyArray<Item>;
      keyExtractor: (item: Item, index: number) => string;
      renderItem: (info: { item: Item; index: number }) => ReactNode;
      ListFooterComponent?: ReactNode;
    }) => (
      <MockView>
        {data.map((item, index) => (
          <MockView key={keyExtractor(item, index)}>{renderItem({ item, index })}</MockView>
        ))}
        {ListFooterComponent}
      </MockView>
    ),
  };
});
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/hooks/useTheme", () => ({ useTheme: () => ({}), useResolvedScheme: () => "light" }));
jest.mock("@reintersect/ui-react-native", () => {
  const { Text: MockText, View: MockView } = require("react-native");
  const Passthrough = ({ children }: { children?: ReactNode }) => children;

  return {
    Text: MockText,
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
    Tooltip: { Root: MockView, Trigger: Passthrough, Content: Passthrough },
  };
});
jest.mock("@/components/menus/NativeDropdown", () => {
  const { Pressable: MockPressable, Text: MockText, View: MockView } = require("react-native");
  const flatten = (items: ReadonlyArray<NativeMenuItem>): ReadonlyArray<NativeMenuItem> =>
    items.flatMap((item) => (item.submenu ? [item, ...flatten(item.submenu)] : [item]));

  return {
    NativeDropdown: ({
      items,
      children,
    }: {
      items: ReadonlyArray<NativeMenuItem>;
      children: ReactNode;
    }) => (
      <MockView>
        {children}
        {flatten(items).map((item) => (
          <MockPressable
            key={item.submenu ? `menuGroup-${item.label}` : `menu-${item.label}`}
            testID={item.submenu ? `menuGroup-${item.label}` : `menu-${item.label}`}
            accessibilityState={{ checked: item.checked }}
            onPress={item.onPress}
          >
            <MockText>{item.label}</MockText>
          </MockPressable>
        ))}
      </MockView>
    ),
  };
});
jest.mock("@/components/native/NativeSheet", () => {
  const {
    Pressable: MockPressable,
    Text: MockText,
    TextInput: MockTextInput,
    View: MockView,
  } = require("react-native");

  return {
    NativeSheet: ({
      title,
      cancel,
      search,
      children,
    }: {
      title: string;
      cancel: { label: string; onPress: () => void };
      search: { placeholder: string; onChangeText: (text: string) => void };
      children: ReactNode;
    }) => (
      <MockView testID="searchSheet">
        <MockText>{title}</MockText>
        <MockPressable onPress={cancel.onPress}>
          <MockText>{cancel.label}</MockText>
        </MockPressable>
        <MockTextInput
          testID="searchField"
          placeholder={search.placeholder}
          onChangeText={search.onChangeText}
        />
        {children}
      </MockView>
    ),
  };
});

const ENVIRONMENTS = [
  { value: "preview", label: "Preview", group: "Non-production" },
  { value: "staging", label: "Staging", group: "Non-production" },
  { value: "production", label: "Production", group: "Production" },
];

const sessionWith = (overrides: Partial<BlockSession> = {}): BlockSession => ({
  mode: { kind: "interactive" },
  writable: true,
  block: { id: "block_1", revision: 1, final: false },
  viewer: { memberId: "me", name: "Ada Lovelace", imageUrl: undefined },
  viewerValue: () => undefined,
  tallies: () => undefined,
  setViewerValue: jest.fn(),
  dispatch: jest.fn(() => Promise.resolve<DispatchOutcome>({ status: "completed" })),
  search: jest.fn(() => Promise.resolve<SearchOutcome>({ status: "failed" })),
  ...overrides,
});

const renderSelect = (attrs: Record<string, unknown>, session: BlockSession) =>
  render(
    <BlockScope
      session={session}
      store={new IntegrationBlockStore("block_1")}
      frame={{ bare: false, fromDevInstall: false }}
      audienceSlots={[]}
    >
      <UiSelect
        node={{ type: "uiSelect", attrs: { input: "env", label: "Environment", ...attrs } }}
        renderElement={() => null}
      />
    </BlockScope>,
  );

describe("UiSelect", () => {
  it("shows the shared value as text in a static block and nothing for a viewer value", () => {
    const shared = renderSelect(
      { scope: "shared", options: ENVIRONMENTS, value: "staging" },
      STATIC_SESSION,
    );

    expect(shared.getByText("Staging")).toBeTruthy();
    expect(shared.queryByRole("button")).toBeNull();

    const viewer = renderSelect(
      { scope: "viewer", options: ENVIRONMENTS, value: "staging" },
      STATIC_SESSION,
    );

    expect(viewer.toJSON()).toBeNull();
  });

  it("picks from grouped options and dispatches onChange for a shared value", async () => {
    const session = sessionWith();
    const screen = renderSelect(
      { scope: "shared", options: ENVIRONMENTS, value: "staging", onChange: { ref: "a0" } },
      session,
    );

    expect(screen.getByTestId("menuGroup-Non-production")).toBeTruthy();
    expect(screen.getByTestId("menu-Staging").props.accessibilityState.checked).toBe(true);

    await act(async () => fireEvent.press(screen.getByTestId("menu-Production")));

    expect(session.dispatch).toHaveBeenCalledWith("a0", { env: "production" });
    expect(screen.getByRole("button").props.accessibilityValue.text).toBe("Production");
  });

  it("shows a search select's authored value by its selected label", () => {
    const attrs = {
      scope: "shared",
      search: { ref: "a1" },
      value: "svc_api",
      selectedLabel: "API gateway",
    };
    const live = renderSelect(attrs, sessionWith());

    expect(live.getByRole("button").props.accessibilityValue.text).toBe("API gateway");

    const frozen = renderSelect(attrs, STATIC_SESSION);

    expect(frozen.getByText("API gateway")).toBeTruthy();
  });

  it("ignores an author disabled flag", () => {
    const session = sessionWith();
    const screen = renderSelect(
      { scope: "viewer", options: ENVIRONMENTS, disabled: true },
      session,
    );

    expect(screen.getByRole("button").props.accessibilityState.disabled).toBe(false);

    fireEvent.press(screen.getByTestId("menu-Preview"));

    expect(session.setViewerValue).toHaveBeenCalledWith("env", "preview");
  });

  it("shows the placeholder until the viewer picks their own value", () => {
    const session = sessionWith();
    const screen = renderSelect({ scope: "viewer", options: ENVIRONMENTS }, session);

    expect(screen.getByText("Choose an option")).toBeTruthy();

    fireEvent.press(screen.getByTestId("menu-Preview"));

    expect(session.setViewerValue).toHaveBeenCalledWith("env", "preview");
  });

  describe("with search", () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    const searchSession = (outcome: SearchOutcome) =>
      sessionWith({ search: jest.fn(() => Promise.resolve(outcome)) });

    it("searches after two characters and commits the picked result", async () => {
      const session = searchSession({
        status: "completed",
        options: [{ value: "svc_api", label: "API gateway", description: "Edge" }],
      });
      const screen = renderSelect({ scope: "viewer", search: { ref: "a1" } }, session);

      fireEvent.press(screen.getByRole("button"));
      expect(screen.getByText("Type 2 or more characters to search")).toBeTruthy();

      fireEvent.changeText(screen.getByTestId("searchField"), "a");
      expect(screen.getByText("Type 2 or more characters to search")).toBeTruthy();

      fireEvent.changeText(screen.getByTestId("searchField"), "api");
      expect(screen.getByText("Searching")).toBeTruthy();

      await act(() => jest.advanceTimersByTimeAsync(250));

      expect(session.search).toHaveBeenCalledWith("a1", "api");
      fireEvent.press(screen.getByTestId("searchOption-svc_api"));

      expect(screen.queryByTestId("searchSheet")).toBeNull();
      expect(session.setViewerValue).toHaveBeenCalledWith("env", "svc_api");
    });

    it("keeps the label of a searched option once it is committed", async () => {
      const session = searchSession({
        status: "completed",
        options: [{ value: "svc_api", label: "API gateway" }],
      });
      const screen = renderSelect(
        { scope: "shared", search: { ref: "a1" }, onChange: { ref: "a0" } },
        session,
      );

      fireEvent.press(screen.getByRole("button"));
      fireEvent.changeText(screen.getByTestId("searchField"), "api");
      await act(() => jest.advanceTimersByTimeAsync(250));
      await act(async () => fireEvent.press(screen.getByTestId("searchOption-svc_api")));

      expect(screen.getByRole("button").props.accessibilityValue.text).toBe("API gateway");
    });

    it("says when nothing matches", async () => {
      const screen = renderSelect(
        { scope: "viewer", search: { ref: "a1" } },
        searchSession({ status: "completed", options: [] }),
      );

      fireEvent.press(screen.getByRole("button"));
      fireEvent.changeText(screen.getByTestId("searchField"), "zzz");
      await act(() => jest.advanceTimersByTimeAsync(250));

      expect(screen.getByText("No matches for “zzz”")).toBeTruthy();
    });

    it("says when search fails and retries the same query", async () => {
      const session = searchSession({ status: "failed" });
      const screen = renderSelect({ scope: "viewer", search: { ref: "a1" } }, session);

      fireEvent.press(screen.getByRole("button"));
      fireEvent.changeText(screen.getByTestId("searchField"), "api");
      await act(() => jest.advanceTimersByTimeAsync(250));

      expect(screen.getByText(m.integration_blocks_interactive_search_failed())).toBeTruthy();

      fireEvent.press(screen.getByText(m.common_actions_try_again()));

      expect(screen.getByText("Searching")).toBeTruthy();

      await act(() => jest.advanceTimersByTimeAsync(250));

      expect(session.search).toHaveBeenCalledTimes(2);
      expect(session.search).toHaveBeenLastCalledWith("a1", "api");
    });

    it("lists the suggestions while the query is short", () => {
      const screen = renderSelect(
        { scope: "viewer", search: { ref: "a1" }, options: ENVIRONMENTS },
        sessionWith(),
      );

      fireEvent.press(screen.getByRole("button"));

      expect(screen.getByTestId("searchOption-staging")).toBeTruthy();
      expect(screen.queryByText("Type 2 or more characters to search")).toBeNull();
    });
  });
});
