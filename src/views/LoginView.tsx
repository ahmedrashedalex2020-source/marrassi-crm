import React from 'react';
import { Phone } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { toTelUrl } from '../utils/formatters';
import { BrandLogo } from '../components/BrandLogo';

export function LoginView() {
  const { loginWithGoogle, loginWithPassword, authLoading } = useAuth();
  const [error, setError] = React.useState<string | null>(null);
  const [email, setEmail] = React.useState('');
  const [password, setPassword] = React.useState('');

  const handleGoogleSignIn = async () => {
    setError(null);
    const result = await loginWithGoogle();
    if (!result.ok && result.error) {
      setError(result.error);
    }
  };

  const handlePasswordSignIn = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError('اكتب البريد وكلمة المرور.');
      return;
    }
    const result = await loginWithPassword(email, password);
    if (!result.ok && result.error) {
      setError(result.error);
    }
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
              سجّل الدخول ببريد وكلمة المرور اللي الإدارة عملتها لك، أو بحساب جوجل.
            </p>
          </div>

          {/* Employee email + password sign-in */}
          <form onSubmit={handlePasswordSignIn} className="space-y-2.5">
            <div>
              <label className="block text-[11px] font-bold text-[#374151] mb-1.5">البريد الإلكتروني</label>
              <input
                type="email"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@marassibrickegypt.com"
                className="w-full h-11 px-3 text-sm bg-white border border-[#ECECEF] rounded-xl focus:outline-none focus:border-[#e02e3d]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-[#374151] mb-1.5">كلمة المرور</label>
              <input
                type="password"
                dir="ltr"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-11 px-3 text-sm bg-white border border-[#ECECEF] rounded-xl focus:outline-none focus:border-[#e02e3d]"
              />
            </div>
            <button
              type="submit"
              disabled={authLoading}
              className="w-full h-11 px-4 bg-[#e02e3d] hover:bg-[#c82231] disabled:opacity-60 text-white text-sm font-bold rounded-xl transition-colors cursor-pointer"
            >
              {authLoading ? 'جارٍ تسجيل الدخول...' : 'تسجيل الدخول'}
            </button>
          </form>

          <div className="my-4 flex items-center gap-3">
            <div className="h-px flex-1 bg-[#ECECEF]" />
            <span className="text-[10px] text-[#9CA3AF] font-bold">أو</span>
            <div className="h-px flex-1 bg-[#ECECEF]" />
          </div>

          {/* Google Account Sign-In */}
          <button
            type="button"
            onClick={handleGoogleSignIn}
            disabled={authLoading}
            className="w-full h-11 px-4 mb-2 bg-white hover:bg-[#F6F7F9] disabled:opacity-60 border border-[#ECECEF] text-[#111111] text-sm font-semibold rounded-xl transition-colors flex items-center justify-center gap-2.5 cursor-pointer"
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

          {error && (
            <div
              role="alert"
              className="mt-3 px-3.5 py-2.5 text-xs font-medium text-[#e02e3d] bg-[#FEF2F2] border border-[#FECACA] rounded-xl"
            >
              {error}
            </div>
          )}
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
