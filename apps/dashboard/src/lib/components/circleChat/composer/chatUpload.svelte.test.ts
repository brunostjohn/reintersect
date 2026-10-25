import type { ChatUploadClient } from "./chatUpload.svelte";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ChatUpload } from "./chatUpload.svelte";
import { pageFileUpload } from "./pageFileUpload";

const captured = vi.hoisted(() => vi.fn());

vi.mock("@sentry/sveltekit", () => ({ captureException: captured }));

vi.mock("$lib/constants", () => ({ API_URL: "https://api.reintersect.test" }));

vi.mock("$lib/product", () => ({ getProduct: () => "web" }));

vi.mock("$lib/effect", async () => {
  const { Layer, ManagedRuntime } = await import("effect");

  return { ReintersectClientRuntime: ManagedRuntime.make(Layer.empty) };
});

vi.mock("./fileDetails", async () => {
  const { Effect } = await import("effect");

  return { readFileDetails: () => Effect.succeed({ pages: null, preview: null }) };
});

interface UploadProgress {
  readonly lengthComputable: boolean;
  readonly loaded: number;
  readonly total: number;
}

const requests: FakeRequest[] = [];

class FakeRequest {
  readonly upload: { onprogress: ((event: UploadProgress) => void) | null } = {
    onprogress: null,
  };
  readonly headers = new Map<string, string>();
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  withCredentials = false;
  responseType = "";
  status = 0;
  response: unknown = null;
  opened = "";
  body: unknown = undefined;
  aborted = false;

  open(method: string, url: string) {
    this.opened = `${method} ${url}`;
  }

  setRequestHeader(name: string, value: string) {
    this.headers.set(name, value);
  }

  send(body: unknown) {
    this.body = body;
    requests.push(this);
  }

  abort() {
    this.aborted = true;
  }

  sent(loaded: number, total: number) {
    this.upload.onprogress?.({ lengthComputable: true, loaded, total });
  }

  answer(status: number, response: unknown) {
    this.status = status;
    this.response = response;
    this.onload?.();
  }

  drop() {
    this.onerror?.();
  }
}

const pending = <T>() => new Promise<T>(() => undefined);

const client: ChatUploadClient = {
  upload: pageFileUpload,
  videoUpload: { create: pending, complete: pending, onFailed: () => undefined },
};

const deckUpload = () => {
  const file = new File(["launch deck"], "launch-deck.zip", { type: "application/zip" });

  return new ChatUpload({
    localId: "local-deck",
    kind: "file",
    file,
    fileName: file.name,
    mimeType: file.type,
    fileSize: file.size,
  });
};

const startedRequest = async (upload: ChatUpload) => {
  upload.start(client);
  await vi.waitFor(() => expect(requests).toHaveLength(1));

  const [request] = requests;
  if (request === undefined) throw new Error("Expected the upload request");

  return request;
};

beforeEach(() => {
  vi.stubGlobal("XMLHttpRequest", FakeRequest);
});

afterEach(() => {
  vi.unstubAllGlobals();
  requests.splice(0);
  captured.mockReset();
});

describe("ChatUpload over the page uploader", () => {
  it("moves the tile's progress with the bytes the request has sent", async () => {
    const upload = deckUpload();
    const request = await startedRequest(upload);

    expect(upload.status).toBe("uploading");
    expect(upload.progress).toBeNull();
    expect(request.opened).toBe("POST https://api.reintersect.test/files/upload");
    expect(request.withCredentials).toBe(true);
    expect(request.headers.get("x-reintersect-product")).toBe("web");
    expect(request.body).toBeInstanceOf(FormData);

    request.sent(6, 15);
    await vi.waitFor(() => expect(upload.progress).toBe(40));
    expect(upload.attachment).toMatchObject({ status: "uploading", progress: 40 });

    request.sent(12, 15);
    await vi.waitFor(() => expect(upload.attachment.progress).toBe(80));

    request.answer(200, { id: "upload-deck" });
    await vi.waitFor(() => expect(upload.status).toBe("uploaded"));
    expect(upload.progress).toBe(100);
    expect(upload.node).toMatchObject({ type: "file", attrs: { id: "upload-deck" } });
  });

  it("aborts the request when the composer drops the upload and never fails the tile", async () => {
    const upload = deckUpload();
    const request = await startedRequest(upload);

    upload.abort();
    await vi.waitFor(() => expect(request.aborted).toBe(true));

    request.sent(10, 15);
    request.answer(500, null);
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(upload.status).toBe("uploading");
    expect(upload.progress).toBeNull();
    expect(upload.node).toBeUndefined();
    expect(captured).not.toHaveBeenCalled();
  });

  it.each([
    { reason: "refuses the file", fail: (request: FakeRequest) => request.answer(413, {}) },
    { reason: "fails on the server", fail: (request: FakeRequest) => request.answer(500, null) },
    { reason: "answers without an id", fail: (request: FakeRequest) => request.answer(200, {}) },
    { reason: "loses the connection", fail: (request: FakeRequest) => request.drop() },
  ])("fails the tile the same way as before when the request $reason", async ({ fail }) => {
    const upload = deckUpload();
    const request = await startedRequest(upload);

    request.sent(5, 10);
    await vi.waitFor(() => expect(upload.progress).toBe(50));

    fail(request);
    await vi.waitFor(() => expect(upload.status).toBe("failed"));
    expect(upload.progress).toBeNull();
    expect(upload.node).toBeUndefined();
    expect(captured).toHaveBeenCalledWith(expect.anything(), { fingerprint: ["uploadFile"] });

    upload.retry();
    expect(upload.status).toBe("queued");
    expect(upload.progress).toBeNull();
  });
});
