import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { ActiveNavSection, User, UserRole } from '../types/models';
import { auth, db as firestoreDb, googleProvider, handleFirestoreError, OperationType } from '../firebase';
import { startCustomerSync, stopCustomerSync } from '../services/firestoreSyncService';
import { runSheetSync, startSheetSyncLoop, stopSheetSyncLoop, storeSheetAccessToken } from '../services/sheetSyncService';
import { translateAuthError } from '../hr/hrService';

const BOOTSTRAP_ADMIN_EMAILS = ['ahmedrashedalex2020@gmail.com', 'marassibrickegypt@gmail.com'];

/** Which permission unlocks which screen (employees & roles share one). */
const SECTION_PERMISSION: Partial<Record<ActiveNavSection, string>> = {
  leads_home: 'leads',
  tasks: 'tasks',
  followups: 'followups',
  quotes: 'quotes',
  performance: 'performance',
  employees: 'employees',
  roles_permissions: 'employees',
};

interface AuthContextValue {
  currentUser: User | null;
  authLoading: boolean;
  isGoogleAuthenticated: boolean;
  permissions: string[];
  loginWithGoogle: () => Promise<{ ok: boolean; error?: string }>;
  loginWithPassword: (email: string, password: string) => Promise<{ ok: boolean; error?: string }>;
  logout: () => void;
  canViewSection: (section: ActiveNavSection) => boolean;
  canAccessSection: (section: ActiveNavSection) => boolean;
  canManageUsers: boolean;
  canManageSystemSettings: boolean;
  canAssignCustomers: boolean;
  canRunGeminiFullReport: boolean;
  canViewAllData: boolean;
  refreshCurrentUser: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function mapFirebaseUserToCRMUser(
  fbUser: FirebaseUser,
  role: UserRole,
  permissions: string[] = []
): User {
  const email = fbUser.email || `${fbUser.uid}@google-user.local`;
  const username = email.split('@')[0] || fbUser.uid.slice(0, 12);
  const fullName = fbUser.displayName?.trim() || username;
  const allRegions = [
    'القاهرة',
    'الجيزة',
    'الشيخ زايد',
    '6 أكتوبر',
    'حدائق أكتوبر',
    'الحي الصناعي',
    'مدينة السادس من أكتوبر',
    'القليوبية',
  ];

  return {
    id: fbUser.uid,
    username,
    demoPasswordHash: '',
    fullName,
    role,
    permissions,
    teamId: role === 'SUPER_ADMIN' ? 'team-cairo' : 'team-west',
    phone: fbUser.phoneNumber || '01090000001',
    email,
    assignedRegions: role === 'SUPER_ADMIN' ? allRegions : ['الشيخ زايد', '6 أكتوبر', 'الجيزة'],
    isActive: true,
    maxCustomers: role === 'SUPER_ADMIN' ? 100 : role === 'SALES_MANAGER' ? 60 : 25,
    avatarUrl: fbUser.photoURL || undefined,
    isDemo: false,
  };
}

const inFlightProfileSync = new Map<string, Promise<User>>();

async function resolveOrCreateFirestoreUser(fbUser: FirebaseUser): Promise<User> {
  const existingPromise = inFlightProfileSync.get(fbUser.uid);
  if (existingPromise) {
    return existingPromise;
  }

  const syncPromise = (async () => {
    const profilePath = `users/${fbUser.uid}`;
    const userRef = doc(firestoreDb, 'users', fbUser.uid);

    let docExists = false;
    let existingRole: UserRole | null = null;
    let existingFullName: string | null = null;
    let existingPermissions: string[] = [];

    try {
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        docExists = true;
        const data = snap.data();
        if (
          data.role === 'SUPER_ADMIN' ||
          data.role === 'SALES_MANAGER' ||
          data.role === 'SALES_REPRESENTATIVE'
        ) {
          existingRole = data.role;
        }
        if (typeof data.fullName === 'string' && data.fullName.trim()) {
          existingFullName = data.fullName.trim();
        }
        if (Array.isArray(data.permissions)) {
          existingPermissions = data.permissions.filter((item: unknown) => typeof item === 'string');
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, profilePath);
    }

    const isBootstrapAdmin =
      fbUser.emailVerified && BOOTSTRAP_ADMIN_EMAILS.includes((fbUser.email || '').toLowerCase());

    const resolvedRole: UserRole =
      existingRole ?? (isBootstrapAdmin ? 'SUPER_ADMIN' : 'SALES_REPRESENTATIVE');

    const fullName =
      existingFullName || fbUser.displayName?.trim() || (fbUser.email?.split('@')[0] ?? 'مستخدم جوجل');

    if (!docExists && fbUser.email && fbUser.emailVerified) {
      try {
        const payload: Record<string, unknown> = {
          uid: fbUser.uid,
          email: fbUser.email,
          fullName: fullName.slice(0, 120),
          role: resolvedRole,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (fbUser.photoURL && fbUser.photoURL.length <= 1024) {
          payload.avatarUrl = fbUser.photoURL;
        }
        await setDoc(userRef, payload);
      } catch (error) {
        handleFirestoreError(error, OperationType.CREATE, profilePath);
      }
    }

    return mapFirebaseUserToCRMUser(
      {
        ...fbUser,
        displayName: fullName,
      } as FirebaseUser,
      resolvedRole,
      existingPermissions
    );
  })().finally(() => {
    inFlightProfileSync.delete(fbUser.uid);
  });

  inFlightProfileSync.set(fbUser.uid, syncPromise);
  return syncPromise;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [isGoogleAuthenticated, setIsGoogleAuthenticated] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setIsGoogleAuthenticated(false);
        setCurrentUser(null);
        stopCustomerSync();
        stopSheetSyncLoop();
        return;
      }
      try {
        const crmUser = await resolveOrCreateFirestoreUser(fbUser);
        setCurrentUser(crmUser);
        startCustomerSync();
        startSheetSyncLoop();
      } catch {
        // Fallback to local mapped role if Firestore rules are still propagating
        const isBootstrapAdmin =
          fbUser.emailVerified && BOOTSTRAP_ADMIN_EMAILS.includes((fbUser.email || '').toLowerCase());
        setCurrentUser(
          mapFirebaseUserToCRMUser(
            fbUser,
            isBootstrapAdmin ? 'SUPER_ADMIN' : 'SALES_REPRESENTATIVE'
          )
        );
      }
    });

    return () => unsubscribe();
  }, []);

  const loginWithGoogle = async (): Promise<{ ok: boolean; error?: string }> => {
    setAuthLoading(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      const googleCred = GoogleAuthProvider.credentialFromResult(result);
      if (googleCred?.accessToken) {
        storeSheetAccessToken(googleCred.accessToken);
        void runSheetSync(googleCred.accessToken);
      }
      let crmUser: User;
      try {
        crmUser = await resolveOrCreateFirestoreUser(result.user);
      } catch {
        const isBootstrapAdmin =
          result.user.emailVerified &&
          BOOTSTRAP_ADMIN_EMAILS.includes((result.user.email || '').toLowerCase());
        crmUser = mapFirebaseUserToCRMUser(
          result.user,
          isBootstrapAdmin ? 'SUPER_ADMIN' : 'SALES_REPRESENTATIVE'
        );
      }
      setCurrentUser(crmUser);
      setIsGoogleAuthenticated(true);
      return { ok: true };
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: string }).code)
          : '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return { ok: false, error: 'تم إلغاء نافذة تسجيل الدخول بحساب جوجل.' };
      }
      if (code === 'auth/popup-blocked') {
        return {
          ok: false,
          error: 'المتصفح منع النافذة المنبثقة. يرجى السماح بالنوافذ المنبثقة ثم المحاولة مرة أخرى.',
        };
      }
      if (code === 'auth/network-request-failed') {
        return { ok: false, error: 'تعذر الاتصال بالإنترنت. تحقق من الاتصال وحاول مرة أخرى.' };
      }
      return {
        ok: false,
        error: 'تعذر تسجيل الدخول بحساب جوجل حالياً. يرجى المحاولة مرة أخرى.',
      };
    } finally {
      setAuthLoading(false);
    }
  };

  const loginWithPassword = async (
    email: string,
    password: string
  ): Promise<{ ok: boolean; error?: string }> => {
    setAuthLoading(true);
    try {
      const result = await signInWithEmailAndPassword(auth, email.trim().toLowerCase(), password);
      let crmUser: User;
      try {
        crmUser = await resolveOrCreateFirestoreUser(result.user);
      } catch {
        crmUser = mapFirebaseUserToCRMUser(result.user, 'SALES_REPRESENTATIVE');
      }
      setCurrentUser(crmUser);
      return { ok: true };
    } catch (error: unknown) {
      const code =
        typeof error === 'object' && error !== null && 'code' in error
          ? String((error as { code?: string }).code)
          : String(error);
      return { ok: false, error: translateAuthError(code) };
    } finally {
      setAuthLoading(false);
    }
  };

  const logout = () => {
    setCurrentUser(null);
    setIsGoogleAuthenticated(false);
    void signOut(auth).catch(() => {});
  };

  const refreshCurrentUser = () => {
    // Google-auth profiles refresh automatically via onAuthStateChanged.
  };

  const role: UserRole | null = currentUser?.role ?? null;
  const permissions = currentUser?.permissions ?? [];

  const value = useMemo<AuthContextValue>(() => {
    const defaultForRole: string[] =
      role === 'SALES_MANAGER'
        ? ['leads', 'tasks', 'followups', 'quotes', 'performance']
        : ['leads', 'tasks', 'followups', 'quotes'];
    const effectivePermissions = permissions.length > 0 ? permissions : defaultForRole;

    const canViewSection = (section: ActiveNavSection): boolean => {
      if (!role) return false;
      if (role === 'SUPER_ADMIN') return true;
      const needed = SECTION_PERMISSION[section];
      if (!needed) return false;
      return effectivePermissions.includes(needed);
    };

    return {
      currentUser,
      authLoading,
      isGoogleAuthenticated,
      permissions: effectivePermissions,
      loginWithGoogle,
      loginWithPassword,
      logout,
      canViewSection,
      canAccessSection: canViewSection,
      canManageUsers: role === 'SUPER_ADMIN' || effectivePermissions.includes('employees'),
      canManageSystemSettings: role === 'SUPER_ADMIN',
      canAssignCustomers: role === 'SUPER_ADMIN' || role === 'SALES_MANAGER',
      canRunGeminiFullReport: role === 'SUPER_ADMIN' || role === 'SALES_MANAGER',
      canViewAllData: role === 'SUPER_ADMIN',
      refreshCurrentUser,
    };
  }, [currentUser, role, authLoading, isGoogleAuthenticated, permissions]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
