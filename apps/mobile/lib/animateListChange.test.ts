/// <reference types="jest" />
// biome-ignore-all lint/correctness/noUndeclaredVariables: Jest provides these globals in the native test runtime.

import { renderHook } from "@testing-library/react-native";
import { LayoutAnimation } from "react-native";
import { animateListChange, useListChangeAnimation } from "./animateListChange";

const mockMotion = { reduced: false, focused: true };

jest.mock("react-native-reanimated", () => ({
  useReducedMotion: () => mockMotion.reduced,
}));
jest.mock("expo-router", () => ({ useIsFocused: () => mockMotion.focused }));

const configureNext = jest
  .spyOn(LayoutAnimation, "configureNext")
  .mockImplementation(() => undefined);

interface ListProps {
  signature: string;
  enabled: boolean;
}

const renderList = (initial: ListProps) =>
  renderHook(({ signature, enabled }: ListProps) => useListChangeAnimation(signature, enabled), {
    initialProps: initial,
  });

describe("useListChangeAnimation", () => {
  beforeEach(() => {
    configureNext.mockClear();
    mockMotion.reduced = false;
    mockMotion.focused = true;
  });

  it("leaves the first paint alone", () => {
    renderList({ signature: "a|b", enabled: true });

    expect(configureNext).not.toHaveBeenCalled();
  });

  it("animates once when the rows change", () => {
    const list = renderList({ signature: "a|b", enabled: true });

    list.rerender({ signature: "b", enabled: true });
    list.rerender({ signature: "b", enabled: true });

    expect(configureNext).toHaveBeenCalledTimes(1);
  });

  it("leaves a screen that is not focused alone, so its commit cannot animate the visible one", () => {
    mockMotion.focused = false;
    const list = renderList({ signature: "a|b", enabled: true });

    list.rerender({ signature: "b|a", enabled: true });

    expect(configureNext).not.toHaveBeenCalled();
  });

  it("swallows changes while disabled so a later release does not replay them", () => {
    const list = renderList({ signature: "a|b", enabled: false });

    list.rerender({ signature: "b|a", enabled: false });
    list.rerender({ signature: "b|a", enabled: true });

    expect(configureNext).not.toHaveBeenCalled();
  });
});

describe("animateListChange", () => {
  beforeEach(() => configureNext.mockClear());

  it("moves rows and fades the ones that come and go", () => {
    animateListChange(false);

    const [config] = configureNext.mock.calls[0] ?? [];

    expect(config?.update).toBeDefined();
    expect(config?.create?.property).toBe(LayoutAnimation.Properties.opacity);
    expect(config?.delete?.property).toBe(LayoutAnimation.Properties.opacity);
  });

  it("keeps only the fade under Reduce Motion", () => {
    animateListChange(true);

    const [config] = configureNext.mock.calls[0] ?? [];

    expect(config?.update).toBeUndefined();
    expect(config?.create?.property).toBe(LayoutAnimation.Properties.opacity);
  });
});
