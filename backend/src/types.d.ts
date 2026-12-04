import type { Role } from '@matruraksha/shared';

export interface AuthContext {
  userId: string;
  sessionId: string;
  role: Role;
  name: string;
  patientId: string | null;
  ashaWorkerId: string | null;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

export {};
