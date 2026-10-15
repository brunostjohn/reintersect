import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/svelte";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import TeamsFormHarness from "./TeamsFormHarness.test.svelte";

vi.mock("$app/forms", async (importOriginal) => ({
  ...(await importOriginal<typeof import("$app/forms")>()),
  applyAction: vi.fn(),
}));
vi.mock("$lib/analytics", () => ({ analytics: { capture: vi.fn() } }));

const suffixes = vi.hoisted(() => vi.fn<() => string[]>());

vi.mock("@reintersect/zero/helpers", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@reintersect/zero/helpers")>()),
  createCircleSlugSuffixes: suffixes,
}));

vi.mock("$lib/components/circlesAll/circlesStoryFixtures", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("$lib/components/circlesAll/circlesStoryFixtures")>();
  return {
    ...actual,
    STORY_ACTIVE: [
      ...actual.STORY_ACTIVE,
      { slug: "research-aa", name: "Other research", emoji: "🧪", visitedDaysAgo: 1 },
    ],
  };
});

beforeEach(() => suffixes.mockReset());
afterEach(cleanup);

it("waits for known circles and refreshes URL candidates after a failed creation", async () => {
  suffixes.mockReturnValueOnce(["bb", "abcd"]).mockReturnValue(["zz", "wxyz"]);
  const view = render(TeamsFormHarness, { props: { loading: true } });
  const name = await screen.findByPlaceholderText(m.sidebar_circles_form_name_placeholder());
  await fireEvent.input(name, { target: { value: "Research" } });

  const create = screen.getByRole("button", { name: m.sidebar_circles_form_create() });
  await screen.findByText(m.sidebar_circles_form_url_preview({ slug: "research-bb" }));
  expect(create.hasAttribute("disabled")).toBe(true);
  await fireEvent.keyDown(name, { key: "Enter" });
  expect(suffixes).toHaveBeenCalledTimes(1);

  await view.rerender({ loading: false });
  await waitFor(() => expect(create.hasAttribute("disabled")).toBe(false));
  await fireEvent.click(create);
  await screen.findByText(m.sidebar_circles_form_url_preview({ slug: "research-zz" }));
  await waitFor(() => expect(create.hasAttribute("disabled")).toBe(false));
  expect(screen.getByDisplayValue("Research")).toBe(name);
});

it("replaces an exhausted batch before allowing creation", async () => {
  suffixes.mockReturnValueOnce(["aa"]).mockReturnValue(["zz", "wxyz"]);
  render(TeamsFormHarness);
  const name = await screen.findByPlaceholderText(m.sidebar_circles_form_name_placeholder());
  await fireEvent.input(name, { target: { value: "Research" } });

  await screen.findByText(m.sidebar_circles_form_url_preview({ slug: "research-zz" }));
  await waitFor(() =>
    expect(
      screen
        .getByRole("button", { name: m.sidebar_circles_form_create() })
        .hasAttribute("disabled"),
    ).toBe(false),
  );
  expect(suffixes).toHaveBeenCalledTimes(2);
});

it("offers exclusive discussion styles without changing privacy", async () => {
  suffixes.mockReturnValue(["bb", "abcd"]);
  render(TeamsFormHarness);
  const freeFlowing = await screen.findByRole("radio", {
    name: m.sidebar_circles_form_style_chat_label(),
  });
  const topicBased = screen.getByRole("radio", {
    name: m.sidebar_circles_form_style_posts_label(),
  });
  const privacy = screen.getByRole("switch", { name: m.sidebar_circles_form_private_label() });

  expect(freeFlowing.getAttribute("aria-checked")).toBe("true");
  expect(topicBased.getAttribute("aria-checked")).toBe("false");
  await fireEvent.click(screen.getByText(m.sidebar_circles_form_style_posts_hint()));
  expect(topicBased.getAttribute("aria-checked")).toBe("true");
  expect(freeFlowing.getAttribute("aria-checked")).toBe("false");
  expect(privacy.getAttribute("aria-checked")).toBe("false");
});
