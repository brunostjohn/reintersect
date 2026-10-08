const { getRandomValues } = require("expo-crypto");

const installSecureRandom = () => {
  if (typeof globalThis.crypto?.getRandomValues === "function") return;
  if (globalThis.crypto == null) {
    globalThis.crypto = { getRandomValues };
    return;
  }
  globalThis.crypto.getRandomValues = getRandomValues;
};

module.exports = { installSecureRandom };
