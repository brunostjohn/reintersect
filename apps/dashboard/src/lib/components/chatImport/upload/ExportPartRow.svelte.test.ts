import { m } from "@reintersect/copy/messages";
import { cleanup, render, screen } from "@testing-library/svelte";
import { afterEach, describe, expect, it } from "vitest";
import ExportPartRow from "./ExportPartRow.svelte";

const renderRow = (detail: string) =>
  render(ExportPartRow, { fileName: "export.zip", sizeBytes: 4_000_000, status: "failed", detail });

afterEach(cleanup);

describe("ExportPartRow", () => {
  it("keeps a Slack failure line as plain text", () => {
    const detail = m.chat_import_failure_export_invalid();

    renderRow(detail);

    const line = screen.getByText(detail);

    expect(line.tagName).toBe("P");
    expect(line.querySelector("code")).toBeNull();
  });

  it("sets DiscordChatExporter flags in a failure line as code", () => {
    renderRow(m.chat_import_discord_connect_export_failure_markdown_rendered());

    const flag = screen.getByText("--markdown false");

    expect(flag.tagName).toBe("CODE");
    expect(flag.closest("p")?.textContent?.trim()).toBe(
      m.chat_import_discord_connect_export_failure_markdown_rendered(),
    );
  });
});
