// eslint-disable-next-line turbo/no-undeclared-env-vars
export const dev = process.env.NODE_ENV !== "production";
export const appUrl = dev ? "http://localhost:5173" : "https://app.reintersect.com";
