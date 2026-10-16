if (!Array.prototype.toSorted) {
  Object.defineProperty(Array.prototype, "toSorted", {
    configurable: true,
    writable: true,
    value: function toSorted(compareFn) {
      return [...this].sort(compareFn);
    },
  });
}

require("@formatjs/intl-pluralrules/polyfill-force.js");
require("@formatjs/intl-pluralrules/locale-data/en.js");
require("@formatjs/intl-relativetimeformat/polyfill.js");
require("@formatjs/intl-relativetimeformat/locale-data/en.js");
require("@formatjs/intl-segmenter/polyfill.js");

require("./secureRandom").installSecureRandom();

if (require("react-native").NativeModules.WebRTCModule != null) {
  require("@livekit/react-native").registerGlobals();
}

require("expo-router/entry");
