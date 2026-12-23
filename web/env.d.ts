/// <reference types="vite/client" />

type ImportMetaEnv = Readonly<{ VITE_ENTRY_POINT_URL?: string }>;

type ImportMeta = Readonly<{ env: ImportMetaEnv }>;
