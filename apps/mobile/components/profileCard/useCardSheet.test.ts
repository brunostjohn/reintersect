/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides its globals in this test environment.

import { act, renderHook } from "@testing-library/react-native";
import { publishRouteSnapshot } from "@/lib/routeSnapshot";
import { useCardSheet } from "./useCardSheet";

const DM = { pathname: "/person/member-1", segments: ["(app)", "person", "[id]"] };

const AGENT = { pathname: "/agent/chat-1", segments: ["(app)", "agent", "[id]"] };

beforeEach(() => {
  publishRouteSnapshot(DM);
});

describe("useCardSheet", () => {
  it("keeps open stable across renders and route changes", () => {
    const { result, rerender } = renderHook(() => useCardSheet<string>());
    const { open } = result.current;

    rerender({});
    act(() => publishRouteSnapshot(AGENT));

    expect(result.current.open).toBe(open);
  });

  it("shows the sheet only on the route it was opened from", () => {
    const { result } = renderHook(() => useCardSheet<string>());

    act(() => result.current.open("member-2"));

    expect(result.current.sheet).toMatchObject({ request: "member-2", open: true });

    act(() => publishRouteSnapshot(AGENT));

    expect(result.current.sheet?.open).toBe(false);

    act(() => publishRouteSnapshot(DM));

    expect(result.current.sheet?.open).toBe(true);
  });

  it("closes, then forgets the request once dismissed", () => {
    const { result } = renderHook(() => useCardSheet<string>());

    act(() => result.current.open("member-2"));
    act(() => result.current.sheet?.onClose());

    expect(result.current.sheet?.open).toBe(false);

    act(() => result.current.sheet?.onDismiss());

    expect(result.current.sheet).toBeNull();
  });
});
