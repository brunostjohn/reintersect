/// <reference types="jest" />

import type { ReactElement, ReactNode } from "react";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { act, fireEvent, render, screen, within } from "@testing-library/react-native";
import { copyPublicLink, sharePublicLink } from "@/components/publicLinks/publicLinkActions";
import { haptics } from "@/lib/haptics";
import { PersonalPublicLinks } from "./PersonalPublicLinks";

interface FakeQuery {
  name: string;
  args?: { dir: string; limit: number; start: null };
}

interface FakeListProps {
  testID: string;
  data: ReadonlyArray<{ id: string }>;
  renderItem: (info: { item: unknown; index: number }) => ReactNode;
  ListHeaderComponent?: ReactNode;
  ListEmptyComponent?: ReactNode;
  onEndReached?: () => void;
}

interface FakeSegmentsProps {
  options: ReadonlyArray<{ value: string; label: string }>;
  onSelect: (value: string) => void;
}

type QueryState = [unknown, { type: "unknown" | "complete" | "error" }];

const TOKEN = "a".repeat(43);
const MOCK_NOW = Date.UTC(2026, 9, 8, 12);
const HOUR_MS = 3_600_000;
const TEAM = { name: "Product", emoji: "🦊" };

const mockQueries: Record<string, QueryState> = {};
const mockQueryCalls: FakeQuery[] = [];
const mockMenus: Record<string, NativeMenuItem[]> = {};
const mockList: { onEndReached?: () => void } = {};
const mockMutate = jest.fn();
const mockPush = jest.fn();
const mockDismissTo = jest.fn();
const mockToast = jest.fn();
const mockFlag = { enabled: true, resolved: true };

jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: (query: FakeQuery) => {
    mockQueryCalls.push(query);
    return mockQueries[query.name];
  },
  useZero: () => ({ mutate: mockMutate }),
}));
jest.mock("@reintersect/zero", () => ({
  PUBLIC_LINKS_PAGE_SIZE: 2,
  getMyPublicLinksPageQuery: (args: object) => ({ name: "myLinks", args }),
  getMyPublicRecapsPageQuery: (args: object) => ({ name: "myRecaps", args }),
  queries: { orgs: { current: () => ({ name: "org" }) } },
  mutators: {
    publicLinks: { stop: (args: object) => ({ name: "publicLinks.stop", args }) },
    calls: { unshareRecap: (args: object) => ({ name: "calls.unshareRecap", args }) },
  },
}));
jest.mock("@reintersect/ui-react-native", () => {
  const { Text, View } = require("react-native") as typeof import("react-native");
  return {
    Skeleton: View,
    Text,
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
  };
});
jest.mock("@shopify/flash-list", () => {
  const { View } = require("react-native") as typeof import("react-native");
  return {
    FlashList: ({
      testID,
      data,
      renderItem,
      ListHeaderComponent,
      ListEmptyComponent,
      onEndReached,
    }: FakeListProps) => {
      mockList.onEndReached = onEndReached;
      return (
        <View testID={testID}>
          {ListHeaderComponent}
          {data.length === 0
            ? ListEmptyComponent
            : data.map((item, index) => <View key={item.id}>{renderItem({ item, index })}</View>)}
        </View>
      );
    },
  };
});
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  default: { View: require("react-native").View },
  useAnimatedStyle: (style: () => object) => style(),
  withTiming: (value: unknown) => value,
}));
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useRouter: () => ({ push: mockPush, dismissTo: mockDismissTo }),
}));
jest.mock("@/components/native/SegmentedControl", () => ({
  SegmentedControl: ({ options, onSelect }: FakeSegmentsProps) => {
    const { Pressable, Text } = require("react-native") as typeof import("react-native");
    return options.map((option) => (
      <Pressable
        key={option.value}
        testID={`segment-${option.value}`}
        onPress={() => onSelect(option.value)}
      >
        <Text>{option.label}</Text>
      </Pressable>
    ));
  },
}));
jest.mock("@/components/native/NativeContextMenu", () => ({
  NativeContextMenu: ({ children }: { children: ReactNode }) => children,
}));
jest.mock("@/components/menus/NativeDropdown", () => ({
  NativeDropdown: ({ items, children }: { items: NativeMenuItem[]; children: ReactElement }) => {
    mockMenus[(children.props as { testID: string }).testID] = items;
    return children;
  },
}));
jest.mock("@/components/settings/SettingsControls", () => ({
  SettingsMessageRow: ({ title, description }: { title: string; description?: string }) => {
    const { Text } = require("react-native") as typeof import("react-native");
    return <Text>{[title, description].filter(Boolean).join(" ")}</Text>;
  },
}));
jest.mock("@/components/publicLinks/publicLinkActions", () => ({
  copyPublicLink: jest.fn(() => Promise.resolve(true)),
  sharePublicLink: jest.fn(() => Promise.resolve()),
}));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/components/calls/useNow", () => ({ useNow: () => MOCK_NOW }));
jest.mock("@/components/calls/callLinks", () => ({
  publicRecapUrl: (token: string) => `https://shared.test/call/${token}`,
}));
jest.mock("@/lib/constants", () => ({ SHARE_URL: "https://shared.test" }));
jest.mock("@/lib/toast", () => ({ showToast: (toast: unknown) => mockToast(toast) }));
jest.mock("@/lib/haptics", () => ({ haptics: { select: jest.fn(), success: jest.fn() } }));
jest.mock("@/hooks/useTheme", () => ({ useTheme: () => ({}) }));
jest.mock("@/hooks/useStatusColor", () => ({ useStatusColor: () => "#16a34a" }));
jest.mock("@/hooks/useZeroConnection", () => ({
  useZeroConnection: () => ({ online: true, offline: false }),
}));
jest.mock("@/hooks/useAgentNoun", () => ({
  useAgentNoun: () => ({ title: "Agent", indefinite: "an agent", lower: "agent" }),
}));
jest.mock("@/hooks/useMe", () => ({ useMe: () => ({ me: { id: "me" }, isAdminOrOwner: false }) }));
jest.mock("@/hooks/publicLinks/usePublicLinksFlag", () => ({ usePublicLinksFlag: () => mockFlag }));

