import React, { useMemo } from 'react';
import { ShieldCheck, Lock, Users } from 'lucide-react';
import { RolePermissionKey, UserRole } from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { DEFAULT_ROLE_PERMISSIONS, storageService } from '../services/storageService';
import { ROLE_LABELS } from '../utils/formatters';

const ROLES_META: { role: UserRole; title: string; subtitle: string }[] = [
  {
    role: 'SUPER_ADMIN',
    title: 'سوبر أدمن',
    subtitle: 'Super Admin · التحكم الكامل',
  },
  {
    role: 'SALES_MANAGER',
    title: 'مدير المبيعات',
    subtitle: 'Admin · الإشراف وتوزيع العملاء',
  },
  {
    role: 'SALES_REPRESENTATIVE',
    title: 'مندوب مبيعات',
    subtitle: 'Sales Agent · استلام ومتابعة العملاء',
  },
];

const PERMISSION_COLUMNS: { key: RolePermissionKey; label: string }[] = [
  { key: 'takeLeads', label: 'استلام العملاء' },
  { key: 'callLeads', label: 'الاتصال بالعملاء' },
  { key: 'viewAllLeads', label: 'عرض جميع العملاء' },
  { key: 'reassignLeads', label: 'إعادة إسناد العملاء' },
  { key: 'manageUsers', label: 'إدارة المستخدمين' },
];

