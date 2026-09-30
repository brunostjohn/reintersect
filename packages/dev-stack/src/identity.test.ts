import { describe, expect, it } from "vitest";
import {
  createStackLease,
  createStackPorts,
  createStackSlug,
  previewRoot,
  sharedOrigin,
  sharedPort,
} from "#identity";

describe("stack identity", () => {
  it("creates readable stable slugs with path collision resistance", () => {
    const first = createStackSlug("/tmp/one/rei-feature-work");
    const second = createStackSlug("/tmp/two/rei-feature-work");

    expect(first).toMatch(/^feature-work-[a-f0-9]{6}$/u);
    expect(createStackSlug("/tmp/one/rei-feature-work")).toBe(first);
    expect(second).not.toBe(first);
  });

  it("allocates separate dev and e2e port blocks", () => {
    const ports = createStackPorts(3);

    expect(ports.dev.backend).toBe(20_300);
    expect(ports.dev.postgres).toBe(20_310);
    expect(ports.e2e.backend).toBe(20_350);
    expect(ports.e2e.zero).toBe(20_363);
  });

  it("uses stack-scoped service-first HTTPS origins", () => {
    const lease = createStackLease({
      createdAt: 1,
      ownerPid: 100,
      slot: 0,
      worktreePath: "/tmp/rei-auth-work",
    });

    expect(lease.urls.dashboard).toBe(`https://dashboard.${lease.slug}.reintersect.local:1355`);
    expect(lease.urls.api).toBe(`https://api.${lease.slug}.reintersect.local:1355`);
    expect(lease.projectName).toBe(`rei-${lease.slug}`);
    expect(lease.e2eProjectName).toBe(`rei-${lease.slug}-e2e`);
  });

  it("roots previews beneath a previews label on the dashboard host", () => {
    const lease = createStackLease({
      createdAt: 1,
      ownerPid: 100,
      slot: 0,
      worktreePath: "/tmp/rei-auth-work",
    });

    expect(previewRoot(lease)).toBe(`previews.${lease.slug}.reintersect.local`);
  });

  it("places the share app after the preview proxy and beside the dashboard host", () => {
    const lease = createStackLease({
      createdAt: 1,
      ownerPid: 100,
      slot: 3,
      worktreePath: "/tmp/rei-share-work",
    });

    expect(sharedPort(lease.ports.dev)).toBe(20_309);
    expect(sharedPort(lease.ports.e2e)).toBe(20_359);
    expect(sharedOrigin(lease)).toBe(`https://shared.${lease.slug}.reintersect.local:1355`);
  });
});
