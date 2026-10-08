/// <reference types="jest" />
import { act, renderHook } from "@testing-library/react-native";
import { useDraftField } from "./useDraftField";

describe("useDraftField", () => {
  it("retains edits until their server result is acknowledged", () => {
    const { result, rerender } = renderHook(
      ({ saved }: { saved: string }) => useDraftField(saved),
      {
        initialProps: { saved: "Original" },
      },
    );

    act(() => result.current.onChange("Changed"));
    expect(result.current).toMatchObject({ value: "Changed", dirty: true });

    act(() => result.current.acknowledge("Changed"));
    expect(result.current).toMatchObject({ value: "Changed", dirty: false });

    rerender({ saved: "Changed" });
    expect(result.current).toMatchObject({ value: "Changed", dirty: false });
  });

  it("does not clear a newer edit when an older save is acknowledged", () => {
    const { result, rerender } = renderHook(
      ({ saved }: { saved: string }) => useDraftField(saved),
      {
        initialProps: { saved: "Original" },
      },
    );

    act(() => result.current.onChange("First edit"));
    act(() => result.current.onChange("Newer edit"));
    act(() => result.current.acknowledge("First edit"));
    rerender({ saved: "First edit" });

    expect(result.current).toMatchObject({ value: "Newer edit", dirty: true });
  });

  it("keeps the draft when an optimistic value rolls back", () => {
    const { result, rerender } = renderHook(
      ({ saved }: { saved: string }) => useDraftField(saved),
      {
        initialProps: { saved: "Original" },
      },
    );

    act(() => result.current.onChange("Changed"));
    rerender({ saved: "Changed" });
    rerender({ saved: "Original" });

    expect(result.current).toMatchObject({ value: "Changed", dirty: true });
  });
});
