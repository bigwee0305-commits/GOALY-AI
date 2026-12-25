/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_GOALY_API_URL?: string;
  readonly VITE_GOALY_API_MODE?: 'mock' | 'demo' | 'telegram' | 'http';
  readonly DEV: boolean;
  readonly PROD: boolean;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
