export const parsePlaywrightTestList = (testList) =>
  testList
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter((line) => /^\[[^\]]+\]\s+›\s+\S/u.test(line));

export const combinePlaywrightTestLists = (testLists) => {
  const cohortTests = testLists.map(parsePlaywrightTestList);

  if (cohortTests.length !== 2 || cohortTests.some((tests) => tests.length === 0)) {
    throw new Error("Expected non-empty standard and virtual Playwright test lists.");
  }

  return `${[...new Set(cohortTests.flat())].toSorted().join("\n")}\n`;
};
