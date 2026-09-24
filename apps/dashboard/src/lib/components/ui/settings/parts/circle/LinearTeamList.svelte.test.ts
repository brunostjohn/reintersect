import type { ComponentProps } from "svelte";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import LinearTeamList from "./LinearTeamList.svelte";

const TEAMS = [
  { id: "team-platform", key: "PLT", name: "Platform", color: null, icon: null },
  { id: "team-design", key: "DES", name: "Design systems", color: null, icon: null },
  { id: "team-growth", key: "GRW", name: "Growth", color: null, icon: null },
  { id: "team-support", key: "SUP", name: "Support", color: null, icon: null },
];

const listProps = (linkedTeamIds: ReadonlySet<string>) =>
  ({
    teams: TEAMS,
    linkedTeamIds,
    isPending: () => false,
    status: "ready",
    linkScope: "workspace",
    linkState: () => ({ linked: false, everyone: false, commentBack: true }),
    importFor: () => undefined,
    historyDays: 90,
    paid: true,
    ontoggle: () => undefined,
    oncommentback: () => undefined,
    onhistorydays: () => undefined,
    onretry: () => undefined,
  }) satisfies ComponentProps<typeof LinearTeamList>;

const renderedNames = () =>
  screen.getAllByText(/Platform|Design systems|Growth|Support/u).map((node) => node.textContent);

afterEach(cleanup);

describe("LinearTeamList", () => {
  it("orders the teams by name rather than by what is linked", () => {
    render(LinearTeamList, listProps(new Set(["team-support"])));

    expect(renderedNames()).toStrictEqual(["Design systems", "Growth", "Platform", "Support"]);
  });

  it("keeps the order when a team is linked so only its switch changes", () => {
    render(LinearTeamList, listProps(new Set()));
    const before = renderedNames();

    cleanup();
    render(LinearTeamList, listProps(new Set(["team-support", "team-growth"])));

    expect(renderedNames()).toStrictEqual(before);
  });
});
