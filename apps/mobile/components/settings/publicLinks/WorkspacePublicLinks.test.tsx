/// <reference types="jest" />

import type { ReactElement, ReactNode } from "react";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { DateTime } from "effect";
import { confirmDestructive } from "@/lib/confirm";
import { WorkspacePublicLinks } from "./WorkspacePublicLinks";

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

interface FakeRecapPage {
  recaps: unknown[];
  nextCursor: string | null;
}

interface FakeRecapsQuery {
  data: { pages: FakeRecapPage[] } | undefined;
  isSuccess: boolean;
  isError: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
}

interface FakeInfiniteOptions {
  enabled: boolean;
  getNextPageParam: (page: FakeRecapPage) => string | undefined;
}

interface FakeCountsQuery {
  isSuccess: boolean;
  data: { links: number; recaps: number } | undefined;
}

type QueryState = [unknown, { type: "unknown" | "complete" | "error" }];

const TOKEN = "a".repeat(43);

const mockQueries: Record<string, QueryState> = {};
const mockQueryCalls: FakeQuery[] = [];
const mockMenus: Record<string, NativeMenuItem[]> = {};
const mockList: { onEndReached?: () => void } = {};
const mockRecaps: { current: FakeRecapsQuery; options?: FakeInfiniteOptions } = {
  current: {
    data: undefined,
    isSuccess: false,
    isError: false,
    hasNextPage: false,
    isFetchingNextPage: false,
  },
};
const mockCounts: { current: FakeCountsQuery; enabled?: boolean } = {
  current: { isSuccess: false, data: undefined },
};
const mockFetchNextPage = jest.fn();
const mockMutate = jest.fn();
const mockStopRecap = jest.fn();
const mockResetQueries = jest.fn();
const mockInvalidateQueries = jest.fn();
const mockDismissTo = jest.fn();
const mockMe = { me: { id: "me" } as object | undefined, isAdminOrOwner: true };

