/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** App version baked at Docker image build time (git tag), 'dev' locally. */
  readonly VITE_APP_VERSION?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
