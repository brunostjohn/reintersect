import { pipeline } from "node:stream";

const VIEWER_HEADER = "x-reintersect-preview-viewer";
const CONDITIONAL_HEADERS = new Set(["if-none-match", "if-modified-since"]);
const JAVASCRIPT_TYPE = /javascript|ecmascript/i;
const MAX_PREFIX_BYTES = 256 * 1024;
const HEAD_CLOSE_TAG = /<\/head\s*>/i;
const BODY_OPEN_TAG = /<body(?:\s[^>]*)?>/i;
const HTML_OPEN_TAG = /<html(?:\s[^>]*)?>/i;
const DOCTYPE = /<!doctype(?:\s[^>]*)?>/i;
const REFERENCE_ATTRIBUTE = /\s(?:src|href)\s*=\s*(?:"([^"]*)"|'([^']*)')/gi;
const CSP_PRELOAD_BLOCKERS = /'nonce-|'strict-dynamic'/i;

const pathnameOf = (url) => url.split("?")[0];

const manifestKey = ({ port, path }) => `${port} ${path}`;

const mergeManifest = ({ recorded, previous, maxEntries }) => {
  const recordedPaths = new Set(recorded.map(pathnameOf));
  const retained = previous.filter((url) => !recordedPaths.has(pathnameOf(url)));

  return [...recorded, ...retained].slice(0, maxEntries);
};

export const createPreloadRecorder = ({
  idleMs = 10_000,
  maxEntries = 3000,
  maxManifests = 200,
  now = () => performance.now(),
} = {}) => {
  const recordings = new Map();
  const manifests = new Map();
  const remember = (key, urls) => {
    manifests.delete(key);
    manifests.set(key, urls);
    if (manifests.size > maxManifests) manifests.delete(manifests.keys().next().value);
  };
  const close = (viewer) => {
    const recording = recordings.get(viewer);

    recordings.delete(viewer);
    if (recording === undefined || recording.urls.size === 0) return;

    const key = manifestKey(recording);
    const previous = manifests.get(key) ?? [];

    remember(key, mergeManifest({ recorded: [...recording.urls], previous, maxEntries }));
  };

  return {
    document: ({ viewer, port, path }) => {
      close(viewer);
      recordings.set(viewer, { port, path, urls: new Set(), lastAt: now() });
    },
    script: ({ viewer, port, url }) => {
      const recording = recordings.get(viewer);
      const at = now();

      if (recording === undefined) return;
      if (at - recording.lastAt > idleMs) {
        close(viewer);
        return;
      }
      if (recording.port !== port) return;

      recording.lastAt = at;
      if (recording.urls.size < maxEntries) recording.urls.add(url);
    },
    manifest: ({ port, path }) => {
      const key = manifestKey({ port, path });
      const urls = manifests.get(key);

      if (urls !== undefined) remember(key, urls);

      return urls;
    },
  };
};

const escapeAttribute = (value) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

const referencedUrls = (html) =>
  new Set([...html.matchAll(REFERENCE_ATTRIBUTE)].map(([, double, single]) => double ?? single));

const missingUrls = ({ html, urls }) => {
  const referenced = referencedUrls(html);

  return urls.filter((url) => !referenced.has(url) && !referenced.has(escapeAttribute(url)));
};

const spliceLinks = ({ html, index, urls }) => {
  const links = urls.map((url) => `<link rel="modulepreload" href="${escapeAttribute(url)}">`);

  return `${html.slice(0, index)}${links.join("")}${html.slice(index)}`;
};

const indexBefore = (html, pattern) => html.match(pattern)?.index;

const indexAfter = (html, pattern) => {
  const match = html.match(pattern);

  return match === null ? undefined : match.index + match[0].length;
};

const insertionIndex = (html) =>
  indexBefore(html, HEAD_CLOSE_TAG) ??
  indexAfter(html, BODY_OPEN_TAG) ??
  indexAfter(html, HTML_OPEN_TAG) ??
  indexAfter(html, DOCTYPE);

export const injectModulePreload = ({ html, urls }) => {
  const index = insertionIndex(html);

  if (index === undefined) return html;

  return spliceLinks({ html, index, urls: missingUrls({ html, urls }) });
};

export const cspBlocksPreload = (csp) => CSP_PRELOAD_BLOCKERS.test(csp ?? "");

const withoutConditionals = (headers) =>
  Object.fromEntries(Object.entries(headers).filter(([name]) => !CONDITIONAL_HEADERS.has(name)));

const withoutLength = (headers) =>
  Object.fromEntries(Object.entries(headers).filter(([name]) => name !== "content-length"));

const isRecordableScript = ({ statusCode, headers }) =>
  statusCode === 304 || (statusCode === 200 && JAVASCRIPT_TYPE.test(headers["content-type"] ?? ""));

const isInjectable = ({ statusCode, headers }) =>
  statusCode === 200 &&
  (headers["content-type"] ?? "").toLowerCase().includes("text/html") &&
  headers["content-encoding"] === undefined &&
  !cspBlocksPreload(headers["content-security-policy"]);

const sendWithPreload = ({ response, upstreamResponse, headers, urls }) => {
  const buffered = { chunks: [], bytes: 0 };
  const prefix = () => Buffer.concat(buffered.chunks).toString("latin1");
  const writePrefix = (html, index) => {
    if (index === undefined) {
      response.writeHead(200, headers);
      response.write(Buffer.concat(buffered.chunks));
      return;
    }

    const missing = missingUrls({ html, urls });

    response.writeHead(200, {
      ...withoutLength(headers),
      "x-reintersect-preload": String(missing.length),
    });
    response.write(Buffer.from(spliceLinks({ html, index, urls: missing }), "latin1"));
  };
  const collect = (chunk) => {
    buffered.chunks.push(chunk);
    buffered.bytes += chunk.length;

    const html = prefix();
    const index = indexBefore(html, HEAD_CLOSE_TAG);

    if (index === undefined && buffered.bytes < MAX_PREFIX_BYTES) return;

    upstreamResponse.off("data", collect);
    upstreamResponse.off("end", finish);
    writePrefix(html, index);
    pipeline(upstreamResponse, response, () => undefined);
  };
  const finish = () => {
    const html = prefix();

    writePrefix(html, insertionIndex(html));
    response.end();
  };

  upstreamResponse.on("data", collect);
  upstreamResponse.on("end", finish);
  upstreamResponse.on("error", () => response.destroy());
};

export const openPreloadExchange = ({ recorder, request, port }) => {
  const viewer = request.headers[VIEWER_HEADER] || undefined;
  const destination = request.headers["sec-fetch-dest"];
  const mode = request.headers["sec-fetch-mode"];
  const path = pathnameOf(request.url);
  const navigation = viewer !== undefined && request.method === "GET" && destination === "document";
  const moduleLoad = viewer !== undefined && destination === "script" && mode === "cors";

  if (navigation) recorder.document({ viewer, port, path });

  const urls = navigation ? recorder.manifest({ port, path }) : undefined;

  return {
    forwardHeaders: (headers) => (urls === undefined ? headers : withoutConditionals(headers)),
    respond: ({ response, upstreamResponse, headers }) => {
      if (moduleLoad && isRecordableScript(upstreamResponse)) {
        recorder.script({ viewer, port, url: request.url });
      }
      if (urls === undefined || !isInjectable(upstreamResponse)) return false;

      sendWithPreload({ response, upstreamResponse, headers, urls });
      return true;
    },
  };
};
