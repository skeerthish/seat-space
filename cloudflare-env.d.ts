interface D1Result<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta: Record<string, unknown>;
  error?: string;
}

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(columnName?: string): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  run<T = Record<string, unknown>>(): Promise<D1Result<T>>;
  raw<T = unknown[]>(): Promise<T[]>;
}

interface D1Database {
  prepare(query: string): D1PreparedStatement;
  batch<T = Record<string, unknown>>(statements: D1PreparedStatement[]): Promise<D1Result<T>[]>;
}

interface Fetcher {
  fetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response>;
}

declare module "cloudflare:workers" {
  export const env: {
    DB: D1Database;
    ASSETS?: Fetcher;
    ENABLE_DEV_AUTH?: string;
    RUNTIME_SCHEMA_BOOTSTRAP?: string;
    MICROSOFT_TENANT_ID?: string;
    MICROSOFT_CLIENT_ID?: string;
    MICROSOFT_CLIENT_SECRET?: string;
    SAML_ENTITY_ID?: string;
    SAML_METADATA_URL?: string;
    SAML_PRIVATE_KEY?: string;
    UWA_ALLOWED_EMAIL_DOMAINS?: string;
    SEATSPACE_ADMIN_EMAILS?: string;
    PUBLIC_APP_URL?: string;
  };
}
