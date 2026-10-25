import { createRawSnippet, flushSync, mount, unmount } from "svelte";
import { describe, expect, it, onTestFinished, vi } from "vitest";
import StagedUploaderProvider from "./StagedUploaderProvider.svelte";

const world = vi.hoisted(() => ({ current: undefined as unknown }));

vi.mock("./stagedUploader.svelte", () => ({ provideStagedUploader: () => world.current }));

vi.mock("$lib/components/authGuard/context", () => ({
  useAuthContext: () => ({ memberId: "member-sam", orgId: "organization-story" }),
}));

const flags = $state({ uploading: false, unsaved: false, workerCanFinish: false });

const uploader = {
  clear: vi.fn(),
  resume: vi.fn(),
  workerCanFinish: () => flags.workerCanFinish,
  get uploading() {
    return flags.uploading;
  },
  get unsaved() {
    return flags.unsaved;
  },
};

const children = createRawSnippet(() => ({ render: () => "<span>chat</span>" }));

const leave = () => {
  const event = new Event("beforeunload", { cancelable: true });

  window.dispatchEvent(event);

  return event.defaultPrevented;
};

const mountProvider = () => {
  world.current = uploader;

  const provider = mount(StagedUploaderProvider, { target: document.body, props: { children } });
  onTestFinished(() => {
    flags.uploading = false;
    flags.unsaved = false;
    flags.workerCanFinish = false;
  });
  flushSync();

  return provider;
};

describe("StagedUploaderProvider", () => {
  it("guards closing the tab only while an upload is in flight", () => {
    const provider = mountProvider();

    expect(leave()).toBe(false);

    flags.uploading = true;
    flushSync();

    expect(leave()).toBe(true);

    flags.uploading = false;
    flushSync();

    expect(leave()).toBe(false);
    unmount(provider);
  });

  it("lets the tab close without asking when the service worker can finish every upload", () => {
    const provider = mountProvider();

    flags.uploading = true;
    flags.workerCanFinish = true;
    flushSync();

    expect(leave()).toBe(false);

    flags.workerCanFinish = false;

    expect(leave()).toBe(true);
    unmount(provider);
  });

  it("guards closing the tab while a failed message is kept only in this page", () => {
    const provider = mountProvider();

    flags.unsaved = true;
    flushSync();

    expect(leave()).toBe(true);

    flags.unsaved = false;
    flushSync();

    expect(leave()).toBe(false);
    unmount(provider);
  });

  it("resumes unfinished uploads when the session starts and clears them when it ends", () => {
    const provider = mountProvider();

    expect(uploader.resume).toHaveBeenCalledOnce();

    unmount(provider);

    expect(uploader.clear).toHaveBeenCalled();
  });
});
