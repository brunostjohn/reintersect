import { cleanup, render } from "@testing-library/svelte";
import { afterEach, expect, test, vi } from "vitest";
import AuthCheckLoading from "./AuthCheckLoading.svelte";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("renders the startup logo before any delay timer runs", () => {
  vi.useFakeTimers();
  const view = render(AuthCheckLoading, { delay: 0 });

  expect(view.container.querySelector("svg")).not.toBeNull();
});
