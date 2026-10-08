const TestSequencer = require("@jest/test-sequencer").default;

const ORDER = [
  "auth.test.js",
  "circles.test.js",
  "dms.test.js",
  "composer.test.js",
  "persistence.test.js",
  "notifications.test.js",
  "search.test.js",
  "settings.test.js",
  "isolation.test.js",
];

const rank = (testPath) => {
  const index = ORDER.findIndex((name) => testPath.endsWith(`/${name}`));
  return index === -1 ? ORDER.length : index;
};

class E2eSequencer extends TestSequencer {
  sort(tests) {
    return [...tests].sort((a, b) => rank(a.path) - rank(b.path));
  }
}

module.exports = E2eSequencer;
