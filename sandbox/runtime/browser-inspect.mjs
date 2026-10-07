import { execFile } from "node:child_process";
import { readdir, rm, stat, writeFile } from "node:fs/promises";
import { promisify } from "node:util";
import {
  BODY_MAX_CHARS,
  BROWSER_SCREENSHOT_DIR,
  BrowserOpError,
  MODEL_IMAGE_MAX_EDGE,
  SCREENSHOT_KEEP,
} from "./browser-protocol.mjs";
import { refLocator } from "./browser-session.mjs";

const execFilePromise = promisify(execFile);
const STATIC_TYPES = new Set(["image", "font", "stylesheet", "script", "media", "manifest"]);
const SEVERITY = { error: 0, warning: 1, info: 2, log: 2 };
const LEVELS = { error: 0, warning: 1, info: 2, all: 3 };
const SAFE_FILE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.(png|jpe?g)$/;

const invalid = (message) => {
  throw new BrowserOpError("INVALID_PARAMS", message);
};

const jpegSize = (buffer, offset = 2) => {
  if (offset + 9 > buffer.length || buffer[offset] !== 0xff) return { width: 0, height: 0 };

  const marker = buffer[offset + 1];
  const isFrame = marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);

  if (isFrame)
    return { height: buffer.readUInt16BE(offset + 5), width: buffer.readUInt16BE(offset + 7) };

  return jpegSize(buffer, offset + 2 + buffer.readUInt16BE(offset + 2));
};

const imageSize = (buffer, type) =>
  type === "png"
    ? { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) }
    : jpegSize(buffer);

const downscale = async (source, destination) => {
  try {
    await execFilePromise("magick", [
      source,
      "-resize",
      `${MODEL_IMAGE_MAX_EDGE}x${MODEL_IMAGE_MAX_EDGE}>`,
      destination,
    ]);
    return destination;
  } catch {
    return source;
  }
};

const pruneScreenshots = async (dir) => {
  const names = await readdir(dir);
  const entries = await Promise.all(
    names.map(async (name) => ({ name, mtime: (await stat(`${dir}/${name}`)).mtimeMs })),
  );
  const stale = entries.toSorted((left, right) => right.mtime - left.mtime).slice(SCREENSHOT_KEEP);

  await Promise.all(stale.map(({ name }) => rm(`${dir}/${name}`, { force: true })));
};

export const screenshotOp = async (session, params) => {
  const { page } = session.current;
  const fileName = SAFE_FILE_NAME.test(params.fileName ?? "")
    ? params.fileName
    : invalid("fileName must be a plain .png or .jpeg file name");
  const type = params.type === "jpeg" ? "jpeg" : "png";
  const fullPage = params.ref === undefined && params.fullPage === true;
  const dir = `${session.stateDir}/${BROWSER_SCREENSHOT_DIR}`;
  const path = `${dir}/${fileName}`;
  const options = {
    type,
    scale: fullPage || params.scale === "css" ? "css" : "device",
    ...(type === "jpeg" ? { quality: 90 } : {}),
  };
  const buffer =
    params.ref === undefined
      ? await page.screenshot({ ...options, fullPage })
      : await (await refLocator(page, { ref: params.ref, element: params.element })).screenshot(
          options,
        );
  const { width, height } = imageSize(buffer, type);

  await writeFile(path, buffer);

  const modelPath =
    Math.max(width, height) > MODEL_IMAGE_MAX_EDGE
      ? await downscale(path, `${dir}/model-${fileName}`)
      : path;

  await pruneScreenshots(dir);

  return { path, modelPath, width, height, bytes: buffer.length };
};

export const consoleOp = (session, params) => {
  const tab = session.current;
  const threshold =
    LEVELS[params.level ?? "info"] ?? invalid("level must be error, warning, info or all");
  const source = params.all === true ? tab?.ring : tab?.messages;
  const messages = (source ?? []).filter((message) => (SEVERITY[message.type] ?? 3) <= threshold);

  return { messages, count: messages.length };
};

export const requestsOp = (session, params) => {
  const entries = session.current?.requests ?? [];
  const filter = typeof params.filter === "string" ? params.filter.toLowerCase() : "";
  const requests = entries
    .filter(({ request }) => params.static === true || !STATIC_TYPES.has(request.resourceType()))
    .filter(({ request }) => request.url().toLowerCase().includes(filter))
    .map(({ index, request, response, failure }) => ({
      index,
      method: request.method(),
      url: request.url(),
      status: response?.status() ?? null,
      resourceType: request.resourceType(),
      failure: failure ?? null,
    }));

  return { requests, count: requests.length };
};

const describeBody = (buffer) => {
  if (buffer === null || buffer === undefined) return { body: "", bytes: 0 };

  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);

    if (text.includes("\u0000")) return { binary: true, bytes: buffer.length };

    return {
      body: text.slice(0, BODY_MAX_CHARS),
      bytes: buffer.length,
      truncated: text.length > BODY_MAX_CHARS,
    };
  } catch {
    return { binary: true, bytes: buffer.length };
  }
};

const unavailable = () => ({ unavailable: "body no longer available" });

const REQUEST_PARTS = {
  summary: async ({ index, request, response, failure, startedAt, finishedAt }) => ({
    index,
    method: request.method(),
    url: request.url(),
    resourceType: request.resourceType(),
    status: response?.status() ?? null,
    statusText: response?.statusText() ?? null,
    failure: failure ?? null,
    startedAt: new Date(startedAt).toISOString(),
    durationMs: finishedAt === undefined ? null : finishedAt - startedAt,
    redirectedFrom: request.redirectedFrom()?.url() ?? null,
  }),
  requestHeaders: ({ request }) => request.allHeaders(),
  requestBody: ({ request }) => describeBody(request.postDataBuffer()),
  responseHeaders: ({ response }) => response?.allHeaders() ?? {},
  responseBody: ({ response }) =>
    response === undefined ? unavailable() : response.body().then(describeBody, unavailable),
};

export const requestOp = async (session, params) => {
  const entry = session.current.requests.find(({ index }) => index === params.index);
  const part = params.part ?? "summary";
  const read = Object.hasOwn(REQUEST_PARTS, part)
    ? REQUEST_PARTS[part]
    : invalid(`Unknown part ${part}`);

  if (entry === undefined) invalid(`No request at index ${params.index}; list requests again`);

  return { index: entry.index, part, value: await read(entry) };
};