const link = (id: string, hoursAgo: number) => ({
  id,
  kind: "post",
  token: TOKEN,
  title: `Pricing ${id}`,
  postId: "post-1",
  agentConversationId: null,
  createdAt: MOCK_NOW - hoursAgo * HOUR_MS,
  snapshotAt: MOCK_NOW - hoursAgo * HOUR_MS,
  team: TEAM,
  createdBy: null,
});

const RECAP = {
  id: "call-1",
  title: "Weekly sync",
  recapShareToken: "recap-token",
  recapSharedAt: MOCK_NOW - 3 * HOUR_MS,
  createdAt: MOCK_NOW - 4 * HOUR_MS,
  team: TEAM,
};

const settled = (rows: unknown[]): QueryState => [rows, { type: "complete" }];

const lastCall = (name: string) => mockQueryCalls.filter((call) => call.name === name).at(-1);

const menuItem = (id: string, label: string) =>
  mockMenus[`publicLinkRowMenu-${id}`]
    ?.flatMap((group) => group.submenu ?? [])
    .find((item) => item.label === label);

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

beforeEach(() => {
  mockQueries.myLinks = settled([link("link-post", 2)]);
  mockQueries.myRecaps = settled([RECAP]);
  mockQueries.org = [{ publicLinksEnabled: true }, { type: "complete" }];
  mockQueryCalls.length = 0;
  mockFlag.enabled = true;
  mockFlag.resolved = true;
  mockMutate.mockReset();
  mockMutate.mockImplementation(() => ({
    client: Promise.resolve({ type: "success" }),
    server: Promise.resolve({ type: "success" }),
  }));
  mockPush.mockReset();
  mockDismissTo.mockReset();
  mockToast.mockReset();
  jest.mocked(copyPublicLink).mockClear();
  jest.mocked(sharePublicLink).mockClear();
  jest.mocked(haptics.success).mockClear();
  for (const key of Object.keys(mockMenus)) delete mockMenus[key];
});

