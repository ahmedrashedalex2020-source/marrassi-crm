/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */
import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CRMProvider, useCRM } from './context/CRMContext';
import { ThemeProvider } from './context/ThemeContext';
import { AppShell } from './components/layout/AppShell';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AddCustomerModal } from './components/modals/AddCustomerModal';
import { LoginView } from './views/LoginView';
import { LeadsWorkspaceView } from './views/LeadsWorkspaceView';
import { RolesPermissionsView } from './views/RolesPermissionsView';
import {
  EmployeesView,
  FollowUpsView,
  PerformanceView,
  QuotesView,
  TasksView,
} from './hr/hrViews';

function CRMWorkspace() {
  const { currentUser } = useAuth();
  const {
    activeSection,
    navigateTo,
    openCustomerProfile,
    toast,
    dismissToast,
  } = useCRM();

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const lastUserIdRef = useRef<string | null>(null);

  // Land all roles cleanly on the Leads Home dashboard upon sign-in
  useEffect(() => {
    if (!currentUser) {
      lastUserIdRef.current = null;
      return;
    }
    if (lastUserIdRef.current !== currentUser.id) {
      lastUserIdRef.current = currentUser.id;
      navigateTo('leads_home');
    }
  }, [currentUser, navigateTo]);

  if (!currentUser) {
    return <LoginView />;
  }

  const renderContent = () => {
    switch (activeSection) {
      case 'employees':
        return <EmployeesView />;
      case 'tasks':
        return <TasksView />;
      case 'followups':
        return <FollowUpsView />;
      case 'quotes':
        return <QuotesView />;
      case 'performance':
        return <PerformanceView />;
      case 'roles_permissions':
        return <RolesPermissionsView />;
      default:
        return <LeadsWorkspaceView onQuickAddLead={() => setQuickAddOpen(true)} />;
    }
  };

  return (
    <>
      <AppShell onQuickAddCustomer={() => setQuickAddOpen(true)}>
        {renderContent()}
      </AppShell>

      <AddCustomerModal
        isOpen={quickAddOpen}
        onClose={() => setQuickAddOpen(false)}
        onCreated={(customerId) => {
          setQuickAddOpen(false);
          openCustomerProfile(customerId);
        }}
        onOpenExisting={(customerId) => {
          setQuickAddOpen(false);
          openCustomerProfile(customerId);
        }}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-4 sm:left-6 z-50 max-w-md no-print"
        >
          <div
            className={`flex items-center gap-2.5 px-4 py-3 rounded-2xl shadow-[0_8px_24px_rgba(17,17,17,0.08)] border text-xs font-bold bg-white ${
              toast.type === 'error'
                ? 'border-[#FECACA] text-[#e02e3d]'
                : toast.type === 'info'
                  ? 'border-[#ECECEF] text-[#111111]'
                  : 'border-[#BBF7D0] text-[#15803D]'
            }`}
          >
            {toast.type === 'error' ? (
              <AlertTriangle className="w-4 h-4 shrink-0 text-[#e02e3d]" />
            ) : toast.type === 'info' ? (
              <Info className="w-4 h-4 shrink-0 text-[#e02e3d]" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-[#15803D]" />
            )}
            <span className="leading-relaxed">{toast.message}</span>
            <button
              type="button"
              onClick={dismissToast}
              aria-label="إغلاق الإشعار"
              className="p-1 text-[#6B7280] hover:text-[#111111] cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <ErrorBoundary>
        <AuthProvider>
          <CRMProvider>
            <CRMWorkspace />
          </CRMProvider>
        </AuthProvider>
      </ErrorBoundary>
    </ThemeProvider>
  );
}
