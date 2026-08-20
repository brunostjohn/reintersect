import { Duration } from "effect";

export const LINEAR_AUTHORIZE_URL = "https://linear.app/oauth/authorize";
export const LINEAR_TOKEN_URL = "https://api.linear.app/oauth/token";
export const LINEAR_GRAPHQL_URL = "https://api.linear.app/graphql";
export const LINEAR_COMPOSIO_TOOLKIT_SLUG = "linear";

export const LINEAR_CLIENT_ID_KEY = "LINEAR_CLIENT_ID";
export const LINEAR_CLIENT_SECRET_KEY = "LINEAR_CLIENT_SECRET";

export const LINEAR_SCOPES = "read,write,issues:create,comments:create";
export const LINEAR_REFRESH_MARGIN = Duration.minutes(30);

export const LINEAR_VIEWER_QUERY = "query { viewer { id name email } }";