describe("PersonalPublicLinks tabs", () => {
  it("lists your links newest first from the paged query, with kind, circle and when you shared", () => {
    render(<PersonalPublicLinks />);

    expect(lastCall("myLinks")?.args).toEqual({ dir: "backward", limit: 2, start: null });
    expect(screen.getByTestId("publicLinkRow-link-post")).toBeTruthy();
    expect(
      screen.getByText(
        [
          m.public_links_row_kind_post(),
          "🦊 Product",
          m.public_links_row_shared({ time: m.ui_timestamp_hours_ago({ count: 2 }) }),
        ].join(" · "),
      ),
    ).toBeTruthy();
    expect(screen.queryByTestId("publicLinkRow-call-1")).toBeNull();
  });

  it("switches to your call recap links and back", () => {
    render(<PersonalPublicLinks />);

    fireEvent.press(screen.getByTestId("segment-recaps"));

    expect(lastCall("myRecaps")?.args).toEqual({ dir: "backward", limit: 2, start: null });
    expect(screen.getByTestId("publicLinkRow-call-1")).toBeTruthy();
    expect(screen.queryByTestId("publicLinkRow-link-post")).toBeNull();

    fireEvent.press(screen.getByTestId("publicLinkRow-call-1"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/call/[callId]/summary",
      params: { callId: "call-1" },
    });

    fireEvent.press(screen.getByTestId("segment-links"));
    expect(screen.getByTestId("publicLinkRow-link-post")).toBeTruthy();
  });

  it("asks for the next page when the list nears its end", () => {
    mockQueries.myLinks = settled([link("first", 1), link("second", 2)]);
    render(<PersonalPublicLinks />);

    act(() => mockList.onEndReached?.());

    expect(lastCall("myLinks")?.args).toEqual({ dir: "backward", limit: 4, start: null });
  });

  it("stops paging once a page comes back short", () => {
    render(<PersonalPublicLinks />);

    act(() => mockList.onEndReached?.());

    expect(lastCall("myLinks")?.args?.limit).toBe(2);
  });
});

