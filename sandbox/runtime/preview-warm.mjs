import { Agent as HttpAgent, request as httpRequest } from "node:http";
import { Agent as HttpsAgent, request as httpsRequest } from "node:https";
import { init, parse } from "es-module-lexer";

const DRAIN_GRACE_MS = 5_000;
const MAX_ENTRY_REDIRECTS = 3;
const VITE_CLIENT_PATH = "/@vite/client";
const HTML_ACCEPT = "text/html";
const MODULE_ACCEPT = "*/*";
const SCRIPT_TAG = /<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi;
const TYPE_ATTRIBUTE = /(?:^|\s)type\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i;
const SRC_ATTRIBUTE = /(?:^|\s)src\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i;
const INLINE_SCRIPT_TYPES = new Set(["", "module", "text/javascript", "application/javascript"]);
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const PUBLIC_PROTOCOLS = new Set(["http:", "https:"]);
const RELATIVE_SPECIFIER = /^\.{0,2}\//;
const JAVASCRIPT_TYPE = /javascript|ecmascript/;
const TRANSPORTS = {
  http: { send: httpRequest, Agent: HttpAgent },
  https: { send: httpsRequest, Agent: HttpsAgent },
};

const isHtml = ({ status, contentType }) => status === 200 && contentType.includes("html");

const isJavaScript = ({ status, contentType }) =>
  status === 200 && JAVASCRIPT_TYPE.test(contentType);

const elapsed = (crawl) => performance.now() - crawl.startedAt;

const pathOf = (url) => `${url.pathname}${url.search}`;

const createCrawl = ({ port, protocol, host, limit, concurrency, budgetMs }) => {
  const base = new URL(`http://${host}/`);
  const transport = TRANSPORTS[protocol];

  return {
    port,
    host,
    limit,
    concurrency,
    budgetMs,
    base,
    send: transport.send,
    agent: new transport.Agent({ keepAlive: true, maxSockets: concurrency }),
    tls: protocol === "https" ? { rejectUnauthorized: false, servername: base.hostname } : {},
    startedAt: performance.now(),
    known: new Set(),
    queues: { static: [], dynamic: [] },
    active: new Set(),
    requests: new Set(),
    urls: [],
    expired: false,
    finished: Promise.withResolvers(),
  };
};

const fetchPath = ({ crawl, path, accept, keep }) =>
  new Promise((resolve, reject) => {
    const request = crawl.send({
      host: "127.0.0.1",
      port: crawl.port,
      method: "GET",
      path,
      agent: crawl.agent,
      headers: {
        host: crawl.host,
        "x-forwarded-host": crawl.host,
        "x-forwarded-proto": "https",
        accept,
      },
      ...crawl.tls,
    });

    crawl.requests.add(request);
    request.on("response", (response) => {
      const head = {
        status: response.statusCode ?? 0,
        contentType: String(response.headers["content-type"] ?? "").toLowerCase(),
        location: response.headers.location,
      };
      const chunks = keep(head) ? [] : undefined;

      if (chunks === undefined) response.resume();
      else response.on("data", (chunk) => chunks.push(chunk));
      response.on("error", reject);
      response.on("end", () =>
        resolve({
          ...head,
          body: chunks === undefined ? undefined : Buffer.concat(chunks).toString("utf8"),
        }),
      );
    });
    request.on("error", reject);
    request.on("close", () => {
      crawl.requests.delete(request);
      reject(new Error("Preview warm request closed before its response ended"));
    });
    request.end();
  });

const expire = (crawl) => {
  crawl.expired = true;
  for (const request of crawl.requests) request.destroy();
};

const enqueue = ({ crawl, url, kind }) => {
  if (url === null) return;
  if (url.protocol !== crawl.base.protocol || url.host !== crawl.base.host) return;

  const path = pathOf(url);

  if (crawl.known.has(path) || crawl.known.size >= crawl.limit) return;
  crawl.known.add(path);
  crawl.queues[kind].push({ path, href: url.href, kind });
};

const importsOf = (source) => {
  try {
    return parse(source)[0];
  } catch {
    return [];
  }
};

const isWarmable = (record) =>
  typeof record.specifier === "string" &&
  !record.glob &&
  !record.typeOnly &&
  !record.probablyTypeOnly;

const resolveSpecifier = (specifier, base) =>
  RELATIVE_SPECIFIER.test(specifier) || URL.canParse(specifier) ? URL.parse(specifier, base) : null;

