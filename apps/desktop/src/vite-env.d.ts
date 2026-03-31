type ViteTypeOptions = {};

interface ImportMetaEnv {
  readonly VITE_APP_TITLE: string;
  readonly APP_RELEASE_TYPE: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
