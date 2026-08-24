import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import BranchTest from "./Branch.test.svelte";

afterEach(cleanup);

describe("Branch", () => {
  it("updates the selected branch and page after navigation", async () => {
    render(BranchTest);

    expect(await screen.findByText("1 of 2")).toBeTruthy();

    await fireEvent.click(screen.getByRole("button", { name: "Next branch" }));

    expect(await screen.findByText("2 of 2")).toBeTruthy();
    expect(screen.getByTestId("branch-one").parentElement?.className).toContain("hidden");
    expect(screen.getByTestId("branch-two").parentElement?.className).toContain("block");
  });
});
