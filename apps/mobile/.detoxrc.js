/** @type {Detox.DetoxConfig} */
module.exports = {
  testRunner: {
    args: { $0: "jest", config: "e2e/jest.config.js" },
    jest: { setupTimeout: 300_000 },
  },
  apps: {
    "ios.release": {
      type: "ios.app",
      binaryPath: "ios/build/Build/Products/Release-iphonesimulator/Reintersect.app",
      build:
        "/usr/libexec/PlistBuddy -c 'Set :EXUpdatesEnabled false' ios/Reintersect/Supporting/Expo.plist; " +
        "export EXPO_PUBLIC_APP_STAGE=development " +
        "EXPO_PUBLIC_API_URL=http://127.0.0.1:${STACK_BACKEND_PORT:?} " +
        "EXPO_PUBLIC_ZERO_URL=http://127.0.0.1:${STACK_ZERO_PORT:?} " +
        "EXPO_PUBLIC_MEILISEARCH_URL=http://127.0.0.1:${STACK_MEILISEARCH_PORT:?} " +
        "EXPO_PUBLIC_DASHBOARD_URL=${STACK_DASHBOARD_URL:?} " +
        "SENTRY_DISABLE_AUTO_UPLOAD=true RCT_NO_LAUNCH_PACKAGER=true && " +
        "xcodebuild -workspace ios/Reintersect.xcworkspace -scheme Reintersect " +
        "-configuration Release -sdk iphonesimulator -destination 'platform=iOS Simulator,name=Detox-iPhone' " +
        "-derivedDataPath ios/build -quiet",
    },
  },
  devices: {
    simulator: {
      type: "ios.simulator",
      device: { name: "Detox-iPhone" },
    },
  },
  configurations: {
    "ios.sim.release": { device: "simulator", app: "ios.release" },
  },
};
