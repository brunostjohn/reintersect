const { by, element, waitFor } = require("detox");
const { ensureLoggedIn, openTab, tapNative, uniqueSuffix } = require("./helpers");

const SEARCH_FIELD = by.type("UISearchTextField");

describe("search", () => {
  beforeAll(async () => {
    await ensureLoggedIn();
    await openTab("Search");
    await waitFor(element(by.id("searchScreen")))
      .toExist()
      .withTimeout(15_000);
  });

  it("round-trips a query and settles on the no-results state", async () => {
    const query = `detoxnohit${uniqueSuffix()}`;

    await tapNative(SEARCH_FIELD);
    await element(SEARCH_FIELD).atIndex(0).typeText(query);

    await waitFor(element(by.id("searchNoResults")))
      .toBeVisible()
      .withTimeout(20_000);
  });

  it("narrows the federated search with the scope chips", async () => {
    await waitFor(element(by.id("searchScope-everything")))
      .toExist()
      .withTimeout(10_000);
    await waitFor(element(by.id("searchScope-conversations")))
      .toExist()
      .withTimeout(10_000);

    await tapNative(by.id("searchScope-conversations"));
    await tapNative(by.id("searchScope-people"));
    await tapNative(by.id("searchScope-everything"));
  });
});
