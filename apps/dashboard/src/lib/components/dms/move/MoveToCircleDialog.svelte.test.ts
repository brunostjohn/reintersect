import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, expect, test, vi } from "vitest";
import MoveToCircleDialogHarness from "./MoveToCircleDialogHarness.test.svelte";

const mocks = vi.hoisted(() => ({
  mutate: vi.fn((_mutator: string, _args: unknown) => Promise.resolve()),
}));

vi.mock("$lib/components/zero", async () => {
  const { getContext } = await import("svelte");

  return {
    useZeroQuery: () => getContext("move-dialog-circles"),
    useZeroMutation: (config: () => { mutator: string }) => ({
      isPending: false,
      isPendingFor: () => false,
      mutate: (args: unknown) => mocks.mutate(config().mutator, args),
    }),
  };
});

vi.mock("@reintersect/zero", () => ({
  mutators: { dm: { requestMove: "dm.requestMove" } },
  queries: { dmContext: { sharedCircles: () => "dmContext.sharedCircles" } },
}));

vi.mock("@reintersect/zero/mutations", async () => {
  const { Schema } = await import("effect");

  return {
    DM_MOVE_MESSAGES_MAX: 50,
    DM_MOVE_TITLE_MAX_LENGTH: 60,
    DmMovePreviewSchema: Schema.Unknown,
  };
});

vi.mock("$lib/components/identity", () => ({ ActorAvatar: () => {} }));

const circle = (id: string, name: string, emoji: string) => ({
  id,
  name,
  emoji,
  kind: "chat" as const,
  connectPeer: undefined,
});

const LAUNCH = circle("circle-launch", "Launch", "🚀");
const DESIGN = circle("circle-design", "Design", "🎨");
const OFFSITE = circle("circle-offsite", "Offsite", "🏕️");

const submit = () => fireEvent.click(screen.getByRole("button", { name: "Send for approval" }));

afterEach(() => {
  cleanup();
});

test("forgets a picked circle that leaves the list, so the request can't name it", async () => {
  const view = render(MoveToCircleDialogHarness, { circles: [LAUNCH, DESIGN, OFFSITE] });

  await fireEvent.click(await screen.findByRole("radio", { name: /Design/u }));
  await view.rerender({ circles: [LAUNCH, OFFSITE] });
  await submit();

  expect(mocks.mutate).not.toHaveBeenCalled();
  expect(screen.getByRole("alert").textContent?.replace(/\s+/gu, " ").trim()).toContain(
    "Pick a circle.",
  );
  expect(screen.getAllByRole("radio")).toHaveLength(2);
  for (const radio of screen.getAllByRole("radio")) {
    expect(radio.getAttribute("aria-checked")).toBe("false");
  }
});

test("falls back to the only circle left when the picked one leaves", async () => {
  const view = render(MoveToCircleDialogHarness, { circles: [LAUNCH, DESIGN] });

  await fireEvent.click(await screen.findByRole("radio", { name: /Design/u }));
  await view.rerender({ circles: [LAUNCH] });
  await submit();

  expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith(
    "dm.requestMove",
    expect.objectContaining({ teamId: LAUNCH.id, partnerMemberId: "member-partner" }),
  );
});

test("keeps the pick while its circle is still listed", async () => {
  const view = render(MoveToCircleDialogHarness, { circles: [LAUNCH, DESIGN] });

  await fireEvent.click(await screen.findByRole("radio", { name: /Design/u }));
  await view.rerender({ circles: [OFFSITE, DESIGN, LAUNCH] });
  await submit();

  expect(mocks.mutate).toHaveBeenCalledExactlyOnceWith(
    "dm.requestMove",
    expect.objectContaining({ teamId: DESIGN.id }),
  );
});
