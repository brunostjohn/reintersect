import { Effect, Either, Schema } from "effect";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { APIClient } from "$lib/effect/api";
import { makeVideoUploadProvider } from "./videoUploadProvider.ts";

const mocks = vi.hoisted(() => ({ capture: vi.fn() }));

vi.mock("$lib/analytics", () => ({ analytics: { capture: mocks.capture } }));

class VideoUploadRejectedError extends Schema.TaggedError<VideoUploadRejectedError>()(
  "VideoUploadRejectedError",
  { reason: Schema.Literal("UnsupportedType", "TooLarge") },
) {}

class VideoUploadNotReceivedError extends Schema.TaggedError<VideoUploadNotReceivedError>()(
  "VideoUploadNotReceivedError",
  { fileUploadId: Schema.String },
) {}

class VideoUploadFailedError extends Schema.TaggedError<VideoUploadFailedError>()(
  "VideoUploadFailedError",
  { fileUploadId: Schema.String, reason: Schema.Literal("Errored", "Cancelled", "TimedOut") },
) {}

class RequestError extends Schema.TaggedError<RequestError>()("RequestError", {}) {}

const REQUEST = { fileName: "demo.mp4", mimeType: "video/mp4", fileSize: 1024 };
const TARGET = { fileUploadId: "upload-1", uploadId: "mux-upload", uploadUrl: "https://up" };

const createVideoUpload = vi.fn();
const completeVideoUpload = vi.fn();
const client = {
  VideoUploads: { createVideoUpload, completeVideoUpload },
} as unknown as APIClient;

const provider = makeVideoUploadProvider({
  runtime: {
    runPromise: (effect, options) =>
      Effect.runPromise(Effect.provideService(effect, APIClient, client), options),
  },
});

const signal = () => new AbortController().signal;

beforeEach(() => {
  vi.clearAllMocks();
});

describe("makeVideoUploadProvider", () => {
  it("creates an upload with only the request fields and resolves the target", async () => {
    createVideoUpload.mockReturnValue(Effect.succeed(TARGET));

    await expect(provider.create({ ...REQUEST }, signal())).resolves.toEqual(Either.right(TARGET));
    expect(createVideoUpload).toHaveBeenCalledWith({ payload: REQUEST });
  });

  it("completes an upload by id and resolves its asset status", async () => {
    completeVideoUpload.mockReturnValue(
      Effect.succeed({ fileUploadId: "upload-1", status: "Preparing" }),
    );

    await expect(provider.complete("upload-1", signal())).resolves.toEqual(
      Either.right({ status: "Preparing" }),
    );
    expect(completeVideoUpload).toHaveBeenCalledWith({ path: { fileUploadId: "upload-1" } });
  });

  it("maps a rejected create to the rejected outcome", async () => {
    createVideoUpload.mockReturnValue(
      Effect.fail(new VideoUploadRejectedError({ reason: "TooLarge" })),
    );

    await expect(provider.create(REQUEST, signal())).resolves.toEqual(Either.left("rejected"));
  });

  it("maps any other create failure to the network outcome", async () => {
    createVideoUpload.mockReturnValue(Effect.fail(new RequestError()));

    await expect(provider.create(REQUEST, signal())).resolves.toEqual(Either.left("network"));
  });

  it.each([
    ["not_received", new VideoUploadNotReceivedError({ fileUploadId: "upload-1" })],
    ["failed", new VideoUploadFailedError({ fileUploadId: "upload-1", reason: "Errored" })],
    ["network", new RequestError()],
  ] as const)("maps a complete failure to the %s outcome", async (outcome, error) => {
    completeVideoUpload.mockReturnValue(Effect.fail(error));

    await expect(provider.complete("upload-1", signal())).resolves.toEqual(Either.left(outcome));
  });

  it("interrupts the request when the signal aborts", async () => {
    const interrupted = vi.fn();
    createVideoUpload.mockReturnValue(
      Effect.never.pipe(Effect.onInterrupt(() => Effect.sync(interrupted))),
    );
    const controller = new AbortController();

    const pending = provider.create(REQUEST, controller.signal);
    controller.abort();

    await expect(pending).rejects.toBeDefined();
    expect(interrupted).toHaveBeenCalledOnce();
  });

  it("captures a failed upload with the session editor surface and closed categories", () => {
    provider.onFailed({
      failureCategory: "network",
      retryable: true,
      sizeBucket: "lt_500mb",
      surface: "comments",
    });

    expect(mocks.capture).toHaveBeenCalledWith("video_upload_failed", {
      editor_surface: "comments",
      failure_category: "network",
      retryable: true,
      size_bucket: "lt_500mb",
    });
  });
});
