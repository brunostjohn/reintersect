type ViteTypeOptions = {};

interface ImportMetaEnv {
  readonly VITE_APP_TITLE: string;
  readonly APP_RELEASE_TYPE: string;
  readonly GIT_HASH: string;
  readonly APP_ENV: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
