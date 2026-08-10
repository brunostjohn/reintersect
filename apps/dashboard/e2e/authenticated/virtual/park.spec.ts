import {
  AUSTIN_MEMBER_ID,
  expect,
  expectNoBoundary,
  FRENS_FEED_URL,
  LOADTEST_THREAD_URL,
  observeParkStability,
  settleSurface,
  test,
} from "$e2e/fixtures/virtualLists";

const SURFACES = [
  { name: "circle feed", url: FRENS_FEED_URL },
  { name: "post view", url: LOADTEST_THREAD_URL },
  { name: "dm thread", url: `/people/${AUSTIN_MEMBER_ID}` },
];

for (const surface of SURFACES) {
  test(`parking deep in the ${surface.name} holds visible content perfectly still`, async ({
    virtualPage,
  }) => {
    test.setTimeout(120_000);
    await virtualPage.goto(surface.url, { waitUntil: "load" });
    await settleSurface(virtualPage);
    await virtualPage.waitForTimeout(3000);

    const result = await observeParkStability(virtualPage, {
      fraction: 0.5,
      holdMs: 11_000,
      graceMs: 8_000,
    });

    expect(result.holdFrames).toBeGreaterThan(300);
    const rogueBursts = result.shiftBursts.filter((burst) => !burst.benign);
    expect(rogueBursts).toEqual([]);
    expect(result.shiftBursts.length).toBeLessThanOrEqual(1);
    expect(result.oscillatingFlaps).toBe(0);
    expect(result.minCoverageAfterGrace).toBeGreaterThanOrEqual(0.9);
    expect(result.shReversals).toBeLessThanOrEqual(2);
    expect(result.shDrawdown).toBeLessThan(5000);

    await expectNoBoundary(virtualPage);
  });
}
