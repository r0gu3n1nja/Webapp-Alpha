/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Unset or 'local' = this browser's localStorage; 'supabase' = the Supabase project. */
  readonly VITE_DATA_BACKEND?: string;
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
}
