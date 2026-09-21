import { cleanup, render } from "@testing-library/svelte";
import { afterEach, expect, test, vi } from "vitest";
import CircleFeedPageSizeHarness from "./CircleFeedPageSizeHarness.test.svelte";

const phone = vi.hoisted(() => ({ current: false }));

vi.mock("@reintersect/ui", () => ({ useIsPhone: () => phone }));

afterEach(cleanup);

test.each([
  { isPhone: true, pageSize: 15, remountedPageSize: 25 },
  { isPhone: false, pageSize: 25, remountedPageSize: 15 },
])(
  "keeps the $pageSize-row profile stable until app remount",
  async ({ isPhone, pageSize, remountedPageSize }) => {
    phone.current = isPhone;
    const view = render(CircleFeedPageSizeHarness);
    expect(view.getByLabelText("initial").textContent).toBe(String(pageSize));

    phone.current = !isPhone;
    await view.rerender({ label: "resized" });
    expect(view.getByLabelText("resized").textContent).toBe(String(pageSize));

    view.unmount();
    const remounted = render(CircleFeedPageSizeHarness);
    expect(remounted.getByLabelText("initial").textContent).toBe(String(remountedPageSize));
  },
);
