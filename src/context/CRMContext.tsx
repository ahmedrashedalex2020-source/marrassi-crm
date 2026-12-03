import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { ActiveNavSection, CRMDatabase, PipelineStage } from '../types/models';
import { storageService } from '../services/storageService';
import { taskService } from '../services/taskService';

export interface ToastNotice {
  id: string;
  type: 'success' | 'error' | 'info';
  message: string;
}

export interface NavigationPreset {
  customerStage?: PipelineStage | 'all';
  customerFollowUp?: 'all' | 'overdue_14d' | 'unassigned' | 'new_this_week' | 'never_contacted';
  quoteFilter?: 'all' | 'issued' | 'no_reply_48h' | 'expiring_soon' | 'accepted' | 'expired';
  taskFilter?: 'today' | 'overdue' | 'upcoming' | 'completed' | 'all';
  preselectedQuoteCustomerId?: string | null;
}

interface CRMContextValue {
  db: CRMDatabase;
  refreshDB: () => void;
  setDatabase: (next: CRMDatabase) => void;
  setDb: (next: CRMDatabase) => void;
  resetDemoData: () => void;
  runAutomationCheck: (silent?: boolean) => number;
  notify: (message: string, type?: ToastNotice['type']) => void;
  toast: ToastNotice | null;
  dismissToast: () => void;
  activeSection: ActiveNavSection;
  selectedCustomerId: string | null;
  navPreset: NavigationPreset;
  globalSearch: string;
  setGlobalSearch: (q: string) => void;
  navigateTo: (section: ActiveNavSection, preset?: NavigationPreset) => void;
  openCustomerProfile: (customerId: string) => void;
  closeCustomerProfile: () => void;
  clearPreselectedQuoteCustomer: () => void;
}

const CRMContext = createContext<CRMContextValue | null>(null);

export function CRMProvider({ children }: { children: React.ReactNode }) {
  const [db, setDbState] = useState<CRMDatabase>(() => storageService.loadDatabase());
  const [toast, setToast] = useState<ToastNotice | null>(null);
  const [activeSection, setActiveSection] = useState<ActiveNavSection>('leads_home');
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [navPreset, setNavPreset] = useState<NavigationPreset>({});
  const [globalSearch, setGlobalSearch] = useState('');

  const notify = useCallback((message: string, type: ToastNotice['type'] = 'success') => {
    setToast({ id: String(Date.now()), type, message });
  }, []);

  const dismissToast = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const refreshDB = useCallback(() => {
    setDbState(storageService.loadDatabase());
  }, []);

  const setDatabase = useCallback((next: CRMDatabase) => {
    setDbState(next);
  }, []);

  const runAutomationCheck = useCallback(
    (silent = false) => {
      const res = taskService.runAutomationRules();
      setDbState(res.db);
      if (!silent) {
        notify(
          res.createdCount > 0
            ? `تم فحص قواعد المتابعة وإنشاء ${res.createdCount} مهمة تلقائية جديدة.`
            : 'تم فحص جميع قواعد الأتمتة — لا توجد مهام جديدة غير مسجلة.',
          'info'
        );
      }
      return res.createdCount;
    },
    [notify]
  );

  useEffect(() => {
    runAutomationCheck(true);
  }, [runAutomationCheck]);

  // Re-render when the Firestore central sync merges remote customers
  useEffect(() => {
    const onRemoteSync = () => setDbState(storageService.loadDatabase());
    window.addEventListener('crm-remote-sync', onRemoteSync);
    return () => window.removeEventListener('crm-remote-sync', onRemoteSync);
  }, []);

  const resetDemoData = useCallback(() => {
    const fresh = storageService.resetToSeedData();
    setDbState(fresh);
    setSelectedCustomerId(null);
    notify('تمت إعادة جميع بيانات النظام إلى الوضع التجريبي الأصلي.', 'info');
  }, [notify]);

  const navigateTo = useCallback((section: ActiveNavSection, preset?: NavigationPreset) => {
    setSelectedCustomerId(null);
    setActiveSection(section);
    setNavPreset(preset ?? {});
  }, []);

  const openCustomerProfile = useCallback((customerId: string) => {
    setSelectedCustomerId(customerId);
    setActiveSection('leads_home');
  }, []);

  const closeCustomerProfile = useCallback(() => {
    setSelectedCustomerId(null);
  }, []);

  const clearPreselectedQuoteCustomer = useCallback(() => {
    setNavPreset((prev) => ({ ...prev, preselectedQuoteCustomerId: null }));
  }, []);

  return (
    <CRMContext.Provider
      value={{
        db,
        refreshDB,
        setDatabase,
        setDb: setDatabase,
        resetDemoData,
        runAutomationCheck,
        notify,
        toast,
        dismissToast,
        activeSection,
        selectedCustomerId,
        navPreset,
        globalSearch,
        setGlobalSearch,
        navigateTo,
        openCustomerProfile,
        closeCustomerProfile,
        clearPreselectedQuoteCustomer,
      }}
    >
      {children}
    </CRMContext.Provider>
  );
}

export function useCRM(): CRMContextValue {
  const ctx = useContext(CRMContext);
  if (!ctx) throw new Error('useCRM must be used inside CRMProvider');
  return ctx;
}
