import { expect, expectNoBoundary, settleSurface, test } from "$e2e/fixtures/virtualLists";

interface WindowTransition {
  triggerRatio: number;
  rowsBelowAtTrigger: number;
}

interface StarvationResult {
  transitions: WindowTransition[];
  starvedFrames: number;
}

test("notification feed pages ahead of the viewport during a steady scroll", async ({
  virtualPage,
}) => {
  test.setTimeout(120_000);
  await settleSurface(virtualPage);

  const result: StarvationResult = await virtualPage.evaluate(
    () =>
      new Promise<{
        transitions: { triggerRatio: number; rowsBelowAtTrigger: number }[];
        starvedFrames: number;
      }>((resolve) => {
        const main = document.getElementById("main-content");
        if (!main) throw new Error("main-content missing");
        const transitions: { triggerRatio: number; rowsBelowAtTrigger: number }[] = [];
        let previous: {
          windowStart: number;
          windowEnd: number;
          lastVisible: number;
          key: string;
        } | null = null;
        let starvedFrames = 0;
        const start = performance.now();

        const sample = () => {
          const rows = [...document.querySelectorAll("[data-vrow-index]")];
          if (rows.length === 0) return null;
          const indexes = rows.map((row) => Number(row.getAttribute("data-vrow-index")));
          const windowStart = Math.min(...indexes);
          const windowEnd = Math.max(...indexes);
          let lastVisible = -1;
          for (const row of rows) {
            const rect = row.getBoundingClientRect();
            if (rect.top < innerHeight && rect.bottom > 0) {
              lastVisible = Math.max(lastVisible, Number(row.getAttribute("data-vrow-index")));
            }
          }
          return {
            windowStart,
            windowEnd,
            lastVisible,
            starved: lastVisible >= 0 && windowEnd - lastVisible <= 0,
          };
        };

        const recordTransition = (key: string) => {
          if (!previous || key === previous.key) return;
          const spans = previous.lastVisible >= 0 && previous.windowEnd > previous.windowStart;
          const ratio = spans
            ? (previous.lastVisible - previous.windowStart) /
              (previous.windowEnd - previous.windowStart)
            : -1;
          transitions.push({
            triggerRatio: Number(ratio.toFixed(3)),
            rowsBelowAtTrigger: previous.windowEnd - previous.lastVisible,
          });
        };

        const absorb = (state: NonNullable<ReturnType<typeof sample>>) => {
          if (state.lastVisible < 0) return;
          recordTransition(`${state.windowStart}-${state.windowEnd}`);
          previous = { ...state, key: `${state.windowStart}-${state.windowEnd}` };
        };

        const tick = () => {
          const state = sample();
          if (state) {
            if (state.starved) starvedFrames++;
            absorb(state);
          }
          main.scrollTop += 14;
          const running =
            performance.now() - start < 30_000 &&
            main.scrollTop < main.scrollHeight - innerHeight - 10;
          if (running) requestAnimationFrame(tick);
          else resolve({ transitions, starvedFrames });
        };
        requestAnimationFrame(tick);
      }),
  );

  expect(result.transitions.length).toBeGreaterThan(0);
  expect(result.starvedFrames).toBeLessThanOrEqual(3);
  for (const transition of result.transitions) {
    expect(transition.triggerRatio).toBeLessThanOrEqual(0.92);
    expect(transition.rowsBelowAtTrigger).toBeGreaterThanOrEqual(5);
  }

  await expectNoBoundary(virtualPage);
});
