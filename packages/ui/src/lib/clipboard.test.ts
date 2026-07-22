import { afterEach, describe, expect, it, vi } from "vitest";
import { copyTextToClipboard } from "./clipboard";

const setSecureContext = (isSecureContext: boolean) => {
  Object.defineProperty(globalThis, "isSecureContext", {
    configurable: true,
    value: isSecureContext,
  });
};

const installClipboard = (clipboard: Partial<Clipboard>) => {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: clipboard,
  });
};

const installExecCommand = (execCommand: (command: string) => boolean) => {
  Object.defineProperty(document, "execCommand", {
    configurable: true,
    value: execCommand,
  });
};

afterEach(() => {
  Reflect.deleteProperty(globalThis, "isSecureContext");
  Reflect.deleteProperty(navigator, "clipboard");
  Reflect.deleteProperty(document, "execCommand");
  document.getSelection()?.removeAllRanges();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe("copyTextToClipboard", () => {
  it("uses the Async Clipboard API in a secure context", async () => {
    const writeText = vi.fn(async (_text: string) => undefined);
    const execCommand = vi.fn(() => true);
    setSecureContext(true);
    installClipboard({ writeText });
    installExecCommand(execCommand);

    await copyTextToClipboard("Copied with the modern API");

    expect(writeText).toHaveBeenCalledOnce();
    expect(writeText).toHaveBeenCalledWith("Copied with the modern API");
    expect(execCommand).not.toHaveBeenCalled();
  });

  it("uses the selection fallback synchronously in an insecure context", async () => {
    const writeText = vi.fn(async (_text: string) => undefined);
    const execCommand = vi.fn(() => {
      expect(document.querySelector("textarea")?.parentElement).toBe(document.body);
      return true;
    });
    setSecureContext(false);
    installClipboard({ writeText });
    installExecCommand(execCommand);

    const copy = copyTextToClipboard("Copied on local HTTP");

    expect(execCommand).toHaveBeenCalledWith("copy");
    await copy;
    expect(writeText).not.toHaveBeenCalled();
  });

  it("uses the selection fallback when the Async Clipboard API is unavailable", async () => {
    const execCommand = vi.fn(() => true);
    setSecureContext(true);
    installExecCommand(execCommand);

    await copyTextToClipboard("Copied without navigator.clipboard");

    expect(execCommand).toHaveBeenCalledWith("copy");
  });

  it("keeps the fallback inside an open dialog when the tapped button was not focused", async () => {
    const dialog = document.createElement("div");
    dialog.setAttribute("role", "dialog");
    dialog.dataset.state = "open";
    document.body.append(dialog);
    const execCommand = vi.fn(() => {
      expect(document.querySelector("textarea")?.parentElement).toBe(dialog);
      return true;
    });
    setSecureContext(false);
    installExecCommand(execCommand);

    await copyTextToClipboard("Copied from iOS Safari");

    expect(execCommand).toHaveBeenCalledWith("copy");
  });

  it("waits for a rejected async write before using the selection fallback", async () => {
    const asyncError = new DOMException("Not allowed", "NotAllowedError");
    const writeText = vi.fn(() => Promise.reject(asyncError));
    const execCommand = vi.fn(() => true);
    setSecureContext(true);
    installClipboard({ writeText });
    installExecCommand(execCommand);

    const copy = copyTextToClipboard("Copied after rejection");

    expect(writeText).toHaveBeenCalledOnce();
    expect(execCommand).not.toHaveBeenCalled();
    await copy;
    expect(execCommand).toHaveBeenCalledWith("copy");
  });

  it("configures and selects a readonly textarea, then restores focus", async () => {
    const focusScope = document.createElement("div");
    const buttonWrapper = document.createElement("div");
    const button = document.createElement("button");
    focusScope.setAttribute("role", "dialog");
    buttonWrapper.append(button);
    focusScope.append(buttonWrapper);
    document.body.append(focusScope);
    button.focus();
    const select = vi.spyOn(HTMLTextAreaElement.prototype, "select");
    const setSelectionRange = vi.spyOn(HTMLTextAreaElement.prototype, "setSelectionRange");

    const execCommand = vi.fn((command: string) => {
      const copyInput = document.querySelector("textarea");
      expect(command).toBe("copy");
      expect(copyInput?.value).toBe("Fallback value");
      expect(copyInput?.readOnly).toBe(true);
      expect(copyInput?.style.position).toBe("fixed");
      expect(copyInput?.style.left).toBe("-9999px");
      expect(copyInput?.style.top).toBe("0px");
      expect(copyInput?.style.fontSize).toBe("16px");
      expect(copyInput?.parentElement).toBe(focusScope);
      expect(document.activeElement).toBe(copyInput);
      return true;
    });
    setSecureContext(false);
    installExecCommand(execCommand);

    await copyTextToClipboard("Fallback value");

    expect(document.querySelector("textarea")).toBeNull();
    expect(document.activeElement).toBe(button);
    expect(select).toHaveBeenCalledOnce();
    expect(setSelectionRange).toHaveBeenCalledWith(0, "Fallback value".length);
  });

  it("does not report a successful copy as failed when focus restoration throws", async () => {
    const button = document.createElement("button");
    document.body.append(button);
    button.focus();
    vi.spyOn(button, "focus").mockImplementation(() => {
      throw new Error("Unable to restore focus");
    });
    setSecureContext(false);
    installExecCommand(() => true);

    await expect(copyTextToClipboard("Copied")).resolves.toBeUndefined();
    expect(document.querySelector("textarea")).toBeNull();
  });

  it("cleans up and rejects when the fallback reports failure", async () => {
    const button = document.createElement("button");
    document.body.append(button);
    button.focus();

    const asyncError = new DOMException("Not allowed", "NotAllowedError");
    const writeText = vi.fn(() => Promise.reject(asyncError));
    const execCommand = vi.fn(() => false);
    setSecureContext(true);
    installClipboard({ writeText });
    installExecCommand(execCommand);

    await expect(copyTextToClipboard("Nothing copied")).rejects.toThrow(
      "Selection-based clipboard copying was rejected",
    );
    expect(document.querySelector("textarea")).toBeNull();
    expect(document.activeElement).toBe(button);
  });
});
