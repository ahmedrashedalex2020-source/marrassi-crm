import React, { useState } from 'react';
import { Eye, EyeOff, ArrowLeft, Phone } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { ROLE_LABELS, toTelUrl } from '../utils/formatters';
import { UserRole } from '../types/models';
import { BrandLogo } from '../components/BrandLogo';

const DEMO_QUICK_ACCOUNTS: {
  username: string;
  label: string;
  role: UserRole;
  scope: string;
}[] = [
  {
    username: 'admin',
    label: 'م. شريف المنياوي',
    role: 'SUPER_ADMIN',
    scope: 'صلاحيات كاملة · إدارة الأدوار وجميع العملاء',
  },
  {
    username: 'manager',
    label: 'طارق عبد العزيز',
    role: 'SALES_MANAGER',
    scope: 'مدير مبيعات · عرض وإعادة إسناد العملاء',
  },
  {
    username: 'ahmed',
    label: 'أحمد سمير',
    role: 'SALES_REPRESENTATIVE',
    scope: 'مندوب مبيعات · استلام ومتابعة العملاء',
  },
  {
    username: 'mohamed',
    label: 'محمد حسام',
    role: 'SALES_REPRESENTATIVE',
    scope: 'مندوب مبيعات · استلام ومتابعة العملاء',
  },
  {
    username: 'mostafa',
    label: 'مصطفى كمال',
    role: 'SALES_REPRESENTATIVE',
    scope: 'مندوب مبيعات · استلام ومتابعة العملاء',
  },
];

