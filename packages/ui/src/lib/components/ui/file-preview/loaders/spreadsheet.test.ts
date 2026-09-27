import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Effect, Exit } from "effect";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  FilePreviewDecodeError,
  FilePreviewWorkerError,
} from "#lib/components/ui/file-preview/errors.js";
import { loadSpreadsheet } from "./spreadsheet.ts";

const workerState = vi.hoisted(() => ({
  reply: undefined as unknown,
  posted: [] as unknown[],
  terminated: 0,
}));

vi.mock("./spreadsheet.worker.ts?worker", () => ({
  default: class FakeSpreadsheetWorker {
    onmessage: ((event: MessageEvent) => void) | null = null;

    postMessage(message: unknown) {
      workerState.posted.push(message);
      queueMicrotask(() =>
        this.onmessage?.(new MessageEvent("message", { data: workerState.reply })),
      );
    }

    terminate() {
      workerState.terminated += 1;
    }
  },
}));

const bytes = new Uint8Array([1, 2, 3]);

beforeEach(() => {
  workerState.posted = [];
  workerState.terminated = 0;
});

describe("loadSpreadsheet with SheetJS", () => {
  it("decodes a workbook reply and terminates the worker", async () => {
    const sheets = [{ name: "Budget", rows: [["Category", "Q1"]], truncated: false }];
    workerState.reply = { sheets };

    const workbook = await Effect.runPromise(loadSpreadsheet(bytes, "sheetjs"));

    expect(workbook).toEqual({ sheets });
    expect(workerState.posted).toEqual([{ bytes }]);
    expect(workerState.terminated).toBe(1);
  });

  it("fails with a worker error on a malformed reply", async () => {
    workerState.reply = { sheets: [{ name: 3 }] };

    const exit = await Effect.runPromiseExit(loadSpreadsheet(bytes, "sheetjs"));

    expect(exit).toEqual(Exit.fail(new FilePreviewWorkerError()));
    expect(workerState.terminated).toBe(1);
  });

  it("fails with a decode error when the worker cannot parse the file", async () => {
    workerState.reply = { error: "decode" };

    const exit = await Effect.runPromiseExit(loadSpreadsheet(bytes, "sheetjs"));

    expect(exit).toEqual(Exit.fail(new FilePreviewDecodeError()));
  });
});

describe("loadSpreadsheet with odf-kit", () => {
  it("reads both sheets of the fixture", async () => {
    const fixture = readFileSync(join(import.meta.dirname, "..", "fixtures", "sample.ods"));

    const workbook = await Effect.runPromise(loadSpreadsheet(new Uint8Array(fixture), "ods"));

    expect(workbook.sheets.map((sheet) => sheet.name)).toEqual(["Budget", "Notes"]);
    expect(workbook.sheets[0]?.rows[0]).toEqual(["Category", "Q1", "Q2", "Q3"]);
    expect(workbook.sheets[1]?.rows).toHaveLength(3);
    expect(workbook.sheets.every((sheet) => !sheet.truncated)).toBe(true);
  });
});
