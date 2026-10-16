import type { Equal, Expect } from "./expect";
import {
  type DeliveryActor,
  defineReference,
  type ParamsOf,
  type PatternError,
} from "@reintersect/sdk/app";
import { DeploymentCard } from "./fixtures";

defineReference("deployment", {
  patterns: { deployment: "https://vercel.com/:team/:project/:deploymentId" },
  resolve: ({ params }) => {
    const _check: Expect<
      Equal<typeof params, { team: string; project: string; deploymentId: string }>
    > = true;
    return { externalId: params.deploymentId, title: params.deploymentId };
  },
});

defineReference("restricted", {
  patterns: { doc: "https://docs.example.com/:id" },
  resolve: ({ actor, params }) => {
    const _actor: Expect<Equal<typeof actor, DeliveryActor | undefined>> = true;
    return actor === undefined
      ? { access: "unauthorized" }
      : { externalId: params.id, title: `${params.id} for ${actor.name}` };
  },
  search: ({ actor }) => {
    const _actor: Expect<Equal<typeof actor, DeliveryActor | undefined>> = true;
    return [];
  },
});

defineReference("issue", {
  patterns: { issue: "https://linear.app/:workspace/issue/:id/:slug?" },
  resolve: ({ params }) => {
    const _check: Expect<Equal<typeof params, { workspace: string; id: string; slug?: string }>> =
      true;
    return { externalId: params.id, title: params.id, subtitle: params.slug ?? "" };
  },
});

defineReference("github", {
  patterns: {
    pull: "https://github.com/:owner/:repo/pull/:number",
    issue: "https://github.com/:owner/:repo/issues/:number",
  },
  resolve: (match) => {
    const _ids: Expect<Equal<typeof match.patternId, "pull" | "issue">> = true;
    return match.patternId === "pull"
      ? { externalId: `pr:${match.params.number}`, title: match.params.repo }
      : { access: "notFound" };
  },
});

defineReference("preview", {
  patterns: { docs: "https://*.example.com/docs/*" },
  resolve: ({ params }) => {
    const _check: Expect<Equal<typeof params, { rest: string }>> = true;
    return { externalId: params.rest, title: params.rest, icon: "file-text" };
  },
});

defineReference("tenant", {
  patterns: { tenant: "https://*.acme.vercel.app/:id" },
  resolve: async ({ params }) => ({ externalId: params.id, title: params.id }),
});

defineReference("optional-subdomains", {
  patterns: { page: "https://{*.}?example.com/:id{/}?" },
  resolve: ({ params }) => {
    const _check: Expect<Equal<typeof params, { id: string }>> = true;
    return { externalId: params.id, title: params.id };
  },
});

defineReference("wildcard-suffix", {
  // @ts-expect-error *.com spans a public suffix
  patterns: { x: "https://*.com/:id" },
  resolve: async () => ({ externalId: "x", title: "x" }),
});

defineReference("wildcard-private-suffix", {
  // @ts-expect-error *.vercel.app spans a (private-section) public suffix
  patterns: { x: "https://*.vercel.app/:id" },
  resolve: async () => ({ externalId: "x", title: "x" }),
});

defineReference("regex", {
  // @ts-expect-error custom regex groups
  patterns: { x: "https://github.com/:owner/:repo/pull/:number(\\d+)" },
  resolve: async () => ({ externalId: "x", title: "x" }),
});

defineReference("mid-wildcard", {
  // @ts-expect-error mid-path wildcard
  patterns: { x: "https://example.com/*/edit" },
  resolve: async () => ({ externalId: "x", title: "x" }),
});

defineReference("search", {
  // @ts-expect-error search patterns
  patterns: { x: "https://example.com/search?q=:query" },
  resolve: async () => ({ externalId: "x", title: "x" }),
});

defineReference("hash", {
  // @ts-expect-error hash patterns
  patterns: { x: "https://example.com/docs#:anchor" },
  resolve: async () => ({ externalId: "x", title: "x" }),
});

defineReference("two-groups", {
  // @ts-expect-error two groups in one segment
  patterns: { x: "https://example.com/:a-:b" },
  resolve: async () => ({ externalId: "x", title: "x" }),
});

defineReference("http", {
  // @ts-expect-error non-https protocol
  patterns: { x: "http://example.com/:id" },
  resolve: async () => ({ externalId: "x", title: "x" }),
});

defineReference("mid-optional", {
  // @ts-expect-error only the last segment may be optional
  patterns: { x: "https://example.com/:org?/settings" },
  resolve: async () => ({ externalId: "x", title: "x" }),
});

const dynamicPattern: string = "https://example.com/:id";

defineReference("dynamic", {
  // @ts-expect-error patterns must be literals
  patterns: { x: dynamicPattern },
  resolve: async () => ({ externalId: "x", title: "x" }),
});

defineReference("valid-pattern-bad-resolve", {
  patterns: { item: "https://example.com/:id" },
  resolve: async ({ params }) => ({
    externalId: params.id,
    // @ts-expect-error a valid pattern keeps resolve errors precise
    title: params.idd,
  }),
});

defineReference("block-preview", {
  patterns: { deployment: "https://vercel.com/:team/:project/:deploymentId" },
  block: DeploymentCard,
  // @ts-expect-error block props are checked against the block's props schema (reported on the arrow)
  resolve: async ({ params }) => ({
    externalId: params.deploymentId,
    title: params.project,
    block: { props: { url: "https://vercel.com", state: "queued" } },
  }),
});

defineReference("missing-external-id", {
  patterns: { item: "https://example.com/:id" },
  // @ts-expect-error resolutions need a stable externalId
  resolve: async ({ params }) => ({ title: params.id }),
});

export type LongPattern = Expect<
  Equal<
    PatternError<"https://example.com/a/b/c/d/e/f/g/h/i/j/k/l/m/n/o/p/q/r/s/t/u/v/w/x/y/z/:id">,
    never
  >
>;

export type LongParams = Expect<
  Equal<ParamsOf<"https://example.com/:a/:b/:c/:d/:e/:f/:g/:h">["h"], string>
>;
