import { cleanup, fireEvent, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import SettingsSearchField from "./SettingsSearchField.svelte";

afterEach(cleanup);

const field = () => screen.getByRole("searchbox", { name: "Search names or emails" });

describe("settings search field", () => {
  it("focuses on / when nothing else is being typed into", async () => {
    render(SettingsSearchField, { props: { value: "", placeholder: "Search names or emails" } });

    await fireEvent.keyDown(window, { key: "/" });

    expect(document.activeElement).toBe(field());
  });

  it("clears with Escape and with the clear button", async () => {
    render(SettingsSearchField, { props: { value: "ada", placeholder: "Search names or emails" } });

    await fireEvent.keyDown(field(), { key: "Escape" });
    expect((field() as HTMLInputElement).value).toBe("");

    await fireEvent.input(field(), { target: { value: "theo" } });
    await fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect((field() as HTMLInputElement).value).toBe("");
  });

  it("caps the term at the server's search length", () => {
    render(SettingsSearchField, { props: { value: "", placeholder: "Search names or emails" } });

    expect(field().getAttribute("maxlength")).toBe("100");
  });
});
