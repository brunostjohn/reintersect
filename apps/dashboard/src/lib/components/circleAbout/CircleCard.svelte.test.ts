import { m } from "@reintersect/copy/messages";
import { cleanup, fireEvent, render } from "@testing-library/svelte";
import { afterEach, describe, expect, it, vi } from "vitest";
import CircleCard from "./CircleCard.svelte";

const CIRCLE = {
  id: "team-launch",
  slug: "launch",
  name: "Launch",
  emoji: "🚀",
  description: "Everything for the October launch.",
  image: null,
  visibility: "public" as const,
};

const FACES = [
  {
    id: "team-member-ava",
    memberId: "member-ava",
    name: "Ava Okafor",
    user: { id: "user-ava", name: "Ava Okafor" },
  },
];

const ONE = { count: 1, capped: false };

const normalized = (value: string | null | undefined) => value?.replace(/\s+/gu, " ").trim();

afterEach(cleanup);

describe("CircleCard", () => {
  it("opens a circle you're in and links its name to About", () => {
    const { container, getByRole } = render(CircleCard, {
      props: {
        circle: CIRCLE,
        faces: FACES,
        memberCount: { count: 2, capped: false },
        action: "open",
        onjoin: vi.fn(),
      },
    });

    expect(getByRole("link", { name: m.common_actions_open() }).getAttribute("href")).toBe(
      "/circles/launch",
    );
    expect(getByRole("link", { name: "Launch" }).getAttribute("href")).toBe(
      "/circles/launch?about",
    );
    expect(normalized(container.textContent)).toContain(m.circle_about_members({ count: 2 }));
    expect(normalized(container.textContent)).toContain(m.circles_visibility_public());
    expect(container.querySelector("[data-circle-banner]")).toBeNull();
  });

  it("joins a public circle you're only peeking at", async () => {
    const onjoin = vi.fn();
    const { getByRole } = render(CircleCard, {
      props: { circle: CIRCLE, faces: [], memberCount: ONE, action: "join", onjoin },
    });

    await fireEvent.click(getByRole("button", { name: m.circle_about_join() }));

    expect(onjoin).toHaveBeenCalledOnce();
  });

  it("holds Join while the join is still going through, with no pending label", () => {
    const { getByRole } = render(CircleCard, {
      props: {
        circle: CIRCLE,
        faces: [],
        memberCount: ONE,
        action: "join",
        joinPending: true,
        onjoin: vi.fn(),
      },
    });

    const join = getByRole("button", { name: m.circle_about_join() });

    expect(join.hasAttribute("disabled")).toBe(true);
  });

  it("leaves out a missing description and marks a private circle", () => {
    const { container } = render(CircleCard, {
      props: {
        circle: { ...CIRCLE, description: null, visibility: "private" as const },
        faces: [],
        memberCount: ONE,
        action: "open",
        onjoin: vi.fn(),
      },
    });

    expect(container.querySelector("[data-circle-card-description]")).toBeNull();
    expect(normalized(container.textContent)).toContain(m.circles_visibility_private());
  });

  it("shows a capped count for a large circle and holds the line while the count loads", async () => {
    const { container, rerender } = render(CircleCard, {
      props: {
        circle: CIRCLE,
        faces: [],
        memberCount: { count: 99, capped: true },
        action: "open",
        onjoin: vi.fn(),
      },
    });

    expect(normalized(container.textContent)).toContain(
      m.circle_about_members_capped({ count: 99 }),
    );

    await rerender({ memberCount: undefined });

    expect(normalized(container.textContent)).not.toContain(
      m.circle_about_members_capped({ count: 99 }),
    );
  });

  it("shows a skeleton until the circle is known", () => {
    const { container } = render(CircleCard, {
      props: {
        circle: undefined,
        faces: [],
        memberCount: undefined,
        action: undefined,
        onjoin: vi.fn(),
      },
    });

    expect(container.querySelector("[data-circle-card-skeleton]")).not.toBeNull();
    expect(container.querySelector("[data-circle-card-action]")).toBeNull();
  });
});