export function LoginView() {
  const { loginDemo, loginWithGoogle, authLoading } = useAuth();
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('demo123');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const result = loginDemo(username, password);
    if (!result.ok) {
      setError(result.error ?? 'تعذر تسجيل الدخول.');
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    const result = await loginWithGoogle();
    if (!result.ok && result.error) {
      setError(result.error);
    }
  };

  const handleQuickSelect = (uname: string) => {
    setUsername(uname);
    setPassword('demo123');
    setError(null);
  };

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-[#111111] flex flex-col justify-between px-4 py-8 sm:px-6">
      <div className="w-full max-w-md mx-auto my-auto">
        {/* Clean Brand Header */}
        <div className="flex items-center justify-center gap-3 mb-6">
          <BrandLogo size="lg" />
          <div className="text-right">
            <div className="text-xl font-display font-extrabold text-[#111111] leading-tight">
              مراسي بلس CRM
            </div>
            <div className="text-xs text-[#6B7280]">إدارة العملاء المحتملين والمبيعات</div>
          </div>
        </div>

        {/* Main White Rounded Card */}
        <div className="bg-white border border-[#ECECEF] rounded-[20px] shadow-[0_2px_8px_rgba(17,17,17,0.04),0_12px_32px_rgba(17,17,17,0.04)] p-6 sm:p-8">
          <div className="mb-6">
            <h1 className="text-xl font-display font-bold text-[#111111]">تسجيل الدخول</h1>
            <p className="mt-1 text-sm text-[#6B7280]">
              اختر حساباً تجريبياً أو سجل الدخول بحساب جوجل للمتابعة.
            </p>
          </div>

          {/* Google Account Sign-In */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={authLoading}
            className="w-full h-11 px-4 mb-5 bg-white hover:bg-[#F6F7F9] disabled:opacity-60 border border-[#ECECEF] text-[#111111] text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#4285F4"
                d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
              />
              <path
                fill="#FBBC05"
                d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
              />
              <path
                fill="#EA4335"
                d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
              />
            </svg>
            <span>{authLoading ? 'جارٍ تسجيل الدخول...' : 'الدخول بحساب جوجل'}</span>
          </button>

          <div className="relative mb-5 flex items-center">
            <div className="flex-1 border-t border-[#ECECEF]" />
            <span className="px-3 text-xs text-[#6B7280]">أو الحسابات التجريبية (demo123)</span>
            <div className="flex-1 border-t border-[#ECECEF]" />
          </div>

          {/* Quick Role Selector */}
          <div className="mb-5 divide-y divide-[#ECECEF] border border-[#ECECEF] rounded-2xl overflow-hidden bg-[#F6F7F9]/60">
            {DEMO_QUICK_ACCOUNTS.map((acc) => {
              const isSelected = username.toLowerCase() === acc.username;
              return (
                <button
                  key={acc.username}
                  type="button"
                  onClick={() => handleQuickSelect(acc.username)}
                  className={`w-full px-3.5 py-2.5 text-right transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                    isSelected ? 'bg-[#e02e3d]/8 text-[#111111]' : 'hover:bg-white text-[#111111]'
                  }`}
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isSelected ? 'bg-[#e02e3d]' : 'bg-[#D1D5DB]'
                      }`}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-bold truncate">
                        {ROLE_LABELS[acc.role]} — {acc.label}
                      </div>
                      <div className="text-[11px] text-[#6B7280] truncate">{acc.scope}</div>
                    </div>
                  </div>
                  <span
                    dir="ltr"
                    className={`text-xs font-mono shrink-0 ${
                      isSelected ? 'text-[#e02e3d] font-bold' : 'text-[#6B7280]'
                    }`}
                  >
                    {acc.username}
                  </span>
                </button>
              );
            })}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4" noValidate>
            <div>
              <label
                htmlFor="marasi-username"
                className="block text-xs font-semibold text-[#111111] mb-1.5"
              >
                اسم المستخدم
              </label>
              <input
                id="marasi-username"
                type="text"
                dir="ltr"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                autoComplete="username"
                placeholder="admin / manager / ahmed"
                className="w-full h-11 px-3.5 text-sm font-mono text-left bg-[#F6F7F9] text-[#111111] border border-[#ECECEF] rounded-xl focus:border-[#e02e3d] focus:bg-white focus:outline-none transition-colors"
              />
            </div>

            <div>
              <label
                htmlFor="marasi-password"
                className="block text-xs font-semibold text-[#111111] mb-1.5"
              >
                كلمة المرور
              </label>
              <div className="relative">
                <input
                  id="marasi-password"
                  type={showPassword ? 'text' : 'password'}
                  dir="ltr"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  className="w-full h-11 pl-11 pr-3.5 text-sm font-mono text-left bg-[#F6F7F9] text-[#111111] border border-[#ECECEF] rounded-xl focus:border-[#e02e3d] focus:bg-white focus:outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((p) => !p)}
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  className="absolute inset-y-0 left-0 px-3 flex items-center text-[#6B7280] hover:text-[#111111] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="px-3.5 py-2.5 text-xs font-medium text-[#e02e3d] bg-[#FEF2F2] border border-[#FECACA] rounded-xl"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              className="w-full h-11 px-5 bg-[#e02e3d] hover:bg-[#c82231] text-white text-sm font-bold rounded-xl transition-colors flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>الدخول إلى النظام</span>
              <ArrowLeft className="w-4 h-4" />
            </button>
          </form>
        </div>

        {/* Minimal Contact Footer */}
        <footer className="mt-6 flex flex-wrap items-center justify-center gap-3 text-xs text-[#6B7280]">
          <span>مراسي بلس CRM</span>
          <span aria-hidden="true">·</span>
          <a
            href={toTelUrl('01118098886')}
            dir="ltr"
            className="inline-flex items-center gap-1 font-mono hover:text-[#111111]"
          >
            <Phone className="w-3 h-3 text-[#e02e3d]" />
            01118098886
          </a>
          <span aria-hidden="true">·</span>
          <a
            href={toTelUrl('01006706626')}
            dir="ltr"
            className="font-mono hover:text-[#111111]"
          >
            01006706626
          </a>
        </footer>
      </div>
    </div>
  );
}
