/// <reference types="jest" />

import type { PublicLinkEntry, PublicLinkSource } from "@reintersect/effect/publicLinks";
import type { NativeMenuItem } from "@/components/native/types";
import { m } from "@reintersect/copy/messages";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";
import { PublicLinkChip } from "./PublicLinkChip";
import { PublicLinkSheetProvider } from "./PublicLinkSheetProvider";
import { usePublicLinkMenuItem } from "./usePublicLinkMenuItem";

interface FakeSheetProps {
  open: boolean;
  source: PublicLinkSource;
  entry: PublicLinkEntry;
  onClose: () => void;
  onDismiss: () => void;
}

const mockStore = { link: undefined as unknown, shareable: false };
const mockSheet: { props?: FakeSheetProps } = {};
const mockRoute = { pathname: "/conversation/post-1" };

jest.mock("@reintersect/ui-react-native", () => ({ Text: require("react-native").Text }));
jest.mock("@/components/native/Icon", () => ({ Icon: () => null }));
jest.mock("@/lib/haptics", () => ({ haptics: { select: jest.fn() } }));
jest.mock("expo-router", () => ({ usePathname: () => mockRoute.pathname }));
jest.mock("@/hooks/publicLinks/usePublicLink", () => ({ usePublicLink: () => mockStore }));
jest.mock("@/hooks/publicLinks/usePublicLinkGate", () => ({
  usePublicLinkGate: () => ({ shareable: mockStore.shareable }),
}));
jest.mock("./PublicLinkSheet", () => ({
  PublicLinkSheet: (props: FakeSheetProps) => {
    mockSheet.props = props;
    return null;
  },
}));

const POST: PublicLinkSource = {
  kind: "post",
  postId: "post-1",
  teamId: "team-1",
  replyCount: 0,
  unsupported: false,
};

const menuHolder: { item?: NativeMenuItem | null } = {};

const MenuProbe = ({ source }: { source: PublicLinkSource | undefined }) => {
  menuHolder.item = usePublicLinkMenuItem(source, "post_menu");
  return <Text>{menuHolder.item?.label ?? "none"}</Text>;
};

beforeEach(() => {
  mockStore.link = undefined;
  mockStore.shareable = false;
  mockSheet.props = undefined;
  mockRoute.pathname = "/conversation/post-1";
  menuHolder.item = undefined;
});

describe("PublicLinkChip", () => {
  it("renders nothing until the item has a public link", () => {
    mockStore.shareable = true;
    render(
      <PublicLinkSheetProvider>
        <PublicLinkChip source={POST} entry="post_chip" />
      </PublicLinkSheetProvider>,
    );

    expect(screen.queryByTestId("publicLinkChip")).toBeNull();
  });

  it("shows Public without an action to anyone who cannot manage the link", () => {
    mockStore.link = { id: "link-1" };
    render(
      <PublicLinkSheetProvider>
        <PublicLinkChip source={POST} entry="post_chip" />
      </PublicLinkSheetProvider>,
    );

    expect(screen.getByText(m.public_links_chip())).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
    fireEvent.press(screen.getByTestId("publicLinkChip"));
    expect(mockSheet.props).toBeUndefined();
  });

  it("opens the share sheet from the chip while sharing is allowed", () => {
    mockStore.link = { id: "link-1" };
    mockStore.shareable = true;
    render(
      <PublicLinkSheetProvider>
        <PublicLinkChip source={POST} entry="post_chip" />
      </PublicLinkSheetProvider>,
    );

    fireEvent.press(screen.getByRole("button", { name: m.public_links_chip_manage() }));
    expect(mockSheet.props).toMatchObject({ open: true, source: POST, entry: "post_chip" });

    act(() => mockSheet.props?.onClose());
    expect(mockSheet.props?.open).toBe(false);
  });
});

describe("usePublicLinkMenuItem", () => {
  it("offers nothing unless the person can share publicly", () => {
    mockStore.link = { id: "link-1" };
    render(
      <PublicLinkSheetProvider>
        <MenuProbe source={POST} />
      </PublicLinkSheetProvider>,
    );

    expect(menuHolder.item).toBeNull();
  });

  it("offers Share publicly with the globe and opens the sheet from that entry", () => {
    mockStore.shareable = true;
    render(
      <PublicLinkSheetProvider>
        <MenuProbe source={POST} />
      </PublicLinkSheetProvider>,
    );

    expect(menuHolder.item).toMatchObject({ label: m.public_links_menu_share(), icon: "globe" });

    act(() => menuHolder.item?.onPress?.());
    expect(mockSheet.props).toMatchObject({ open: true, source: POST, entry: "post_menu" });
  });

  it("closes the sheet once the person navigates elsewhere", () => {
    mockStore.shareable = true;
    const view = render(
      <PublicLinkSheetProvider>
        <MenuProbe source={POST} />
      </PublicLinkSheetProvider>,
    );

    act(() => menuHolder.item?.onPress?.());
    expect(mockSheet.props?.open).toBe(true);

    mockRoute.pathname = "/agent/chat-1";
    view.rerender(
      <PublicLinkSheetProvider>
        <MenuProbe source={POST} />
      </PublicLinkSheetProvider>,
    );

    expect(mockSheet.props?.open).toBe(false);
  });

  it("offers nothing without a source", () => {
    mockStore.shareable = true;
    render(
      <PublicLinkSheetProvider>
        <MenuProbe source={undefined} />
      </PublicLinkSheetProvider>,
    );

    expect(menuHolder.item).toBeNull();
  });
});
