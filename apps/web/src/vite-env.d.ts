/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />
interface ImportMetaEnv {
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_PUSH_ENABLED?: string;
}
declare module 'sql.js/dist/sql-wasm.wasm?url' {
  const url: string;
  export default url;
}
