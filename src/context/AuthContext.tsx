import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User as FirebaseUser } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { ActiveNavSection, User, UserRole } from '../types/models';
import { storageService } from '../services/storageService';
import { demoHashPassword } from '../data/seedData';
import { auth, db as firestoreDb, googleProvider, handleFirestoreError, OperationType } from '../firebase';

const BOOTSTRAP_ADMIN_EMAIL = 'ahmedrashedalex2020@gmail.com';

interface AuthContextValue {
  currentUser: User | null;
  authLoading: boolean;
  isGoogleAuthenticated: boolean;
  loginDemo: (username: string, password: string) => { ok: boolean; success: boolean; error?: string };
  loginWithGoogle: () => Promise<{ ok: boolean; error?: string }>;
  switchDemoUser: (userId: string) => void;
  logout: () => void;
  logoutDemo: () => void;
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

function mapFirebaseUserToCRMUser(fbUser: FirebaseUser, role: UserRole): User {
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
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, profilePath);
    }

    const isBootstrapAdmin =
      fbUser.emailVerified &&
      (fbUser.email || '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();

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
      resolvedRole
    );
  })().finally(() => {
    inFlightProfileSync.delete(fbUser.uid);
  });

  inFlightProfileSync.set(fbUser.uid, syncPromise);
  return syncPromise;
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [currentUser, setCurrentUser] = useState<User | null>(() => {
    const savedId = storageService.loadSessionUserId();
    if (!savedId) return null;
    const db = storageService.loadDatabase();
    return db.users.find((u) => u.id === savedId && u.isActive) ?? null;
  });
  const [authLoading, setAuthLoading] = useState(false);
  const [isGoogleAuthenticated, setIsGoogleAuthenticated] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setIsGoogleAuthenticated(false);
        return;
      }
      setIsGoogleAuthenticated(true);
      // If user explicitly switched to a demo profile while signed in, keep that local demo selection
      const savedDemoId = storageService.loadSessionUserId();
      if (savedDemoId) {
        const localDb = storageService.loadDatabase();
        const demoMatch = localDb.users.find((u) => u.id === savedDemoId && u.isActive);
        if (demoMatch) return;
      }
      try {
        const crmUser = await resolveOrCreateFirestoreUser(fbUser);
        setCurrentUser(crmUser);
      } catch {
        // Fallback to local mapped role if Firestore rules are still propagating
        const isBootstrapAdmin =
          fbUser.emailVerified &&
          (fbUser.email || '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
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

  const loginDemo = (username: string, password: string) => {
    const db = storageService.loadDatabase();
    const cleaned = username.trim().toLowerCase();
    const found = db.users.find((u) => u.username.toLowerCase() === cleaned);
    if (!found) {
      return { ok: false, success: false, error: 'اسم المستخدم التجريبي غير موجود.' };
    }
    if (!found.isActive) {
      return { ok: false, success: false, error: 'هذا الحساب معطّل حالياً من قبل السوبر أدمن.' };
    }
    const cleanedPassword = password.trim();
    const hashedInput = demoHashPassword(cleanedPassword);
    const passwordMatches =
      found.demoPasswordHash === hashedInput || found.demoPasswordHash === cleanedPassword;
    if (!passwordMatches) {
      return {
        ok: false,
        success: false,
        error: 'كلمة المرور التجريبية غير صحيحة (كلمة المرور الافتراضية: demo123).',
      };
    }
    setCurrentUser(found);
    storageService.saveSessionUserId(found.id);
    return { ok: true, success: true };
  };

  const loginWithGoogle = async (): Promise<{ ok: boolean; error?: string }> => {
    setAuthLoading(true);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      storageService.saveSessionUserId(null);
      let crmUser: User;
      try {
        crmUser = await resolveOrCreateFirestoreUser(result.user);
      } catch {
        const isBootstrapAdmin =
          result.user.emailVerified &&
          (result.user.email || '').toLowerCase() === BOOTSTRAP_ADMIN_EMAIL.toLowerCase();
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
        error: 'تعذر تسجيل الدخول بحساب جوجل حالياً. يمكنك المحاولة مرة أخرى أو استخدام الحسابات التجريبية.',
      };
    } finally {
      setAuthLoading(false);
    }
  };

  const switchDemoUser = (userId: string) => {
    const db = storageService.loadDatabase();
    const found = db.users.find((u) => u.id === userId && u.isActive);
    if (found) {
      setCurrentUser(found);
      storageService.saveSessionUserId(found.id);
    }
  };

  const logout = () => {
    setCurrentUser(null);
    setIsGoogleAuthenticated(false);
    storageService.saveSessionUserId(null);
    void signOut(auth).catch(() => {});
  };

  const refreshCurrentUser = () => {
    if (!currentUser) return;
    if (!currentUser.isDemo) return;
    const db = storageService.loadDatabase();
    const fresh = db.users.find((u) => u.id === currentUser.id);
    if (fresh && fresh.isActive) {
      setCurrentUser(fresh);
    } else {
      logout();
    }
  };

  const role: UserRole | null = currentUser?.role ?? null;

  const value = useMemo<AuthContextValue>(() => {
    const canViewSection = (section: ActiveNavSection): boolean => {
      if (!role) return false;
      if (section === 'leads_home' || section === 'roles_permissions') return true;
      if (role === 'SUPER_ADMIN') return true;
      if (role === 'SALES_MANAGER') {
        return section !== 'users' && section !== 'settings';
      }
      const repHidden: ActiveNavSection[] = [
        'command_center',
        'executive_dashboard',
        'performance_center',
        'sales_forecast',
        'manager_coaching',
        'data_quality',
        'users',
        'settings',
        'gemini',
      ];
      return !repHidden.includes(section);
    };

    return {
      currentUser,
      authLoading,
      isGoogleAuthenticated,
      loginDemo,
      loginWithGoogle,
      switchDemoUser,
      logout,
      logoutDemo: logout,
      canViewSection,
      canAccessSection: canViewSection,
      canManageUsers: role === 'SUPER_ADMIN',
      canManageSystemSettings: role === 'SUPER_ADMIN',
      canAssignCustomers: role === 'SUPER_ADMIN' || role === 'SALES_MANAGER',
      canRunGeminiFullReport: role === 'SUPER_ADMIN' || role === 'SALES_MANAGER',
      canViewAllData: role === 'SUPER_ADMIN',
      refreshCurrentUser,
    };
  }, [currentUser, role, authLoading, isGoogleAuthenticated]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
