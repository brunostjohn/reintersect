interface AuthCookieEnvironment {
  readonly development: boolean;
  readonly stage: string;
}

export const resolveAuthCookiePrefix = ({ development, stage }: AuthCookieEnvironment) => {
  if (development) return "reintersect-localdev";
  return stage === "production" ? "reintersect" : "reintersect-staging";
};
