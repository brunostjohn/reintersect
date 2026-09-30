import { createHash } from "node:crypto";
import { basename } from "node:path";
import {
  PORTLESS_PROXY_PORT,
  type PortSet,
  STACK_PORT_BASE,
  STACK_PORT_BLOCK_SIZE,
  type StackLease,
  type StackPorts,
  type StackSource,
  type StackUrls,
} from "#types";

const normalizeWorktreeName = (worktreePath: string) => {
  const normalized = basename(worktreePath)
    .toLowerCase()
    .replace(/^(rei-|reintersect-?)/u, "")
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, 30);

  return normalized || "worktree";
};

export const createStackSlug = (worktreePath: string) => {
  const hash = createHash("sha256").update(worktreePath).digest("hex").slice(0, 6);
  return `${normalizeWorktreeName(worktreePath)}-${hash}`;
};

const createPortSet = (base: number): PortSet => ({
  backend: base,
  worker: base + 1,
  dashboard: base + 2,
  mcp: base + 3,
  connect: base + 4,
  landing: base + 5,
  mobile: base + 6,
  postgres: base + 10,
  redis: base + 11,
  meilisearch: base + 12,
  zero: base + 13,
  toxiproxy: base + 14,
  jaeger: base + 15,
  otlpGrpc: base + 16,
  otlpHttp: base + 17,
});

export const memoPort = (ports: PortSet) => ports.mobile + 1;

export const previewPort = (ports: PortSet) => ports.mobile + 2;

export const sharedPort = (ports: PortSet) => ports.mobile + 3;

export const previewRoot = (lease: StackLease) =>
  new URL(lease.urls.dashboard).hostname.replace(/^dashboard\./u, "previews.");

export const sharedOrigin = (lease: StackLease) =>
  new URL(lease.urls.dashboard).origin.replace("://dashboard.", "://shared.");

export const createStackPorts = (slot: number): StackPorts => {
  const base = STACK_PORT_BASE + slot * STACK_PORT_BLOCK_SIZE;
  return {
    dev: createPortSet(base),
    e2e: createPortSet(base + 50),
  };
};

export const STACK_ALIAS_SERVICES = [
  "dashboard",
  "api",
  "zero",
  "search",
  "inspector",
  "shared",
] as const;

export type StackAliasService = (typeof STACK_ALIAS_SERVICES)[number];

export const createAliasName = (service: StackAliasService, slug: string) =>
  `${service}.${slug}.reintersect`;

export const createStackUrls = (slug: string): StackUrls => ({
  dashboard: `https://dashboard.${slug}.reintersect.local:${PORTLESS_PROXY_PORT}`,
  api: `https://api.${slug}.reintersect.local:${PORTLESS_PROXY_PORT}`,
  zero: `https://zero.${slug}.reintersect.local:${PORTLESS_PROXY_PORT}`,
  search: `https://search.${slug}.reintersect.local:${PORTLESS_PROXY_PORT}`,
});

interface CreateStackLeaseOptions {
  readonly createdAt: number;
  readonly ownerPid: number;
  readonly source?: StackSource;
  readonly slot: number;
  readonly worktreePath: string;
}

export const createStackLease = (options: CreateStackLeaseOptions): StackLease => {
  const slug = createStackSlug(options.worktreePath);
  return {
    worktreePath: options.worktreePath,
    slug,
    slot: options.slot,
    projectName: `rei-${slug}`,
    e2eProjectName: `rei-${slug}-e2e`,
    ownerPid: options.ownerPid,
    source: options.source,
    createdAt: options.createdAt,
    ports: createStackPorts(options.slot),
    urls: createStackUrls(slug),
  };
};
