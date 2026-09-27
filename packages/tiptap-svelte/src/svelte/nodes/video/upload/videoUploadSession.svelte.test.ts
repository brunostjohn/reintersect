import type { VideoUploadProvider } from "#svelte/nodes/file/uploadProviderContext.ts";
import { Either } from "effect";
import { afterEach, describe, expect, it, vi } from "vitest";
import { VideoUploadSession } from "./videoUploadSession.svelte.ts";

type Listener = (event: CustomEvent) => void;

const { uploads, FakeUpload, network } = vi.hoisted(() => {
  class HoistedUpload {
    readonly listeners = new Map<string, Listener[]>();
    readonly pause = vi.fn();
    readonly resume = vi.fn();
    readonly abort = vi.fn();
    offline = false;

    constructor(readonly options: { endpoint: string; file: File; dynamicChunkSize: boolean }) {}

    on(name: string, listener: Listener) {
      this.listeners.set(name, [...(this.listeners.get(name) ?? []), listener]);
    }

    emit(name: string, detail?: unknown) {
      this.listeners.get(name)?.forEach((listener) => {
        listener(new CustomEvent(name, { detail }));
      });
    }
  }

  return { uploads: [] as HoistedUpload[], FakeUpload: HoistedUpload, network: { offline: false } };
});

vi.mock("@mux/upchunk", () => ({
  createUpload: (options: ConstructorParameters<typeof FakeUpload>[0]) => {
    const upload = new FakeUpload(options);
    upload.offline = network.offline;
    uploads.push(upload);
    return upload;
  },
}));

const NOT_RECEIVED = Either.left("not_received" as const);
const COMPLETED = Either.right({ status: "Preparing" as const });
const ATTRS = {
  title: "demo.mp4",
  type: "video/mp4",
  size: 5,
  durationMs: 1200,
  aspectRatio: "16:9",
};

const createSession = () => {
  const counter = { created: 0 };
  const provider = {
    create: vi.fn<VideoUploadProvider["create"]>(() => {
      counter.created += 1;
      return Promise.resolve(
        Either.right({
          fileUploadId: `upload-${counter.created}`,
          uploadId: `mux-${counter.created}`,
          uploadUrl: `https://storage.test/${counter.created}`,
        }),
      );
    }),
    complete: vi.fn<VideoUploadProvider["complete"]>(() => Promise.resolve(COMPLETED)),
    onFailed: vi.fn(),
  };
  const onDone = vi.fn();
  const onCancelled = vi.fn();
  const session = new VideoUploadSession({
    placeholderId: "placeholder-1",
    file: new File(["video"], "demo.mp4", { type: "video/mp4" }),
    provider,
    onDone,
    onCancelled,
    meta: { ...ATTRS, surface: "comments" },
  });

  return { session, provider, onDone, onCancelled };
};

const startUploading = async (session: VideoUploadSession) => {
  void session.start();
  await vi.waitFor(() => expect(session.status).toBe("uploading"));
  return uploads.at(-1) as InstanceType<typeof FakeUpload>;
};

afterEach(() => {
  uploads.splice(0);
  network.offline = false;
  vi.useRealTimers();
});