const enqueueImports = ({ crawl, source, base }) => {
  for (const record of importsOf(source).filter(isWarmable)) {
    enqueue({
      crawl,
      url: resolveSpecifier(record.specifier, base),
      kind: record.type === "dynamic" ? "dynamic" : "static",
    });
  }
};

const attributeValue = (attributes, pattern) =>
  attributes
    .match(pattern)
    ?.slice(1)
    .find((value) => value !== undefined);

const enqueueEntries = ({ crawl, html, base }) => {
  for (const [, attributes, content] of html.matchAll(SCRIPT_TAG)) {
    const type = (attributeValue(attributes, TYPE_ATTRIBUTE) ?? "").trim().toLowerCase();
    const src = attributeValue(attributes, SRC_ATTRIBUTE);

    if (src === undefined && INLINE_SCRIPT_TYPES.has(type)) {
      enqueueImports({ crawl, source: content, base });
    }
    if (src !== undefined && type === "module") {
      enqueue({ crawl, url: URL.parse(src, base), kind: "static" });
    }
  }
};

const redirectTarget = ({ crawl, page, url }) => {
  if (!REDIRECT_STATUSES.has(page.status) || page.location === undefined) return null;

  const next = URL.parse(page.location, url);

  if (next === null || !PUBLIC_PROTOCOLS.has(next.protocol)) return null;
  if (next.host !== crawl.base.host) return null;

  return new URL(pathOf(next), crawl.base);
};

const openEntry = async ({ crawl, url, redirects }) => {
  const page = await fetchPath({ crawl, path: pathOf(url), accept: HTML_ACCEPT, keep: isHtml });
  const next = redirects < MAX_ENTRY_REDIRECTS ? redirectTarget({ crawl, page, url }) : null;

  return next === null
    ? { ...page, url }
    : openEntry({ crawl, url: next, redirects: redirects + 1 });
};

const probeViteClient = (crawl) =>
  fetchPath({ crawl, path: VITE_CLIENT_PATH, accept: MODULE_ACCEPT, keep: isJavaScript }).then(
    (response) => response.body,
    () => undefined,
  );

const hasStaticInFlight = (crawl) => [...crawl.active].some((job) => job.kind === "static");

const nextJob = (crawl) =>
  crawl.queues.static.shift() ??
  (hasStaticInFlight(crawl) ? undefined : crawl.queues.dynamic.shift());

const visit = ({ crawl, job, response }) => {
  crawl.urls.push(job.path);
  if (response.body !== undefined) {
    enqueueImports({ crawl, source: response.body, base: job.href });
  }
};

const startJob = (crawl, job) => {
  crawl.active.add(job);
  fetchPath({ crawl, path: job.path, accept: MODULE_ACCEPT, keep: isJavaScript })
    .then((response) => visit({ crawl, job, response }))
    .catch(() => undefined)
    .finally(() => {
      crawl.active.delete(job);
      pump(crawl);
    });
};

const pump = (crawl) => {
  while (crawl.active.size < crawl.concurrency && elapsed(crawl) < crawl.budgetMs) {
    const job = nextJob(crawl);

    if (job === undefined) break;
    startJob(crawl, job);
  }

  if (crawl.active.size === 0) crawl.finished.resolve();
};

const summarize = (crawl, vite) => ({
  vite,
  modules: crawl.urls.length,
  ms: Math.round(elapsed(crawl)),
  urls: crawl.urls,
});

export const warmPreview = async ({
  port,
  protocol = "http",
  host,
  limit = 5000,
  concurrency = 32,
  budgetMs = 60000,
}) => {
  await init();

  const crawl = createCrawl({ port, protocol, host, limit, concurrency, budgetMs });
  const graceTimer = setTimeout(() => expire(crawl), budgetMs + DRAIN_GRACE_MS);

  try {
    const entry = await openEntry({ crawl, url: crawl.base, redirects: 0 }).catch((error) => {
      if (crawl.expired) return undefined;
      throw error;
    });

    if (entry?.body === undefined) return summarize(crawl, false);

    const client = await probeViteClient(crawl);

    if (client === undefined) return summarize(crawl, false);

    crawl.known.add(VITE_CLIENT_PATH);
    enqueueImports({ crawl, source: client, base: new URL(VITE_CLIENT_PATH, crawl.base).href });
    enqueueEntries({ crawl, html: entry.body, base: entry.url.href });
    pump(crawl);
    await crawl.finished.promise;

    return summarize(crawl, true);
  } finally {
    clearTimeout(graceTimer);
    crawl.agent.destroy();
  }
};