jest.mock("@sentry/react-native", () => ({ captureException: jest.fn() }));
jest.mock("@reintersect/database/zero/react", () => ({
  useQuery: (query: FakeQuery | false) => {
    if (query === false) return [undefined, { type: "unknown" }];
    mockQueryCalls.push(query);
    return mockQueries[query.name];
  },
  useZero: () => ({ mutate: mockMutate }),
}));
jest.mock("@reintersect/zero", () => ({
  PUBLIC_LINKS_PAGE_SIZE: 2,
  getWorkspacePublicLinksPageQuery: (args: object) => ({ name: "workspaceLinks", args }),
  queries: { orgs: { current: () => ({ name: "org" }) } },
  mutators: {
    publicLinks: { stop: (args: object) => ({ name: "publicLinks.stop", args }) },
    org: {
      setPublicLinksEnabled: (args: object) => ({ name: "org.setPublicLinksEnabled", args }),
    },
  },
}));
jest.mock("@tanstack/react-query", () => ({
  useQuery: (options: { enabled: boolean }) => {
    mockCounts.enabled = options.enabled;
    return mockCounts.current;
  },
  useInfiniteQuery: (options: FakeInfiniteOptions) => {
    mockRecaps.options = options;
    return { ...mockRecaps.current, fetchNextPage: mockFetchNextPage };
  },
  useMutation: () => ({ mutate: mockStopRecap }),
  useQueryClient: () => ({
    resetQueries: mockResetQueries,
    invalidateQueries: mockInvalidateQueries,
  }),
}));
jest.mock("@/lib/effect/client", () => ({
  eq: {
    queryOptions: (options: object) => options,
    infiniteQueryOptions: (options: object) => options,
    mutationOptions: (options: object) => options,
  },
}));
jest.mock("@/lib/effect/api", () => ({ APIClient: {} }));
jest.mock("@reintersect/ui-react-native", () => {
  const { Text, View } = require("react-native") as typeof import("react-native");
  return {
    Skeleton: View,
    Text,
    cn: (...classes: unknown[]) => classes.filter(Boolean).join(" "),
  };
});
jest.mock("@legendapp/list/react-native", () => {
  const { View } = require("react-native") as typeof import("react-native");
  return {
    LegendList: ({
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
  useRouter: () => ({ push: jest.fn(), dismissTo: mockDismissTo }),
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
jest.mock("@/components/native/Icon", () => ({ Icon: () => null, useIconColor: () => "#000000" }));
jest.mock("@/components/calls/callLinks", () => ({
  publicRecapUrl: (token: string) => `https://shared.test/call/${token}`,
}));
jest.mock("@/lib/constants", () => ({ SHARE_URL: "https://shared.test" }));
jest.mock("@/lib/confirm", () => ({ confirmDestructive: jest.fn() }));
jest.mock("@/lib/toast", () => ({ showToast: jest.fn() }));
jest.mock("@/lib/haptics", () => ({ haptics: { select: jest.fn(), success: jest.fn() } }));
jest.mock("@/hooks/useTheme", () => ({ useTheme: () => ({}) }));
jest.mock("@/hooks/useStatusColor", () => ({ useStatusColor: () => "#16a34a" }));
jest.mock("@/hooks/useZeroConnection", () => ({
  useZeroConnection: () => ({ online: true, offline: false }),
}));
jest.mock("@/hooks/useAgentNoun", () => ({
  useAgentNoun: () => ({ title: "Agent", indefinite: "an agent", lower: "agent" }),
}));
jest.mock("@/hooks/useMe", () => ({ useMe: () => mockMe }));
jest.mock("@/hooks/publicLinks/usePublicLinksFlag", () => ({
  usePublicLinksFlag: () => ({ enabled: true, resolved: true }),
}));

const link = (id: string) => ({
  id,
  kind: "post",
  token: TOKEN,
  title: `Pricing ${id}`,
  postId: "post-1",
  agentConversationId: null,
  createdAt: 1000,
  snapshotAt: 1000,
  team: undefined,
  createdBy: { id: "member-1", user: { name: "Ana Kim" } },
});

const RECAP = {
  callId: "call-7",
  token: "recap-token",
  title: "Board prep",
  sharedAt: DateTime.unsafeMake(2500),
  sharedBy: {
    memberId: "member-2",
    name: "Theo Laurent",
    image: null,
    imageTransformedAt: null,
  },
  circle: null,
};

const loadedRecaps = (pages: FakeRecapPage[]): FakeRecapsQuery => ({
  data: { pages },
  isSuccess: true,
  isError: false,
  hasNextPage: pages.at(-1)?.nextCursor !== null,
  isFetchingNextPage: false,
});

const counted = (links: number, recaps: number): FakeCountsQuery => ({
  isSuccess: true,
  data: { links, recaps },
});

const switchRow = () => screen.getByTestId("workspacePublicLinksSwitch");

const confirmCall = () => jest.mocked(confirmDestructive).mock.calls.at(-1)?.[0];

const lastLinksCall = () => mockQueryCalls.filter(({ name }) => name === "workspaceLinks").at(-1);

const menuItem = (id: string, label: string) =>
  mockMenus[`publicLinkRowMenu-${id}`]
    ?.flatMap((group) => group.submenu ?? [])
    .find((item) => item.label === label);

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

beforeEach(() => {
  mockQueries.org = [{ publicLinksEnabled: true }, { type: "complete" }];
  mockQueries.workspaceLinks = [[link("link-1"), link("link-2")], { type: "complete" }];
  mockQueryCalls.length = 0;
  mockRecaps.current = loadedRecaps([{ recaps: [RECAP], nextCursor: null }]);
  mockRecaps.options = undefined;
  mockCounts.current = counted(2, 1);
  mockCounts.enabled = undefined;
  mockMe.me = { id: "me" };
  mockMe.isAdminOrOwner = true;
  mockMutate.mockReset();
  mockMutate.mockImplementation(() => ({
    client: Promise.resolve({ type: "success" }),
    server: Promise.resolve({ type: "success" }),
  }));
  mockStopRecap.mockReset();
  mockResetQueries.mockReset();
  mockInvalidateQueries.mockReset();
  mockFetchNextPage.mockReset();
  mockDismissTo.mockReset();
  jest.mocked(confirmDestructive).mockReset();
  for (const key of Object.keys(mockMenus)) delete mockMenus[key];
});

describe("WorkspacePublicLinks switch", () => {
  it("confirms turning public links off with the server's count of links and recap links", () => {
    render(<WorkspacePublicLinks />);

    expect(mockCounts.enabled).toBe(true);
    expect(screen.getByText("3")).toBeTruthy();

    fireEvent(switchRow(), "valueChange", false);

    expect(confirmCall()).toMatchObject({
      title: m.public_links_admin_disable_title(),
      message: m.public_links_admin_disable_body({ count: 3 }),
      confirmLabel: m.public_links_admin_disable_action(),
    });
    expect(mockMutate).not.toHaveBeenCalled();
    expect(switchRow().props.value).toBe(true);

    act(() => confirmCall()?.onConfirm());
    expect(mockMutate).toHaveBeenCalledWith({
      name: "org.setPublicLinksEnabled",
      args: { enabled: false },
    });
  });

  it("says nothing will stop working when there are no links", () => {
    mockCounts.current = counted(0, 0);
    render(<WorkspacePublicLinks />);

    fireEvent(switchRow(), "valueChange", false);

    expect(confirmCall()?.message).toBe(m.public_links_admin_disable_body_none());
  });

  it("drops the count while it is loading or when it failed", () => {
    mockCounts.current = { isSuccess: false, data: undefined };
    const view = render(<WorkspacePublicLinks />);

    fireEvent(switchRow(), "valueChange", false);
    expect(confirmCall()?.message).toBe(m.public_links_admin_disable_body_all());

    mockCounts.current = { isSuccess: false, data: { links: 4, recaps: 0 } };
    view.rerender(<WorkspacePublicLinks />);

    fireEvent(switchRow(), "valueChange", false);
    expect(confirmCall()?.message).toBe(m.public_links_admin_disable_body_all());
  });

  it("turns public links on without asking", () => {
    mockQueries.org = [{ publicLinksEnabled: false }, { type: "complete" }];
    render(<WorkspacePublicLinks />);

    expect(screen.getByText(m.public_links_admin_off_hint())).toBeTruthy();
    expect(screen.queryByTestId("segment-links")).toBeNull();
    expect(lastLinksCall()).toBeUndefined();
    expect(mockCounts.enabled).toBe(false);
    expect(mockRecaps.options?.enabled).toBe(false);

    fireEvent(switchRow(), "valueChange", true);

    expect(confirmDestructive).not.toHaveBeenCalled();
    expect(mockResetQueries).toHaveBeenCalledWith({ queryKey: ["workspace", "public-recaps"] });
    expect(mockResetQueries).toHaveBeenCalledWith({
      queryKey: ["workspace", "public-links", "count"],
    });
    expect(mockMutate).toHaveBeenCalledWith({
      name: "org.setPublicLinksEnabled",
      args: { enabled: true },
    });
  });
});

describe("WorkspacePublicLinks lists", () => {
  it("pages every link newest first with its sharer, and fetches recaps only on their tab", () => {
    render(<WorkspacePublicLinks />);

    expect(lastLinksCall()?.args).toEqual({ dir: "backward", limit: 2, start: null });
    expect(screen.getByTestId("publicLinkRow-link-1")).toBeTruthy();
    expect(screen.getAllByText(/Ana Kim/)).toHaveLength(2);
    expect(mockRecaps.options?.enabled).toBe(false);

    act(() => mockList.onEndReached?.());
    expect(lastLinksCall()?.args?.limit).toBe(4);

    fireEvent.press(screen.getByTestId("segment-recaps"));

    expect(mockRecaps.options?.enabled).toBe(true);
    expect(screen.getByTestId("publicLinkRow-call-7")).toBeTruthy();
    expect(screen.getByText(/Theo Laurent/)).toBeTruthy();
    expect(screen.queryByTestId("publicLinkRow-link-1")).toBeNull();
  });

  it("follows the recap cursor until the last page", () => {
    mockRecaps.current = loadedRecaps([{ recaps: [RECAP], nextCursor: "2500.call-7" }]);
    const view = render(<WorkspacePublicLinks />);

    fireEvent.press(screen.getByTestId("segment-recaps"));

    expect(mockRecaps.options?.getNextPageParam({ recaps: [], nextCursor: "2500.call-7" })).toBe(
      "2500.call-7",
    );
    expect(mockRecaps.options?.getNextPageParam({ recaps: [], nextCursor: null })).toBeUndefined();

    act(() => mockList.onEndReached?.());
    expect(mockFetchNextPage).toHaveBeenCalledTimes(1);

    mockRecaps.current = loadedRecaps([
      { recaps: [RECAP], nextCursor: "2500.call-7" },
      { recaps: [{ ...RECAP, callId: "call-8" }], nextCursor: null },
    ]);
    view.rerender(<WorkspacePublicLinks />);

    expect(screen.getByTestId("publicLinkRow-call-8")).toBeTruthy();

    act(() => mockList.onEndReached?.());
    expect(mockFetchNextPage).toHaveBeenCalledTimes(1);
  });

  it("shows the recap tab's loading, failed and empty states", () => {
    mockRecaps.current = {
      data: undefined,
      isSuccess: false,
      isError: false,
      hasNextPage: false,
      isFetchingNextPage: false,
    };
    const view = render(<WorkspacePublicLinks />);

    fireEvent.press(screen.getByTestId("segment-recaps"));
    expect(screen.getByTestId("publicLinksLoading")).toBeTruthy();

    mockRecaps.current = { ...mockRecaps.current, isError: true };
    view.rerender(<WorkspacePublicLinks />);
    expect(screen.getByText(m.public_links_settings_load_failed())).toBeTruthy();

    mockRecaps.current = loadedRecaps([{ recaps: [], nextCursor: null }]);
    view.rerender(<WorkspacePublicLinks />);
    expect(
      screen.getByText(
        `${m.public_links_admin_recaps_empty_title()} ${m.public_links_admin_recaps_empty_body()}`,
      ),
    ).toBeTruthy();
  });

  it("stops a recap link through the workspace endpoint and other links through Zero", async () => {
    render(<WorkspacePublicLinks />);

    act(() => menuItem("link-1", m.public_links_dialog_stop())?.onPress?.());
    await flush();

    expect(mockMutate).toHaveBeenCalledWith({ name: "publicLinks.stop", args: { id: "link-1" } });
    expect(mockInvalidateQueries).toHaveBeenCalledWith({
      queryKey: ["workspace", "public-links", "count"],
    });

    fireEvent.press(screen.getByTestId("segment-recaps"));
    act(() => menuItem("call-7", m.public_links_dialog_stop())?.onPress?.());

    expect(mockStopRecap).toHaveBeenCalledWith("call-7");
  });

  it("says the setting failed to load", () => {
    mockQueries.org = [undefined, { type: "error" }];
    render(<WorkspacePublicLinks />);

    expect(screen.getByText(m.public_links_settings_load_failed())).toBeTruthy();
    expect(screen.queryByTestId("workspacePublicLinksSwitch")).toBeNull();
  });

  it("sends members who are not admins back to settings", () => {
    mockMe.isAdminOrOwner = false;
    render(<WorkspacePublicLinks />);

    expect(mockDismissTo).toHaveBeenCalledWith("/settings");
    expect(screen.queryByTestId("workspacePublicLinksSwitch")).toBeNull();
  });

  it("waits for your role before deciding", () => {
    mockMe.me = undefined;
    mockMe.isAdminOrOwner = false;
    render(<WorkspacePublicLinks />);

    expect(mockDismissTo).not.toHaveBeenCalled();
    expect(screen.queryByTestId("workspacePublicLinksSwitch")).toBeNull();
  });
});