describe("PersonalPublicLinks rows", () => {
  it("copies with a check on the row's menu button and a success haptic, never a toast", async () => {
    jest.useFakeTimers();
    render(<PersonalPublicLinks />);

    const check = () =>
      within(screen.getByTestId("publicLinkRowMenu-link-post")).getByTestId("copyFeedbackCheck");

    expect(check()).toHaveStyle({ opacity: 0 });

    act(() => menuItem("link-post", m.common_actions_copy_link())?.onPress?.());
    await act(() => Promise.resolve());

    expect(copyPublicLink).toHaveBeenCalledWith({
      url: `https://shared.test/post/${TOKEN}`,
      event: { link_kind: "post", target_link_id: "link-post", link_surface: "settings_personal" },
    });
    expect(check()).toHaveStyle({ opacity: 1 });
    expect(haptics.success).toHaveBeenCalledTimes(1);
    expect(mockToast).not.toHaveBeenCalled();

    act(() => jest.advanceTimersByTime(1200));
    expect(check()).toHaveStyle({ opacity: 0 });
    jest.useRealTimers();
  });

  it("keeps a tap on the row's menu button for the menu instead of opening the source", () => {
    render(<PersonalPublicLinks />);

    fireEvent.press(screen.getByTestId("publicLinkRowMenu-link-post"));
    expect(mockPush).not.toHaveBeenCalled();

    fireEvent.press(screen.getByTestId("publicLinkRow-link-post"));
    expect(mockPush).toHaveBeenCalledWith({
      pathname: "/conversation/[id]",
      params: { id: "post-1" },
    });
  });

  it("shows no check when the copy failed", async () => {
    jest.mocked(copyPublicLink).mockResolvedValueOnce(false);
    render(<PersonalPublicLinks />);

    act(() => menuItem("link-post", m.common_actions_copy_link())?.onPress?.());
    await flush();

    expect(haptics.success).not.toHaveBeenCalled();
    expect(
      within(screen.getByTestId("publicLinkRowMenu-link-post")).getByTestId("copyFeedbackCheck"),
    ).toHaveStyle({ opacity: 0 });
  });

  it("shares the recap's public URL from its row menu", () => {
    render(<PersonalPublicLinks />);
    fireEvent.press(screen.getByTestId("segment-recaps"));

    act(() => menuItem("call-1", m.common_actions_share())?.onPress?.());

    expect(sharePublicLink).toHaveBeenCalledWith({
      url: "https://shared.test/call/recap-token",
      event: {
        link_kind: "callRecap",
        target_link_id: "call-1",
        link_surface: "settings_personal",
      },
    });
  });

  it("stops a link with the public link mutator and a recap with the recap mutator", async () => {
    render(<PersonalPublicLinks />);

    const stopLink = menuItem("link-post", m.public_links_dialog_stop());

    expect(stopLink).toMatchObject({ destructive: true, icon: "link-2-off" });
    act(() => stopLink?.onPress?.());
    fireEvent.press(screen.getByTestId("segment-recaps"));
    act(() => menuItem("call-1", m.public_links_dialog_stop())?.onPress?.());
    await flush();

    expect(mockMutate.mock.calls).toEqual([
      [{ name: "publicLinks.stop", args: { id: "link-post" } }],
      [{ name: "calls.unshareRecap", args: { callId: "call-1" } }],
    ]);
    expect(mockToast).not.toHaveBeenCalled();
  });

  it("says so when stopping fails", async () => {
    mockMutate.mockImplementation(() => ({
      client: Promise.resolve({ type: "success" }),
      server: Promise.resolve({ type: "error", error: { message: "nope" } }),
    }));
    render(<PersonalPublicLinks />);

    act(() => menuItem("link-post", m.public_links_dialog_stop())?.onPress?.());
    await flush();

    expect(mockToast).toHaveBeenCalledWith({ kind: "error", title: m.public_links_stop_failed() });
  });
});

describe("PersonalPublicLinks states", () => {
  it("notes when an admin turned public links off", () => {
    mockQueries.org = [{ publicLinksEnabled: false }, { type: "complete" }];
    render(<PersonalPublicLinks />);

    expect(screen.getByText(m.public_links_settings_off_notice())).toBeTruthy();
  });

  it("shows skeleton rows while nothing has synced, then each tab's empty state", () => {
    mockQueries.myLinks = [[], { type: "unknown" }];
    const view = render(<PersonalPublicLinks />);

    expect(screen.getByTestId("publicLinksLoading")).toBeTruthy();

    mockQueries.myLinks = settled([]);
    view.rerender(<PersonalPublicLinks />);

    expect(
      screen.getByText(
        `${m.public_links_settings_empty_title()} ${m.public_links_settings_empty_body({ nounIndefinite: "an agent" })}`,
      ),
    ).toBeTruthy();

    mockQueries.myRecaps = settled([]);
    fireEvent.press(screen.getByTestId("segment-recaps"));

    expect(
      screen.getByText(
        `${m.public_links_settings_recaps_empty_title()} ${m.public_links_settings_recaps_empty_body()}`,
      ),
    ).toBeTruthy();
  });

  it("says the list failed to load when the tab's query fails", () => {
    mockQueries.myRecaps = [[], { type: "error" }];
    render(<PersonalPublicLinks />);

    expect(screen.queryByText(m.public_links_settings_load_failed())).toBeNull();

    fireEvent.press(screen.getByTestId("segment-recaps"));

    expect(screen.getByText(m.public_links_settings_load_failed())).toBeTruthy();
  });

  it("leaves the page when the public links flag is off", () => {
    mockFlag.enabled = false;
    render(<PersonalPublicLinks />);

    expect(mockDismissTo).toHaveBeenCalledWith("/settings");
    expect(screen.queryByTestId("publicLinksSettingsScreen")).toBeNull();
  });
});
