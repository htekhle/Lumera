import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, setToken, setUnauthorizedHandler, getToken } from './api';

export interface SessionUser {
  id: number;
  email: string;
  displayName: string;
  role: string;
  roleLabel: string;
  employeeId: number | null;
  mustChangePassword: boolean;
}

export interface SessionEmployee {
  id: number;
  employee_no: string;
  first_name: string;
  last_name: string;
  job_title: string;
  credentials_suffix: string | null;
  location_id: number | null;
  location_name: string | null;
}

/** module → the actions this user may take on it. */
export type PermissionMatrix = Record<string, string[]>;

interface Session {
  user: SessionUser;
  employee: SessionEmployee | null;
  permissions: PermissionMatrix;
}

interface AuthValue {
  session: Session | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  /** `can('ib_reports', 'approve')` */
  can: (module: string, action?: string) => boolean;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [loading, setLoading] = useState(true);

  // Restore an existing session on first paint if a token survived the reload.
  useEffect(() => {
    setUnauthorizedHandler(() => setSession(null));

    if (!getToken()) {
      setLoading(false);
      return;
    }
    api
      .get<Session>('/auth/session')
      .then(setSession)
      .catch(() => setSession(null))
      .finally(() => setLoading(false));
  }, []);

  const signIn = useCallback(async (email: string, password: string) => {
    const response = await api.post<Session & { token: string }>('/auth/login', {
      email,
      password,
    });
    setToken(response.token);
    setSession({
      user: response.user,
      employee: response.employee,
      permissions: response.permissions,
    });
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      /* signing out locally matters more than the server acknowledging it */
    }
    setToken(null);
    setSession(null);
  }, []);

  const can = useCallback(
    (module: string, action = 'read') => session?.permissions[module]?.includes(action) ?? false,
    [session],
  );

  const value = useMemo(
    () => ({ session, loading, signIn, signOut, can }),
    [session, loading, signIn, signOut, can],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside an AuthProvider');
  return context;
}