function PermissionToggle({
  checked,
  disabled,
  label,
  onToggle,
}: {
  checked: boolean;
  disabled: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      dir="ltr"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onToggle}
      className={`[direction:ltr] relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e02e3d] ${
        checked ? 'bg-[#e02e3d]' : 'bg-[#D1D5DB]'
      } ${disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <span
        className={`pointer-events-none block h-[18px] w-[18px] rounded-full bg-white shadow-[0_1px_3px_rgba(17,17,17,0.22)] transition-transform duration-200 ${
          checked ? 'translate-x-[23px]' : 'translate-x-[3px]'
        }`}
      />
    </button>
  );
}

export function RolesPermissionsView() {
  const { currentUser } = useAuth();
  const { db, setDatabase, notify } = useCRM();

  const permissions = useMemo(
    () => ({
      SUPER_ADMIN: {
        ...DEFAULT_ROLE_PERMISSIONS.SUPER_ADMIN,
        ...(db.rolePermissions?.SUPER_ADMIN ?? {}),
        manageUsers: true,
      },
      SALES_MANAGER: {
        ...DEFAULT_ROLE_PERMISSIONS.SALES_MANAGER,
        ...(db.rolePermissions?.SALES_MANAGER ?? {}),
      },
      SALES_REPRESENTATIVE: {
        ...DEFAULT_ROLE_PERMISSIONS.SALES_REPRESENTATIVE,
        ...(db.rolePermissions?.SALES_REPRESENTATIVE ?? {}),
      },
    }),
    [db.rolePermissions]
  );

  if (!currentUser) return null;

  const canEdit = permissions[currentUser.role].manageUsers;

  const handleToggle = (role: UserRole, key: RolePermissionKey) => {
    if (!canEdit) {
      notify('تعديل الصلاحيات متاح للأدوار التي تملك صلاحية «إدارة المستخدمين».', 'error');
      return;
    }
    if (role === 'SUPER_ADMIN' && key === 'manageUsers') {
      notify('لا يمكن تعطيل صلاحية إدارة المستخدمين عن السوبر أدمن.', 'info');
      return;
    }

    const currentVal = permissions[role][key];
    const nextDb = storageService.updateDatabase((state) => {
      const base = state.rolePermissions ?? DEFAULT_ROLE_PERMISSIONS;
      return {
        ...state,
        rolePermissions: {
          ...base,
          [role]: {
            ...base[role],
            [key]: !currentVal,
          },
        },
      };
    });
    setDatabase(nextDb);
    notify(
      `تم ${!currentVal ? 'تفعيل' : 'تعطيل'} صلاحية «${
        PERMISSION_COLUMNS.find((c) => c.key === key)?.label ?? key
      }» لدور ${ROLE_LABELS[role]}.`,
      'success'
    );
  };

  const handleRoleChange = (userId: string, nextRole: UserRole) => {
    if (!canEdit) return;
    if (userId === currentUser.id) {
      notify('لا يمكنك تغيير دور حسابك الحالي أثناء الجلسة.', 'error');
      return;
    }
    const nextDb = storageService.updateDatabase((state) => ({
      ...state,
      users: state.users.map((u) => (u.id === userId ? { ...u, role: nextRole } : u)),
    }));
    setDatabase(nextDb);
    notify('تم تحديث دور المستخدم بنجاح.', 'success');
  };

  const handleToggleActive = (userId: string) => {
    if (!canEdit) return;
    if (userId === currentUser.id) {
      notify('لا يمكنك تعطيل حسابك الحالي.', 'error');
      return;
    }
    const nextDb = storageService.updateDatabase((state) => ({
      ...state,
      users: state.users.map((u) =>
        u.id === userId ? { ...u, isActive: !u.isActive } : u
      ),
    }));
    setDatabase(nextDb);
    notify('تم تحديث حالة المستخدم.', 'success');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-display font-bold text-[#111111]">
            الأدوار والصلاحيات
          </h1>
          <p className="mt-1 text-xs text-[#6B7280]">
            التحكم في صلاحيات استلام العملاء، الاتصال، عرض جميع العملاء، إعادة الإسناد، وإدارة المستخدمين.
          </p>
        </div>

        {!canEdit && (
          <div className="inline-flex items-center gap-1.5 text-xs text-[#6B7280] bg-white border border-[#ECECEF] px-3.5 py-2 rounded-xl">
            <Lock className="w-3.5 h-3.5 text-[#e02e3d]" />
            <span>وضع العرض فقط — التعديل للسوبر أدمن</span>
          </div>
        )}
      </div>

      {/* Roles Matrix Card */}
      <section className="bg-white border border-[#ECECEF] rounded-[20px] shadow-[0_1px_3px_rgba(17,17,17,0.03),0_6px_18px_rgba(17,17,17,0.02)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#ECECEF] flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#e02e3d]" />
          <h2 className="text-sm font-display font-bold text-[#111111]">جدول صلاحيات الأدوار</h2>
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-right border-collapse">
            <thead>
              <tr className="border-b border-[#ECECEF] bg-[#F6F7F9]/60 text-xs text-[#6B7280]">
                <th className="py-3.5 px-5 font-semibold">الدور</th>
                {PERMISSION_COLUMNS.map((col) => (
                  <th key={col.key} className="py-3.5 px-4 font-semibold text-center whitespace-nowrap">
                    {col.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#ECECEF]">
              {ROLES_META.map((row) => (
                <tr key={row.role} className="hover:bg-[#F6F7F9]/40 transition-colors">
                  <td className="py-4 px-5">
                    <div className="text-sm font-bold text-[#111111]">{row.title}</div>
                    <div className="text-[11px] text-[#6B7280] mt-0.5">{row.subtitle}</div>
                  </td>
                  {PERMISSION_COLUMNS.map((col) => {
                    const checked = permissions[row.role][col.key];
                    const locked = row.role === 'SUPER_ADMIN' && col.key === 'manageUsers';
                    return (
                      <td key={col.key} className="py-4 px-4 text-center">
                        <PermissionToggle
                          checked={checked}
                          disabled={!canEdit || locked}
                          label={`${col.label} — ${row.title}`}
                          onToggle={() => handleToggle(row.role, col.key)}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile Cards */}
        <div className="md:hidden divide-y divide-[#ECECEF]">
          {ROLES_META.map((row) => (
            <div key={row.role} className="p-4 space-y-3">
              <div>
                <div className="text-sm font-bold text-[#111111]">{row.title}</div>
                <div className="text-[11px] text-[#6B7280]">{row.subtitle}</div>
              </div>
              <div className="space-y-2.5">
                {PERMISSION_COLUMNS.map((col) => {
                  const checked = permissions[row.role][col.key];
                  const locked = row.role === 'SUPER_ADMIN' && col.key === 'manageUsers';
                  return (
                    <div
                      key={col.key}
                      className="flex items-center justify-between py-1"
                    >
                      <span className="text-xs font-medium text-[#111111]">{col.label}</span>
                      <PermissionToggle
                        checked={checked}
                        disabled={!canEdit || locked}
                        label={`${col.label} — ${row.title}`}
                        onToggle={() => handleToggle(row.role, col.key)}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Team Members Card (clean, same card style) */}
      <section className="bg-white border border-[#ECECEF] rounded-[20px] shadow-[0_1px_3px_rgba(17,17,17,0.03),0_6px_18px_rgba(17,17,17,0.02)] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#ECECEF] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#e02e3d]" />
            <h2 className="text-sm font-display font-bold text-[#111111]">أعضاء الفريق</h2>
          </div>
          <span className="text-xs font-mono text-[#6B7280] tabular-nums">
            {db.users.length} مستخدمين
          </span>
        </div>

        <div className="divide-y divide-[#ECECEF]">
          {db.users.map((u) => {
            const initials = u.fullName
              .trim()
              .split(' ')
              .filter(Boolean)
              .slice(0, 2)
              .map((p) => p[0])
              .join('');

            return (
              <div
                key={u.id}
                className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-full bg-[#F6F7F9] border border-[#ECECEF] text-[#111111] text-xs font-bold flex items-center justify-center shrink-0">
                    {initials}
                  </div>
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#111111] truncate">
                      {u.fullName}
                    </div>
                    <div className="text-[11px] font-mono text-[#6B7280] truncate" dir="ltr">
                      {u.username} · {u.phone}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2.5">
                  {canEdit && u.id !== currentUser.id ? (
                    <>
                      <select
                        value={u.role}
                        onChange={(e) => handleRoleChange(u.id, e.target.value as UserRole)}
                        className="h-9 px-3 text-xs bg-[#F6F7F9] border border-[#ECECEF] rounded-xl text-[#111111] focus:border-[#e02e3d] focus:outline-none cursor-pointer"
                      >
                        <option value="SUPER_ADMIN">سوبر أدمن</option>
                        <option value="SALES_MANAGER">مدير المبيعات</option>
                        <option value="SALES_REPRESENTATIVE">مندوب مبيعات</option>
                      </select>

                      <button
                        type="button"
                        onClick={() => handleToggleActive(u.id)}
                        className={`h-9 px-3 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                          u.isActive
                            ? 'bg-white border-[#ECECEF] text-[#111111] hover:border-[#e02e3d] hover:text-[#e02e3d]'
                            : 'bg-[#FEF2F2] border-[#FECACA] text-[#e02e3d]'
                        }`}
                      >
                        {u.isActive ? 'نشط' : 'معطّل'}
                      </button>
                    </>
                  ) : (
                    <span className="text-xs font-semibold text-[#6B7280]">
                      {ROLE_LABELS[u.role]}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
