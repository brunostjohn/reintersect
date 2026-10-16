const { by, element, waitFor } = require("detox");
const { openBlocksPlaygroundPost, revealInPost } = require("./flows");
const { tapNative } = require("./helpers");

const OUTCOME_TIMEOUT = 20_000;

const appears = async (matcher, timeout = OUTCOME_TIMEOUT) => {
  await waitFor(element(matcher).atIndex(0)).toExist().withTimeout(timeout);
};

describe("app blocks", () => {
  it("votes in the seeded poll, counts the vote, and clears it", async () => {
    await openBlocksPlaygroundPost("poll", "Where should the offsite be?");
    await revealInPost(by.text("2 people responded"));

    await tapNative(by.text("Lisbon"));
    await appears(by.text("3 people responded"));

    await revealInPost(by.text("Clear"));
    await tapNative(by.text("Clear"));
    await appears(by.text("2 people responded"));
  }, 300_000);

  it("says the app is unavailable when an action cannot reach it, and copies", async () => {
    await openBlocksPlaygroundPost("approval", "Deploy api v2.4.0 to production");
    await revealInPost(by.text("Approve"));

    await tapNative(by.text("Approve"));
    await appears(by.text("The app isn't responding. Try again in a moment."));

    await revealInPost(by.text("Copy version"));
    await tapNative(by.text("Copy version"));
    await appears(by.text("Copied"), 5000);
  }, 300_000);

  it("reopens a closed block", async () => {
    await openBlocksPlaygroundPost("closedVote", "Ship api v2.4.0?");
    await revealInPost(by.id("integrationBlockReopen"));

    await tapNative(by.id("integrationBlockReopen"));
    await waitFor(element(by.id("integrationBlockLock")))
      .not.toExist()
      .withTimeout(OUTCOME_TIMEOUT);
  }, 300_000);
});
