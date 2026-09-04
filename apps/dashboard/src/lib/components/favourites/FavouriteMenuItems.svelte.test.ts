import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { beforeEach, describe, expect, it, vi } from "vitest";
import FavouriteMenuItemsTest from "./FavouriteMenuItems.test.svelte";

const favourites = vi.hoisted(() => ({
  favourited: false,
  pending: false,
  canMoveUp: false,
  canMoveDown: false,
  toggle: vi.fn(),
  move: vi.fn(),
}));

vi.mock("$lib/components/favourites/useFavourites.svelte", () => ({
  useFavourites: () => ({
    isFavourited: () => favourites.favourited,
    isTogglePending: () => favourites.pending,
    canMove: (_target: unknown, direction: "up" | "down") =>
      direction === "up" ? favourites.canMoveUp : favourites.canMoveDown,
    toggle: favourites.toggle,
    move: favourites.move,
  }),
}));

const TARGET = { _tag: "team", teamId: "team-1" } as const;

const renderItems = (inFavourites = false) =>
  render(FavouriteMenuItemsTest, { props: { target: TARGET, inFavourites } });

beforeEach(() => {
  cleanup();
  vi.clearAllMocks();
  favourites.favourited = false;
  favourites.pending = false;
  favourites.canMoveUp = false;
  favourites.canMoveDown = false;
});

describe("FavouriteMenuItems", () => {
  it("offers to add an unfavourited target and toggles it on select", async () => {
    renderItems();

    const item = await screen.findByRole("menuitem", { name: "Add to favorites" });

    await fireEvent.click(item);

    expect(favourites.toggle).toHaveBeenCalledWith(TARGET);
    expect(screen.queryByRole("menuitem", { name: /Move/ })).toBeNull();
  });

  it("offers to remove a favourited target", async () => {
    favourites.favourited = true;

    renderItems();

    expect(await screen.findByRole("menuitem", { name: "Remove from favorites" })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Add to favorites" })).toBeNull();
  });

  it("disables the toggle while the mutation is pending", async () => {
    favourites.pending = true;

    renderItems();

    const item = await screen.findByRole("menuitem", { name: "Add to favorites" });

    expect(item.hasAttribute("data-disabled")).toBe(true);
  });

  it("adds move actions only inside the favourites group and gates them by position", async () => {
    favourites.favourited = true;
    favourites.canMoveDown = true;

    renderItems(true);

    const moveUp = await screen.findByRole("menuitem", { name: "Move up" });
    const moveDown = screen.getByRole("menuitem", { name: "Move down" });

    expect(moveUp.hasAttribute("data-disabled")).toBe(true);
    expect(moveDown.hasAttribute("data-disabled")).toBe(false);

    await fireEvent.click(moveDown);

    expect(favourites.move).toHaveBeenCalledWith(TARGET, "down");
  });
});