describe("VideoUploadSession", () => {
  it("creates, uploads, completes and hands the video attrs back", async () => {
    const { session, provider, onDone } = createSession();

    void session.start();
    expect(session.status).toBe("creating");

    await vi.waitFor(() => expect(session.status).toBe("uploading"));
    const [upload] = uploads;
    expect(upload.options).toMatchObject({
      endpoint: "https://storage.test/1",
      dynamicChunkSize: true,
    });
    expect(session.fileUploadId).toBe("upload-1");

    upload.emit("progress", 42);
    expect(session.progress).toBe(42);

    upload.emit("success");
    expect(session.status).toBe("completing");

    await vi.waitFor(() => expect(session.status).toBe("done"));
    expect(provider.complete).toHaveBeenCalledWith("upload-1", expect.any(AbortSignal));
    expect(onDone).toHaveBeenCalledWith({ id: "upload-1", ...ATTRS });
    expect(session.active).toBe(false);
  });

  it("pauses and resumes the chunked upload", async () => {
    const { session } = createSession();
    const upload = await startUploading(session);

    session.pause();
    expect(upload.pause).toHaveBeenCalledOnce();
    expect(session.status).toBe("paused");

    session.resume();
    expect(upload.resume).toHaveBeenCalledOnce();
    expect(session.status).toBe("uploading");
  });

  it("waits for the connection while offline", async () => {
    const { session } = createSession();
    const upload = await startUploading(session);

    upload.emit("offline");
    expect(session.status).toBe("offline");
    expect(session.active).toBe(true);

    upload.emit("online");
    expect(session.status).toBe("uploading");
  });

  it("starts offline when the upload is created without a connection", async () => {
    network.offline = true;
    const { session } = createSession();

    void session.start();

    await vi.waitFor(() => expect(session.status).toBe("offline"));
    uploads[0]?.emit("online");
    expect(session.status).toBe("uploading");
  });

  it("resumes into the offline state while the connection is still down", async () => {
    const { session } = createSession();
    const upload = await startUploading(session);

    session.pause();
    upload.offline = true;
    session.resume();

    expect(upload.resume).toHaveBeenCalledOnce();
    expect(session.status).toBe("offline");
  });

  it("fails without retry when the backend rejects the upload", async () => {
    const { session, provider } = createSession();
    provider.create.mockResolvedValueOnce(Either.left("rejected"));

    await session.start();

    expect(session.status).toBe("failed");
    expect(session.failure).toMatchObject({ failureCategory: "create_rejected", retryable: false });
    expect(uploads).toHaveLength(0);
  });

  it("fails as a retryable network failure when the upload cannot be created", async () => {
    const { session, provider } = createSession();
    provider.create.mockResolvedValueOnce(Either.left("network"));

    await session.start();

    expect(session.failure).toMatchObject({ failureCategory: "network", retryable: true });
  });

  it("fails on an upload error and starts over with a new upload on retry", async () => {
    const { session, provider } = createSession();
    const upload = await startUploading(session);

    upload.emit("error", { message: "Server responded with 503", response: { statusCode: 503 } });

    expect(session.status).toBe("failed");
    expect(session.failure).toEqual({
      failureCategory: "network",
      retryable: true,
      sizeBucket: "lt_100mb",
      surface: "comments",
    });
    expect(provider.onFailed).toHaveBeenCalledWith(session.failure);

    const retried = session.retry();
    expect(session.status).toBe("creating");
    await retried;

    expect(session.status).toBe("uploading");
    expect(session.failure).toBeNull();
    expect(session.fileUploadId).toBe("upload-2");
    expect(provider.create).toHaveBeenCalledTimes(2);
    expect(uploads).toHaveLength(2);

    uploads[1].emit("error", { response: { statusCode: 400 } });
    expect(session.failure).toMatchObject({ failureCategory: "upload_rejected", retryable: false });

    upload.emit("success");
    expect(provider.complete).not.toHaveBeenCalled();
  });

  it("cancels the upload without reporting a failure", async () => {
    const { session, provider, onCancelled } = createSession();
    const upload = await startUploading(session);

    session.cancel();

    expect(upload.abort).toHaveBeenCalled();
    expect(session.status).toBe("cancelled");
    expect(onCancelled).toHaveBeenCalledOnce();
    expect(provider.onFailed).not.toHaveBeenCalled();

    upload.emit("success");
    expect(provider.complete).not.toHaveBeenCalled();
  });

  it("retries completion while Mux has not received the upload yet", async () => {
    vi.useFakeTimers();
    const { session, provider, onDone } = createSession();
    const upload = await startUploading(session);
    provider.complete
      .mockResolvedValueOnce(NOT_RECEIVED)
      .mockResolvedValueOnce(NOT_RECEIVED)
      .mockResolvedValueOnce(COMPLETED);

    upload.emit("success");
    await vi.advanceTimersByTimeAsync(10_000);

    expect(provider.complete).toHaveBeenCalledTimes(3);
    expect(session.status).toBe("done");
    expect(onDone).toHaveBeenCalledOnce();
  });

  it("fails after five completion attempts", async () => {
    vi.useFakeTimers();
    const { session, provider, onDone } = createSession();
    const upload = await startUploading(session);
    provider.complete.mockResolvedValue(NOT_RECEIVED);

    upload.emit("success");
    await vi.advanceTimersByTimeAsync(60_000);

    expect(provider.complete).toHaveBeenCalledTimes(5);
    expect(session.status).toBe("failed");
    expect(provider.onFailed).toHaveBeenCalledWith({
      failureCategory: "complete_failed",
      retryable: true,
      sizeBucket: "lt_100mb",
      surface: "comments",
    });
    expect(onDone).not.toHaveBeenCalled();
  });

  it("fails completion immediately on an error other than not received", async () => {
    const { session, provider } = createSession();
    const upload = await startUploading(session);
    provider.complete.mockResolvedValue(Either.left("failed"));

    upload.emit("success");

    await vi.waitFor(() => expect(session.status).toBe("failed"));
    expect(provider.complete).toHaveBeenCalledOnce();
    expect(session.failure?.failureCategory).toBe("complete_failed");
  });
});
