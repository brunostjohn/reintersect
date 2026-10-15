import type { Pace } from "./pace.svelte";

export interface UploadSink {
  readonly pace: Pace;
  readonly origin: string;
  readonly complete: (url: string) => void;
}

interface XhrMethods {
  readonly open: XMLHttpRequest["open"];
  readonly send: XMLHttpRequest["send"];
  readonly setRequestHeader: XMLHttpRequest["setRequestHeader"];
  readonly getResponseHeader: XMLHttpRequest["getResponseHeader"];
  readonly abort: XMLHttpRequest["abort"];
}

const UPLOAD_STEPS = 10;
const UPLOAD_STEP_MS = 220;

const fakeUrls = new WeakMap<XMLHttpRequest, string>();
const fakeAborted = new WeakSet<XMLHttpRequest>();

const progress = (type: string, loaded: number, total: number) =>
  new ProgressEvent(type, { lengthComputable: true, loaded, total });

const simulate = (request: XMLHttpRequest, url: string, sink: UploadSink, total: number) => {
  const aborted = () => fakeAborted.has(request);

  for (const step of Array.from({ length: UPLOAD_STEPS }, (_, index) => index + 1)) {
    sink.pace.after(UPLOAD_STEP_MS * step, () => {
      if (aborted()) return;

      request.upload.dispatchEvent(progress("progress", (total * step) / UPLOAD_STEPS, total));
    });
  }

  sink.pace.after(UPLOAD_STEP_MS * (UPLOAD_STEPS + 1), () => {
    if (aborted()) return;

    sink.complete(url);
    Object.defineProperty(request, "status", { configurable: true, value: 200 });
    request.onload?.call(request, progress("load", total, total));
    request.onloadend?.call(request, progress("loadend", total, total));
  });
};

export const patchUploads = (sink: () => UploadSink | undefined) => {
  const proto = XMLHttpRequest.prototype;
  const original: XhrMethods = {
    open: proto.open,
    send: proto.send,
    setRequestHeader: proto.setRequestHeader,
    getResponseHeader: proto.getResponseHeader,
    abort: proto.abort,
  };

  proto.open = function open(this: XMLHttpRequest, ...args: Parameters<XMLHttpRequest["open"]>) {
    const url = String(args[1]);
    const current = sink();

    if (current && url.startsWith(current.origin)) {
      fakeUrls.set(this, url);
      return;
    }

    Reflect.apply(original.open, this, args);
  } as XMLHttpRequest["open"];

  proto.setRequestHeader = function setRequestHeader(this: XMLHttpRequest, name, value) {
    if (fakeUrls.has(this)) return;

    original.setRequestHeader.call(this, name, value);
  };

  proto.getResponseHeader = function getResponseHeader(this: XMLHttpRequest, name) {
    if (fakeUrls.has(this)) return name.toLowerCase() === "etag" ? '"storybook"' : null;

    return original.getResponseHeader.call(this, name);
  };

  proto.send = function send(this: XMLHttpRequest, body) {
    const url = fakeUrls.get(this);
    const current = sink();

    if (url === undefined || current === undefined) {
      Reflect.apply(original.send, this, [body]);
      return;
    }

    simulate(this, url, current, body instanceof Blob ? body.size : 0);
  };

  proto.abort = function abort(this: XMLHttpRequest) {
    if (!fakeUrls.has(this)) {
      original.abort.call(this);
      return;
    }

    fakeAborted.add(this);
    this.onabort?.call(this, progress("abort", 0, 0));
  };

  return () => Object.assign(proto, original);
};
