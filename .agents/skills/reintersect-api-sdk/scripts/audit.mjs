import { existsSync, readdirSync, readFileSync } from "node:fs";
import { extname, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ROOT = fileURLToPath(new URL("../../../../", import.meta.url));
const rootArgumentIndex = process.argv.indexOf("--root");
const ROOT = resolve(
  rootArgumentIndex === -1 ? DEFAULT_ROOT : (process.argv[rootArgumentIndex + 1] ?? DEFAULT_ROOT),
);

const PRIMARY_SOURCE_ROOTS = [
  "packages/api/src",
  "packages/jsx/src",
  "packages/sdk/src",
  "apps/backend/src/public",
  "apps/backend/src/routes/public",
];

const CUSTOMER_PACKAGE_ROOTS = [
  "packages/api",
  "packages/jsx",
  "packages/sdk",
  "docs/packages/api-contract.mdx",
  "docs/packages/jsx.mdx",
  "docs/packages/sdk.mdx",
];
const IDEMPOTENCY_ROOTS = [
  "packages/api/src",
  "packages/sdk/src",
  "apps/backend/src/routes/public",
  "docs/packages/api-contract.mdx",
  "docs/packages/sdk.mdx",
];
const BACKEND_PUBLIC_ROOTS = ["apps/backend/src/public"];
const API_KEY_DASHBOARD_ROOT = "apps/dashboard/src/lib/components/ui/settings/parts/developer";

const TEXT_EXTENSIONS = new Set([
  ".cjs",
  ".cts",
  ".js",
  ".json",
  ".jsx",
  ".md",
  ".mdx",
  ".mjs",
  ".map",
  ".mts",
  ".svelte",
  ".ts",
  ".tsx",
]);

const IGNORED_PARTS = new Set([".turbo", "dist", "node_modules"]);
const LINE_BASELINES = new Map([["packages/api/src/schemas/documents/blocks/types.ts", 252]]);
const PROMISE_BOUNDARIES = new Set([
  "packages/jsx/src/internal/render.ts",
  "packages/jsx/src/internal/renderer/definitionProperties.ts",
  "packages/sdk/src/assets/sourceReader.ts",
  "packages/sdk/src/promiseClient.ts",
  "packages/sdk/src/result.ts",
]);

const toRepoPath = (path) => relative(ROOT, path).replaceAll("\\", "/");
const readText = (path) => readFileSync(path, "utf8");
const diagnostic = (severity, path, message) => ({ message, path: toRepoPath(path), severity });

const walk = (path) => {
  if (!existsSync(path)) return [];
  const entries = readdirSync(path, { withFileTypes: true });
  return entries.flatMap((entry) => {
    if (IGNORED_PARTS.has(entry.name)) return [];
    const child = resolve(path, entry.name);
    return entry.isDirectory() ? walk(child) : [child];
  });
};

const filesAt = (repoPath) => {
  const absolute = resolve(ROOT, repoPath);
  if (!existsSync(absolute)) return [];
  if (!extname(absolute)) return walk(absolute);
  return [absolute];
};

const textFilesAt = (repoPaths) =>
  repoPaths.flatMap(filesAt).filter((path) => TEXT_EXTENSIONS.has(extname(path)));

const isTestOrGenerated = (path) =>
  /(?:^|\/)(?:__tests__|testing)(?:\/|$)|\.(?:generated|spec|test)\.[^.]+$|TestSupport\.[^.]+$/u.test(
    toRepoPath(path),
  );

const isBackendRoute = (path) => toRepoPath(path).startsWith("apps/backend/src/routes/");
const countRouteGroups = (content) => content.match(/HttpApiBuilder\.group\b/gu)?.length ?? 0;
const countStaticRouteGroups = (content) =>
  content.match(/\b(?:export\s+)?const\s+[A-Za-z_$][\w$]*\s*=\s*HttpApiBuilder\.group\s*\(/gu)
    ?.length ?? 0;
const isSingleStaticGroupRoute = (path) =>
  isBackendRoute(path) && countStaticRouteGroups(readText(path)) === 1;

const countLines = (content) => {
  if (content.length === 0) return 0;
  return content.replace(/\r?\n$/u, "").split(/\r?\n/u).length;
};

const auditLineCounts = () =>
  textFilesAt(PRIMARY_SOURCE_ROOTS)
    .filter(
      (path) =>
        /\.(?:ts|tsx)$/u.test(path) && !isTestOrGenerated(path) && !isSingleStaticGroupRoute(path),
    )
    .flatMap((path) => {
      const lines = countLines(readText(path));
      const repoPath = toRepoPath(path);
      const baseline = LINE_BASELINES.get(repoPath);
      if (baseline !== undefined && lines > baseline) {
        return [
          diagnostic("error", path, `grew past its temporary ${baseline}-line baseline (${lines})`),
        ];
      }
      if (baseline !== undefined || lines <= 200) return [];
      if (lines <= 250) {
        return [diagnostic("warning", path, `has ${lines} lines; target at most 200`)];
      }
      return [diagnostic("error", path, `has ${lines} lines; decompose files above 250`)];
    });

const FORBIDDEN_CUSTOMER_TERMS = [
  { pattern: /\btiptap\b/iu, label: "editor package name" },
  { pattern: /\bprosemirror\b/iu, label: "editor engine name" },
  { pattern: /\bJSONContent\b/u, label: "editor storage type" },
];

const auditCustomerTerminology = () =>
  textFilesAt(CUSTOMER_PACKAGE_ROOTS).flatMap((path) => {
    const content = readText(path);
    return FORBIDDEN_CUSTOMER_TERMS.flatMap(({ label, pattern }) =>
      pattern.test(content)
        ? [diagnostic("error", path, `contains forbidden customer-facing ${label}`)]
        : [],
    );
  });

const APP_STREAM_SOURCE = /^packages\/(?:api\/src\/schemas|sdk\/src)\/stream[\w.]*$/u;
const APP_STREAM_DOC_SECTION =
  /^#{2,6} [^\n]*\bstreams?\b[^\n]*\n[\s\S]*?(?=^#{2,6} |(?![\s\S]))/gimu;

const idempotencyAuditText = (path) => {
  const repoPath = toRepoPath(path);
  if (APP_STREAM_SOURCE.test(repoPath)) return "";
  const content = readText(path);
  const auditedContent =
    extname(path) === ".mdx" ? content.replace(APP_STREAM_DOC_SECTION, "") : content;
  return `${repoPath}\n${auditedContent}`;
};

const auditIdempotency = () => {
  const contractPattern =
    /idempoten(?:cy|t)|Idempotency-Key|claim[- ]token|mutation[- ]key|request fingerprint|replay record|lease (?:record|state|token)/iu;
  const backendPattern =
    /Idempotency-Key|Reintersect\w*(?:Idempoten|Replay|Lease)|idempotency(?:Record|Store|Service|Lease)|(?:Mutation)?Replay(?:Record|Response|Service|State|Store)|Lease(?:Record|Service|State|Store|Token)|claim[- ]token|request fingerprint|replay (?:record|response|state)|lease (?:record|state|token)/iu;
  const contractDiagnostics = textFilesAt(IDEMPOTENCY_ROOTS).flatMap((path) =>
    contractPattern.test(idempotencyAuditText(path))
      ? [diagnostic("error", path, "contains idempotency machinery excluded from the MVP")]
      : [],
  );
  const backendDiagnostics = textFilesAt(BACKEND_PUBLIC_ROOTS).flatMap((path) =>
    backendPattern.test(`${toRepoPath(path)}\n${readText(path)}`)
      ? [diagnostic("error", path, "contains public HTTP replay or lease machinery")]
      : [],
  );
  return [...contractDiagnostics, ...backendDiagnostics];
};

const auditContractSchemas = () =>
  textFilesAt(["packages/api/src"]).flatMap((path) => {
    const content = readText(path);
    return [
      ...(/(?<!Schema\.)\bSchema\.(?:Any|Unknown)\b/u.test(content)
        ? [diagnostic("error", path, "uses Schema.Any or Schema.Unknown in the public contract")]
        : []),
      ...(/Data\.TaggedError\b/u.test(content)
        ? [diagnostic("error", path, "uses a non-schema error in the public contract")]
        : []),
      ...(/export class \w+Error extends (?!Schema\.TaggedError)/u.test(content)
        ? [diagnostic("error", path, "exports an error that is not a direct Schema.TaggedError")]
        : []),
    ];
  });

const auditRequestSchemas = () => {
  const path = resolve(ROOT, "packages/api/src/schemas/requests.ts");
  const content = readText(path);
  const schemaCount = content.match(/^export const Reintersect\w+Schema\s*=/gmu)?.length ?? 0;
  const strictCount =
    content.match(/\.annotations\(reintersectApiStrictAnnotations\)/gu)?.length ?? 0;
  const clientScopePattern = /\b(?:apiKeyId|memberId|orgId|userId|workspaceId|access)\s*:/u;
  return [
    ...(schemaCount > 0 && schemaCount === strictCount
      ? []
      : [
          diagnostic(
            "error",
            path,
            `does not strictly annotate every request schema (${strictCount}/${schemaCount})`,
          ),
        ]),
    ...(clientScopePattern.test(content)
      ? [diagnostic("error", path, "accepts API-key principal scope from a client request")]
      : []),
  ];
};

const auditPromiseBoundaries = () => {
  const pattern =
    /Effect\.(?:promise|runPromise|tryPromise)\b|\bnew Promise\b|\basync\s+(?:function\b|[A-Za-z_$][\w$]*\s*\()|\basync\s*(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*=>|\bPromise\.(?:all|allSettled|any|race|reject|resolve)\b|\.then\s*\(/gu;
  return textFilesAt(PRIMARY_SOURCE_ROOTS)
    .filter((path) => !isTestOrGenerated(path))
    .flatMap((path) => {
      const matches = readText(path).match(pattern) ?? [];
      return matches.length > 0 && !PROMISE_BOUNDARIES.has(toRepoPath(path))
        ? [
            diagnostic(
              "error",
              path,
              `crosses a Promise boundary outside an approved adapter (${matches.join(", ")})`,
            ),
          ]
        : [];
    });
};

const auditImportPaths = () => {
  const trivia = "(?:\\s|\\/\\*[\\s\\S]*?\\*\\/|\\/\\/[^\\n]*(?:\\n|$))*";
  const pattern = new RegExp(
    `(?:\\bfrom${trivia}|\\bimport(?:${trivia}\\(${trivia}|${trivia})|\\brequire${trivia}\\(${trivia})(["'\\x60])([^"'\\x60]*)\\1`,
    "gu",
  );
  const hasForbiddenImport = (content) =>
    Array.from(content.matchAll(pattern), (match) => match[2] ?? "").some(
      (specifier) => specifier.startsWith(".") && !/^\.\/[^/]+$/u.test(specifier),
    );

  return textFilesAt(PRIMARY_SOURCE_ROOTS).flatMap((path) =>
    hasForbiddenImport(readText(path))
      ? [diagnostic("error", path, "uses a relative import outside the allowed ./segment form")]
      : [],
  );
};

const auditRouteGroups = () =>
  textFilesAt(["apps/backend/src/routes/public"])
    .filter((path) => extname(path) === ".ts")
    .flatMap((path) => {
      const content = readText(path);
      const count = countRouteGroups(content);
      const staticCount = countStaticRouteGroups(content);
      const lines = countLines(content);
      return [
        ...(count > 1
          ? [
              diagnostic(
                "error",
                path,
                `contains ${count} HttpApiBuilder groups; keep one per file`,
              ),
            ]
          : []),
        ...(staticCount === 1 && lines > 500
          ? [
              diagnostic(
                "warning",
                path,
                `has ${lines} co-located route lines; perform a manual composition review`,
              ),
            ]
          : []),
      ];
    });

const auditCursorEncoding = () => {
  const pattern =
    /createHmac|crypto\.subtle\.sign|base64url|Buffer\.[\s\S]{0,120}\.toString\(["']base64(?:url)?["']\)|\bbtoa\s*\(|(?:encode|sign|verify)Cursor|jsonwebtoken|SignJWT/u;
  return textFilesAt(["packages/api/src", "packages/sdk/src", "apps/backend/src/public"]).flatMap(
    (path) =>
      pattern.test(readText(path))
        ? [diagnostic("error", path, "encodes or signs cursors instead of returning raw row IDs")]
        : [],
  );
};

const auditMutationRetries = () => {
  const retryOwnerPattern = /Effect\.(?:repeat|retry)\b|\bretrySchedule\b|\bwithRetry\b/u;
  const sdkProductionFiles = textFilesAt(["packages/sdk/src"]).filter(
    (path) => !isTestOrGenerated(path),
  );
  const retryDiagnostics = sdkProductionFiles.flatMap((path) => {
    const content = readText(path);
    if (!retryOwnerPattern.test(content)) return [];

    const isBoundedReadRetry =
      /Schedule\.(?:recurs|upTo)\b/u.test(content) &&
      /Schedule\.recurWhile\b/u.test(content) &&
      /Schedule\.jittered(?:With)?\b/u.test(content);
    return isBoundedReadRetry
      ? []
      : [diagnostic("error", path, "contains retry behavior that is not bounded and jittered")];
  });
  const forbiddenWritePolicyPattern =
    /withOperationPolicy\(\{[\s\S]{0,1200}?operation:\s*"(?:files\.upload|replies\.(?:create|update))"/u;
  const writePolicyDiagnostics = sdkProductionFiles.flatMap((path) =>
    forbiddenWritePolicyPattern.test(readText(path))
      ? [diagnostic("error", path, "routes an MVP mutation through automatic read retries")]
      : [],
  );
  const hiddenWriteRetryPattern =
    /\b(?:with\w*(?:Mutation|Upload|Write)\w*(?:Policy|Retry)|(?:mutation|upload|write)\w*Retry)\b/iu;
  const hiddenWriteRetryDiagnostics = sdkProductionFiles.flatMap((path) =>
    hiddenWriteRetryPattern.test(readText(path))
      ? [diagnostic("error", path, "introduces a write-specific retry or policy wrapper")]
      : [],
  );
  return [...retryDiagnostics, ...writePolicyDiagnostics, ...hiddenWriteRetryDiagnostics];
};

const parseManifest = (repoPath) => {
  const path = resolve(ROOT, repoPath);
  return { path, value: JSON.parse(readText(path)) };
};

const requiredExportsFor = (repoPath) => {
  if (repoPath.includes("/api/")) return [".", "./schemas", "./errors", "./server"];
  if (repoPath.includes("/sdk/")) {
    return [
      ".",
      "./effect",
      "./effect/jsx-runtime",
      "./effect/jsx-dev-runtime",
      "./jsx-runtime",
      "./jsx-dev-runtime",
    ];
  }
  return [".", "./jsx-runtime", "./jsx-dev-runtime"];
};

const auditManifest = (repoPath, expectedPrivate) => {
  const { path, value } = parseManifest(repoPath);
  const requiredExports = requiredExportsFor(repoPath);
  return [
    ...(value.private === expectedPrivate
      ? []
      : [diagnostic("error", path, `must set private to ${expectedPrivate}`)]),
    ...(value.type === "module" ? [] : [diagnostic("error", path, "must be ESM")]),
    ...(value.sideEffects === false
      ? []
      : [diagnostic("error", path, "must set sideEffects to false")]),
    ...requiredExports.flatMap((key) =>
      value.exports?.[key] === undefined
        ? [diagnostic("error", path, `is missing the explicit ${key} export`)]
        : [],
    ),
  ];
};

const auditPackageBoundaries = () => {
  const sdk = parseManifest("packages/sdk/package.json");
  const sdkConfigPath = resolve(ROOT, "packages/sdk/tsdown.config.ts");
  const sdkConfig = readText(sdkConfigPath);
  const bundledDependencies = ["bundledDependencies", "bundleDependencies"].flatMap((field) => {
    const value = sdk.value[field];
    if (Array.isArray(value)) return value;
    return value === undefined ? [] : Object.keys(value);
  });
  const bundlesPrivateContract =
    /alwaysBundle\s*:\s*\[[^\]]*["']@reintersect\/api["'][^\]]*\]/su.test(sdkConfig) ||
    /noExternal\s*:\s*\[\s*\/\.\*\/[a-z]*\s*\]/su.test(sdkConfig);
  const keepsEffectExternal =
    /const\s+effectExternal\s*=\s*\/[^\n]*@effect\\\/platform[^\n]*effect[^\n]*\/[a-z]*;/u.test(
      sdkConfig,
    ) && /external\s*:\s*\[\s*effectExternal\s*\]/u.test(sdkConfig);
  const isolatesEffectJsx =
    /outDir\s*:\s*["']dist\/effect["']/u.test(sdkConfig) &&
    /["']jsx-runtime["']\s*:\s*["']src\/effect-jsx-runtime\.ts["']/u.test(sdkConfig) &&
    /["']jsx-dev-runtime["']\s*:\s*["']src\/effect-jsx-dev-runtime\.ts["']/u.test(sdkConfig);
  return [
    ...auditManifest("packages/api/package.json", true),
    ...auditManifest("packages/jsx/package.json", true),
    ...auditManifest("packages/sdk/package.json", false),
    ...["dependencies", "optionalDependencies", "peerDependencies"].flatMap((field) =>
      sdk.value[field]?.["@reintersect/api"] === undefined
        ? []
        : [diagnostic("error", sdk.path, `publishes the private API package through ${field}`)],
    ),
    ...(bundledDependencies.includes("@reintersect/api")
      ? [diagnostic("error", sdk.path, "publishes the private API package as a bundled dependency")]
      : []),
    ...(bundlesPrivateContract
      ? []
      : [diagnostic("error", sdkConfigPath, "must bundle the private API contract")]),
    ...(keepsEffectExternal
      ? []
      : [diagnostic("error", sdkConfigPath, "must keep Effect and Effect Platform external")]),
    ...(isolatesEffectJsx
      ? []
      : [
          diagnostic(
            "error",
            sdkConfigPath,
            "must isolate the Effect JSX runtime from the async bundle",
          ),
        ]),
  ];
};

const auditApiKeyBoundaries = () => {
  const metadataPath = resolve(ROOT, "packages/effect/src/schema/apiKey.ts");
  const metadata = readText(metadataPath);
  const dashboardPath = resolve(ROOT, API_KEY_DASHBOARD_ROOT);
  const apiKeysComponentPath = resolve(dashboardPath, "ApiKeys.svelte");
  const apiKeysComponent = readText(apiKeysComponentPath);
  const apiKeyTablePath = resolve(dashboardPath, "apiKeyTable.ts");
  const apiKeyTable = readText(apiKeyTablePath);
  const developerQueryPath = resolve(ROOT, "packages/zero/src/queries/developer.ts");
  const developerQuery = readText(developerQueryPath);
  const prismaAuthPath = resolve(ROOT, "packages/database/prisma/auth.prisma");
  const prismaAuth = readText(prismaAuthPath);
  const prismaSchemaPath = resolve(ROOT, "packages/database/prisma/schema.prisma");
  const prismaSchema = readText(prismaSchemaPath);
  const apiKeyHooksPath = resolve(ROOT, "apps/backend/src/auth/apiKeyHooks.ts");
  const apiKeyHooks = readText(apiKeyHooksPath);
  const dashboardReadPattern = /\bfetch\s*\(|\.apiKey\.(?:get|list)\b/u;
  const dashboardReadDiagnostics = textFilesAt([API_KEY_DASHBOARD_ROOT])
    .filter((path) => !isTestOrGenerated(path))
    .flatMap((path) =>
      dashboardReadPattern.test(readText(path))
        ? [diagnostic("error", path, "reads API keys outside Zero")]
        : [],
    );
  const duplicateProjectionDiagnostics = textFilesAt(["packages/database/prisma/migrations"])
    .filter((path) => readText(path).includes("ReintersectApiKeyPublic"))
    .map((path) => diagnostic("error", path, "persists the removed duplicate API-key projection"));
  return [
    ...(/ApiKeyAccessSchema\s*=\s*Schema\.Literal\("read",\s*"readWrite"\)/u.test(metadata) &&
    !/["'](?:Read|ReadWrite)["']/u.test(metadata)
      ? []
      : [
          diagnostic("error", metadataPath, "does not use only canonical lowercase API-key access"),
        ]),
    ...(apiKeysComponent.includes("useZeroQuery") &&
    apiKeysComponent.includes("queries.developer.apiKeys")
      ? []
      : [diagnostic("error", apiKeysComponentPath, "does not read API keys through Zero")]),
    ...(developerQuery.includes("builder.apikey") &&
    developerQuery.includes('where("userId", "=", ctx.userId)')
      ? []
      : [
          diagnostic(
            "error",
            developerQueryPath,
            "does not query the user-scoped Better Auth API-key table through Zero",
          ),
        ]),
    ...(!(
      prismaAuth.includes("model ReintersectApiKeyPublic") ||
      prismaSchema.includes('excludeTables = ["Apikey"]')
    )
      ? []
      : [
          diagnostic(
            "error",
            prismaAuthPath,
            "adds a duplicate API-key projection instead of syncing the existing table",
          ),
        ]),
    ...(apiKeyTable.includes("getApiKeyMetadata(source.metadata)") &&
    apiKeyTable.includes("metadata.memberId === memberId") &&
    !apiKeyTable.includes("...source")
      ? []
      : [
          diagnostic(
            "error",
            apiKeyTablePath,
            "does not strictly derive member-scoped API-key display rows",
          ),
        ]),
    ...(apiKeyHooks.includes("loadActiveApiKeyMember(scope)") &&
    apiKeyHooks.includes("normalizeApiKeyCreateMetadata(submitted.metadata, member.id)")
      ? []
      : [
          diagnostic(
            "error",
            apiKeyHooksPath,
            "does not derive API-key member scope from the authenticated active member",
          ),
        ]),
    ...duplicateProjectionDiagnostics,
    ...dashboardReadDiagnostics,
  ];
};

const auditCatalogParity = () => {
  const apiPath = resolve(ROOT, "packages/api/src/documentValues.generated.ts");
  const jsxPath = resolve(ROOT, "packages/jsx/src/documentValues.generated.ts");
  return readText(apiPath) === readText(jsxPath)
    ? []
    : [diagnostic("error", apiPath, "does not match the generated JSX document catalog")];
};

const auditSdkDist = () => {
  const dist = resolve(ROOT, "packages/sdk/dist");
  if (!existsSync(dist)) return [];
  const pattern = /@reintersect\/api|[\\/]api[\\/](?:src|dist)[\\/]|"sourcesContent"/iu;
  const publishedTextFiles = textFilesAt(["packages/sdk/dist"]);
  const sourceMapDiagnostics = walk(dist)
    .filter((path) => path.endsWith(".map"))
    .map((path) => diagnostic("error", path, "publishes a forbidden source map"));
  const sourceMapReferenceDiagnostics = publishedTextFiles.flatMap((path) =>
    readText(path).includes("sourceMappingURL")
      ? [diagnostic("error", path, "references a forbidden source map")]
      : [],
  );
  const privateReferenceDiagnostics = publishedTextFiles.flatMap((path) =>
    pattern.test(readText(path))
      ? [diagnostic("error", path, "leaks private contract paths or source content")]
      : [],
  );
  return [
    ...sourceMapDiagnostics,
    ...sourceMapReferenceDiagnostics,
    ...privateReferenceDiagnostics,
  ];
};

const auditCustomerDistTerminology = () =>
  textFilesAt(["packages/api/dist", "packages/jsx/dist", "packages/sdk/dist"]).flatMap((path) => {
    const content = readText(path);
    return FORBIDDEN_CUSTOMER_TERMS.flatMap(({ label, pattern }) =>
      pattern.test(content)
        ? [diagnostic("error", path, `contains bundled customer-facing ${label}`)]
        : [],
    );
  });

const diagnostics = [
  ...auditLineCounts(),
  ...auditCustomerTerminology(),
  ...auditIdempotency(),
  ...auditContractSchemas(),
  ...auditRequestSchemas(),
  ...auditPromiseBoundaries(),
  ...auditImportPaths(),
  ...auditRouteGroups(),
  ...auditCursorEncoding(),
  ...auditMutationRetries(),
  ...auditPackageBoundaries(),
  ...auditApiKeyBoundaries(),
  ...auditCatalogParity(),
  ...auditSdkDist(),
  ...auditCustomerDistTerminology(),
].sort((left, right) =>
  `${left.severity}:${left.path}:${left.message}`.localeCompare(
    `${right.severity}:${right.path}:${right.message}`,
  ),
);

const output = diagnostics
  .map(({ message, path, severity }) => `${severity.toUpperCase()} ${path}: ${message}`)
  .join("\n");

if (output.length > 0) process.stdout.write(`${output}\n`);

const errorCount = diagnostics.filter(({ severity }) => severity === "error").length;
const warningCount = diagnostics.length - errorCount;
process.stdout.write(`audit: ${errorCount} error(s), ${warningCount} warning(s)\n`);

if (errorCount > 0) process.exit(1);
