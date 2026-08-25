import { Duration } from "effect";

export const GITHUB_AUTHORIZE_URL = "https://github.com/login/oauth/authorize";
export const GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token";
export const GITHUB_API_BASE = "https://api.github.com";
export const GITHUB_APPS_BASE = "https://github.com/apps";
export const GITHUB_COMPOSIO_TOOLKIT_SLUG = "github";

export const GITHUB_CLIENT_ID_KEY = "GITHUB_OAUTH_APP_CLIENT_ID";
export const GITHUB_CLIENT_SECRET_KEY = "GITHUB_OAUTH_APP_CLIENT_SECRET";
export const GITHUB_LEGACY_CLIENT_ID_KEY = "GITHUB_APP_CLIENT_ID";
export const GITHUB_LEGACY_CLIENT_SECRET_KEY = "GITHUB_APP_CLIENT_SECRET";
export const GITHUB_APP_SLUG_KEY = "GITHUB_APP_SLUG";

export const GITHUB_OAUTH_SCOPES = "repo,read:org,read:user";

export const GITHUB_REFRESH_MARGIN = Duration.minutes(10);
