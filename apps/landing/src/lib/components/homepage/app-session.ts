interface AppSession {
  app: boolean;
}

export const APP_SESSION_ATTRIBUTE = "data-app-session";

const APP_SESSION_KEY = "reintersect::app-session";

export const APP_SESSION_PROBE = `<script>(()=>{try{if(localStorage.getItem("${APP_SESSION_KEY}"))document.documentElement.setAttribute("${APP_SESSION_ATTRIBUTE}","")}catch{}})()</script>`;

const check: { pending?: Promise<void> } = {};

const remember = ({ app }: AppSession) => {
  document.documentElement.toggleAttribute(APP_SESSION_ATTRIBUTE, app);
  try {
    if (app) localStorage.setItem(APP_SESSION_KEY, "1");
    else localStorage.removeItem(APP_SESSION_KEY);
  } catch {
    return;
  }
};

export const syncAppSession = () => {
  check.pending ??= fetch("/session", { cache: "no-store" })
    .then((response) => (response.ok ? response.json() : undefined))
    .then((session?: AppSession) => {
      if (session) remember(session);
    })
    .catch(() => undefined);
};
