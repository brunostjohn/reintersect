const stage = process.env.EXPO_PUBLIC_APP_STAGE ?? process.env.EXPO_APP_STAGE;

export const dev =
  stage === "development" ||
  process.env.EXPO_PUBLIC_IN_E2E === "1" ||
  process.env.NODE_ENV === "development";
