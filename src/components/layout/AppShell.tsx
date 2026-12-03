import React, { useState } from 'react';
import {
  Search,
  ChevronDown,
  LogOut,
  Plus,
  Users,
  ShieldCheck,
  X,
} from 'lucide-react';
import { ActiveNavSection } from '../../types/models';
import { useAuth } from '../../context/AuthContext';
import { useCRM } from '../../context/CRMContext';
import { ROLE_LABELS } from '../../utils/formatters';
import { BrandLogo } from '../BrandLogo';

interface AppShellProps {
  onQuickAddCustomer: () => void;
  children: React.ReactNode;
}

const FOCUSED_NAV_ITEMS: {
  id: ActiveNavSection;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'leads_home', label: 'العملاء المحتملون', icon: Users },
  { id: 'roles_permissions', label: 'الأدوار والصلاحيات', icon: ShieldCheck },
];

export function AppShell({ onQuickAddCustomer, children }: AppShellProps) {
  const { currentUser, logout, switchDemoUser } = useAuth();
  const { db, activeSection, navigateTo, globalSearch, setGlobalSearch } = useCRM();

  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  if (!currentUser) return null;

  const getInitials = (name: string) => {
    const parts = name.trim().split(' ').filter(Boolean);
    return parts.slice(0, 2).map((p) => p[0]).join('');
  };

  const currentTab: ActiveNavSection =
    activeSection === 'roles_permissions' ? 'roles_permissions' : 'leads_home';

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-[#111111] flex flex-col">
      {/* Slim White Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-[#ECECEF] no-print">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3 sm:gap-5">
          {/* Zone 1 (RTL Start): Brand + 2 Focused Nav Links */}
          <div className="flex items-center gap-4 sm:gap-6 shrink-0">
            <button
              type="button"
              onClick={() => navigateTo('leads_home')}
              className="flex items-center gap-2.5 text-right cursor-pointer shrink-0"
            >
              <BrandLogo size="sm" />
              <span className="text-[15px] font-display font-extrabold text-[#111111] whitespace-nowrap">
                مراسي بلس CRM
              </span>
            </button>

            <nav aria-label="التنقل الرئيسي" className="hidden md:flex items-center gap-1">
              {FOCUSED_NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = currentTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigateTo(item.id)}
                    className={`h-9 px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'text-[#e02e3d] bg-[#e02e3d]/8 font-bold'
                        : 'text-[#6B7280] hover:text-[#111111] hover:bg-[#F6F7F9]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Zone 2 (Center): Clean Search Box */}
          <div className="hidden sm:block flex-1 max-w-md">
            <div className="relative">
              <Search className="w-4 h-4 text-[#6B7280] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={globalSearch}
                onChange={(e) => {
                  setGlobalSearch(e.target.value);
                  if (currentTab !== 'leads_home' && e.target.value.trim()) {
                    navigateTo('leads_home');
                  }
                }}
                placeholder="ابحث بالاسم، الشركة، الهاتف، أو المصدر..."
                className="w-full h-10 pr-10 pl-9 text-xs bg-[#F6F7F9] border border-[#ECECEF] focus:border-[#e02e3d] focus:bg-white rounded-xl text-[#111111] placeholder:text-[#6B7280] focus:outline-none transition-colors"
              />
              {globalSearch && (
                <button
                  type="button"
                  onClick={() => setGlobalSearch('')}
                  aria-label="مسح البحث"
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6B7280] hover:text-[#111111] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Zone 3 (RTL End): Quick Add Lead + User Avatar with Role */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <button
              type="button"
              onClick={onQuickAddCustomer}
              className="h-9 px-3.5 bg-[#e02e3d] hover:bg-[#c82231] text-white text-xs font-bold rounded-xl transition-colors inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-4 h-4 shrink-0" />
              <span className="hidden sm:inline">عميل جديد</span>
            </button>

            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((prev) => !prev)}
                className="flex items-center gap-2 py-1 px-1.5 rounded-xl hover:bg-[#F6F7F9] transition-colors cursor-pointer"
              >
                {currentUser.avatarUrl ? (
                  <img
                    src={currentUser.avatarUrl}
                    alt={currentUser.fullName}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 rounded-full object-cover border border-[#ECECEF] shrink-0"
                  />
                ) : (
                  <div className="w-8 h-8 rounded-full bg-[#e02e3d]/10 text-[#e02e3d] text-xs font-bold flex items-center justify-center shrink-0">
                    {getInitials(currentUser.fullName)}
                  </div>
                )}
                <div className="hidden md:block text-right leading-tight">
                  <div className="text-xs font-bold text-[#111111] whitespace-nowrap">
                    {currentUser.fullName}
                  </div>
                  <div className="text-[11px] text-[#6B7280] whitespace-nowrap">
                    {ROLE_LABELS[currentUser.role]}
                  </div>
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-[#6B7280] hidden md:block" />
              </button>

              {profileMenuOpen && (
                <>
                  <button
                    type="button"
                    aria-label="إغلاق القائمة"
                    onClick={() => setProfileMenuOpen(false)}
                    className="fixed inset-0 z-40 cursor-default"
                  />
                  <div className="absolute left-0 top-12 w-64 bg-white border border-[#ECECEF] rounded-2xl shadow-[0_10px_30px_rgba(17,17,17,0.08)] z-50 overflow-hidden">
                    <div className="px-4 py-3 border-b border-[#ECECEF]">
                      <div className="text-xs font-bold text-[#111111]">{currentUser.fullName}</div>
                      <div className="text-[11px] text-[#6B7280]">
                        {ROLE_LABELS[currentUser.role]} ·{' '}
                        <span className="font-mono">{currentUser.username}</span>
                      </div>
                    </div>

                    <div className="p-2 border-b border-[#ECECEF]">
                      <div className="px-2.5 py-1 text-[10px] font-semibold text-[#6B7280]">
                        تبديل الحساب التجريبي
                      </div>
                      {db.users
                        .filter((u) => u.isActive)
                        .map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={() => {
                              switchDemoUser(u.id);
                              navigateTo('leads_home');
                              setProfileMenuOpen(false);
                            }}
                            className={`w-full px-2.5 py-2 text-right rounded-xl text-xs flex items-center justify-between cursor-pointer transition-colors ${
                              u.id === currentUser.id
                                ? 'bg-[#e02e3d]/8 text-[#e02e3d] font-bold'
                                : 'text-[#111111] hover:bg-[#F6F7F9]'
                            }`}
                          >
                            <span className="truncate">{u.fullName}</span>
                            <span className="text-[10px] text-[#6B7280] shrink-0">
                              {ROLE_LABELS[u.role]}
                            </span>
                          </button>
                        ))}
                    </div>

                    <div className="p-2">
                      <button
                        type="button"
                        onClick={() => {
                          setProfileMenuOpen(false);
                          logout();
                        }}
                        className="w-full px-2.5 py-2 text-right rounded-xl text-xs font-semibold text-[#e02e3d] hover:bg-[#FEF2F2] flex items-center gap-2 cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>تسجيل الخروج</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Mobile Sub-Row: Search + 2 Clean Nav Tabs */}
        <div className="md:hidden border-t border-[#ECECEF] px-4 py-2.5 space-y-2 bg-white">
          <div className="sm:hidden relative">
            <Search className="w-4 h-4 text-[#6B7280] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={globalSearch}
              onChange={(e) => {
                setGlobalSearch(e.target.value);
                if (currentTab !== 'leads_home' && e.target.value.trim()) {
                  navigateTo('leads_home');
                }
              }}
              placeholder="ابحث عن عميل، هاتف، أو مصدر..."
              className="w-full h-9 pr-9 pl-3 text-xs bg-[#F6F7F9] border border-[#ECECEF] focus:border-[#e02e3d] focus:bg-white rounded-xl text-[#111111] placeholder:text-[#6B7280] focus:outline-none"
            />
          </div>
          <nav aria-label="تنقل الموبايل" className="grid grid-cols-2 gap-1.5">
            {FOCUSED_NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigateTo(item.id)}
                  className={`h-9 px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                    isActive
                      ? 'bg-[#e02e3d]/8 text-[#e02e3d] font-bold'
                      : 'bg-[#F6F7F9] text-[#6B7280]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      {/* Main Content Canvas */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}
