/** Stable integration contracts. Enterprise providers replace local implementations behind these boundaries. */
export type AuthenticationProvider = "microsoft_entra" | "saml" | "development";

export interface AuthenticationAdapter {
  beginLogin(provider: AuthenticationProvider, returnTo: string): Promise<{ redirectUrl: string }>;
  resolveIdentity(request: Request): Promise<{ provider: string; subject: string; email: string } | null>;
  endSession(request: Request): Promise<void>;
}

export interface DirectoryAdapter {
  findByEmail(email: string): Promise<{ id: string; email: string; name: string; departmentId: string | null } | null>;
  search(query: string, limit: number): Promise<Array<{ id: string; email: string; name: string; departmentId: string | null }>>;
  synchronise(): Promise<{ created: number; updated: number; archived: number }>;
}

export interface NotificationAdapter {
  send(message: { recipientUserId: string; type: string; title: string; body: string; idempotencyKey: string }): Promise<void>;
}

export interface AnalyticsAdapter<TFilter, TResult> {
  calculate(filter: TFilter): Promise<TResult>;
  exportCsv(filter: TFilter): Promise<ReadableStream<Uint8Array>>;
}

export interface SessionStore {
  create(userId: string, expiresAt: Date): Promise<string>;
  resolve(sessionId: string): Promise<{ userId: string; expiresAt: Date } | null>;
  revoke(sessionId: string): Promise<void>;
}
