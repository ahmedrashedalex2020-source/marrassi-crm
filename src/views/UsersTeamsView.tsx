import React, { useState } from 'react';
import {
  UserPlus,
  Users,
  Shield,
  Edit3,
  Power,
  X,
  MapPin,
  Briefcase,
} from 'lucide-react';
import { User, UserRole } from '../types/models';
import { useAuth } from '../context/AuthContext';
import { useCRM } from '../context/CRMContext';
import { storageService } from '../services/storageService';
import { EGYPT_REGIONS, ROLE_LABELS } from '../utils/formatters';

export function UsersTeamsView() {
  const { currentUser, refreshCurrentUser } = useAuth();
  const { db, setDatabase, notify } = useCRM();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<UserRole>('SALES_REPRESENTATIVE');
  const [teamId, setTeamId] = useState<string>(db.teams[0]?.id ?? '');
  const [maxCustomers, setMaxCustomers] = useState<number>(30);
  const [assignedRegions, setAssignedRegions] = useState<string[]>(['الشيخ زايد']);

  if (!currentUser) return null;

  const openCreateModal = () => {
    setEditingUser(null);
    setFullName('');
    setUsername('');
    setPhone('01090009900');
    setEmail('');
    setRole('SALES_REPRESENTATIVE');
    setTeamId(db.teams[0]?.id ?? '');
    setMaxCustomers(30);
    setAssignedRegions(['الشيخ زايد']);
    setModalOpen(true);
  };

  const openEditModal = (u: User) => {
    setEditingUser(u);
    setFullName(u.fullName);
    setUsername(u.username);
    setPhone(u.phone);
    setEmail(u.email);
    setRole(u.role);
    setTeamId(u.teamId ?? db.teams[0]?.id ?? '');
    setMaxCustomers(u.maxCustomers);
    setAssignedRegions(u.assignedRegions);
    setModalOpen(true);
  };

  const toggleRegion = (reg: string) => {
    setAssignedRegions((prev) =>
      prev.includes(reg) ? prev.filter((r) => r !== reg) : [...prev, reg]
    );
  };

  const handleSaveUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!fullName.trim() || !username.trim()) {
      notify('يرجى إدخال الاسم الكامل واسم المستخدم.', 'error');
      return;
    }

    const cleanUsername = username.trim().toLowerCase();
    const duplicate = db.users.find(
      (u) => u.username.toLowerCase() === cleanUsername && u.id !== editingUser?.id
    );
    if (duplicate) {
      notify('اسم المستخدم مستخدم بالفعل، اختر اسماً آخر.', 'error');
      return;
    }

    const nextDb = storageService.updateDatabase((state) => {
      if (editingUser) {
        return {
          ...state,
          users: state.users.map((u) =>
            u.id === editingUser.id
              ? {
                  ...u,
                  fullName: fullName.trim(),
                  username: cleanUsername,
                  phone: phone.trim(),
                  email: email.trim(),
                  role,
                  teamId: role === 'SUPER_ADMIN' ? undefined : teamId || undefined,
                  maxCustomers: Math.max(5, Number(maxCustomers) || 25),
                  assignedRegions,
                }
              : u
          ),
        };
      }

      const newUser: User = {
        id: `usr-${Date.now()}`,
        username: cleanUsername,
        demoPasswordHash: 'demo123',
        fullName: fullName.trim(),
        role,
        teamId: role === 'SUPER_ADMIN' ? undefined : teamId || undefined,
        phone: phone.trim() || '01090009999',
        email: email.trim() || `${cleanUsername}@marasiplus-demo.eg`,
        assignedRegions,
        isActive: true,
        maxCustomers: Math.max(5, Number(maxCustomers) || 25),
        isDemo: true,
      };
      return {
        ...state,
        users: [...state.users, newUser],
      };
    });

    setDatabase(nextDb);
    refreshCurrentUser();
    setModalOpen(false);
    notify(editingUser ? 'تم تحديث بيانات المستخدم بنجاح.' : 'تم إضافة المستخدم التجريبي بنجاح (كلمة المرور الافتراضية: demo123).');
  };

  const handleToggleActive = (u: User) => {
    if (u.id === currentUser.id) {
      notify('لا يمكنك تعطيل حسابك النشط حالياً.', 'error');
      return;
    }
    const nextDb = storageService.updateDatabase((state) => ({
      ...state,
      users: state.users.map((x) => (x.id === u.id ? { ...x, isActive: !x.isActive } : x)),
    }));
    setDatabase(nextDb);
    notify(u.isActive ? `تم تعطيل حساب ${u.fullName}.` : `تم تفعيل حساب ${u.fullName}.`, 'info');
  };

  const teamNameMap = new Map(db.teams.map((t) => [t.id, t.name]));

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-ink">
            إدارة المستخدمين والفِرق (السوبر أدمن)
          </h1>
          <p className="text-xs text-ink-secondary mt-0.5">
            إدارة الأدوار والمناطق الجغرافية وسعة العملاء — الصلاحيات الحالية على مستوى الواجهة فقط (DEMO)
          </p>
        </div>
        <button
          type="button"
          onClick={openCreateModal}
          className="h-9 px-4 bg-brand hover:bg-brand-hover text-white text-xs font-bold rounded-md inline-flex items-center gap-2 cursor-pointer shadow-xs self-start sm:self-auto"
        >
          <UserPlus className="w-4 h-4" />
          <span>إضافة مستخدم جديد</span>
        </button>
      </div>

      {/* Teams Summary Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {db.teams.map((team) => {
          const manager = db.users.find((u) => u.id === team.managerId);
          const members = db.users.filter((u) => u.teamId === team.id);
          return (
            <div
              key={team.id}
              className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] p-5 flex items-start justify-between gap-4"
            >
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <div className="w-9 h-9 rounded-md bg-brand-soft text-brand flex items-center justify-center">
                    <Users className="w-4 h-4" />
                  </div>
                  <div>
                    <h2 className="text-sm font-extrabold text-ink">{team.name}</h2>
                    <div className="text-[11px] text-ink-secondary">
                      المدير المسؤول: <strong className="text-ink">{manager?.fullName ?? '—'}</strong>
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 pt-2 text-[11px] text-ink-secondary">
                  <MapPin className="w-3.5 h-3.5 text-brand" />
                  <span>{team.regions.join(' · ')}</span>
                </div>
              </div>
              <div className="text-left shrink-0">
                <div className="text-xl font-extrabold font-mono text-brand">{members.length}</div>
                <div className="text-[11px] text-ink-secondary">أعضاء الفريق</div>
              </div>
            </div>
          );
        })}
      </section>

      {/* Users Table (strictly NEVER showing passwords!) */}
      <section className="bg-surface rounded-lg border border-hairline shadow-[0_2px_10px_rgba(15,23,42,0.03)] overflow-hidden">
        <div className="px-5 py-4 border-b border-hairline flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-brand" />
            <h2 className="text-sm font-bold text-ink">حسابات الفريق ({db.users.length})</h2>
          </div>
          <span className="text-[11px] text-ink-secondary">لا تُعرض كلمات المرور نهائياً داخل الجداول</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="bg-elevated border-b border-hairline text-ink-secondary">
                <th className="py-3 px-4 font-semibold">الاسم واسم المستخدم</th>
                <th className="py-3 px-4 font-semibold">الدور</th>
                <th className="py-3 px-4 font-semibold">الفريق</th>
                <th className="py-3 px-4 font-semibold">المناطق المسندة</th>
                <th className="py-3 px-4 font-semibold">العملاء / الفرص / الأوردرات</th>
                <th className="py-3 px-4 font-semibold">الحالة</th>
                <th className="py-3 px-4 font-semibold">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {db.users.map((u) => {
                const custs = db.customers.filter((c) => c.assignedRepId === u.id);
                const openOpps = custs.filter((c) =>
                  ['new', 'qualification', 'quote', 'negotiation'].includes(c.stage)
                ).length;
                const ordersCount = db.orders.filter(
                  (o) => o.repId === u.id && o.status !== 'cancelled'
                ).length;

                return (
                  <tr key={u.id} className="hover:bg-hover">
                    <td className="py-3 px-4">
                      <div className="font-bold text-ink">{u.fullName}</div>
                      <div className="text-[11px] font-mono text-ink-secondary">
                        @{u.username} · {u.phone}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-semibold text-brand">
                      {ROLE_LABELS[u.role]}
                    </td>
                    <td className="py-3 px-4 text-ink-secondary">
                      {u.teamId ? teamNameMap.get(u.teamId) ?? '—' : 'الإدارة العليا'}
                    </td>
                    <td className="py-3 px-4 text-ink-secondary max-w-[200px]">
                      {u.assignedRegions.length > 0 ? u.assignedRegions.join('، ') : 'جميع المناطق'}
                    </td>
                    <td className="py-3 px-4 font-mono">
                      <span className="font-bold text-ink">{custs.length}</span> /{' '}
                      <span className="text-brand">{openOpps}</span> /{' '}
                      <span className="text-status-ok-text">{ordersCount}</span>
                      <div className="text-[10px] text-ink-muted">
                        الحد الأقصى: {u.maxCustomers}
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`text-xs font-bold ${
                          u.isActive ? 'text-status-ok-text' : 'text-status-danger-text'
                        }`}
                      >
                        {u.isActive ? 'نشط' : 'معطّل'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(u)}
                          className="h-8 px-2.5 rounded-lg border border-hairline hover:border-hairline-strong text-ink-secondary hover:text-brand inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>تعديل</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleActive(u)}
                          className={`h-8 px-2.5 rounded-lg border inline-flex items-center gap-1 cursor-pointer ${
                            u.isActive
                              ? 'border-status-danger-border text-status-danger-text hover:bg-status-danger-bg'
                              : 'border-status-ok-border text-status-ok-text hover:bg-status-ok-bg'
                          }`}
                        >
                          <Power className="w-3.5 h-3.5" />
                          <span>{u.isActive ? 'تعطيل' : 'تفعيل'}</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Add / Edit User Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/65 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-surface rounded-lg shadow-2xl border border-hairline w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="px-5 py-4 border-b border-hairline flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Briefcase className="w-4 h-4 text-brand" />
                <h2 className="text-base font-bold text-ink">
                  {editingUser ? `تعديل المستخدم: ${editingUser.fullName}` : 'إضافة مستخدم تجريبي جديد'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-ink-secondary hover:text-ink rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveUser} className="p-5 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">الاسم الكامل *</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="مثال: كريم سمير"
                    className="w-full h-10 px-3 rounded-md border border-hairline focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">اسم المستخدم *</label>
                  <input
                    type="text"
                    required
                    dir="ltr"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="kareem"
                    className="w-full h-10 px-3 rounded-md border border-hairline font-mono focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">رقم الهاتف</label>
                  <input
                    type="text"
                    dir="ltr"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-hairline font-mono focus:border-brand focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">البريد الإلكتروني</label>
                  <input
                    type="email"
                    dir="ltr"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="user@marasiplus-demo.eg"
                    className="w-full h-10 px-3 rounded-md border border-hairline focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">الدور</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="w-full h-10 px-3 rounded-md border border-hairline focus:border-brand focus:outline-none"
                  >
                    <option value="SALES_REPRESENTATIVE">مندوب مبيعات</option>
                    <option value="SALES_MANAGER">مدير المبيعات</option>
                    <option value="SUPER_ADMIN">السوبر أدمن</option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">الفريق</label>
                  <select
                    value={teamId}
                    disabled={role === 'SUPER_ADMIN'}
                    onChange={(e) => setTeamId(e.target.value)}
                    className="w-full h-10 px-3 rounded-md border border-hairline disabled:bg-elevated focus:border-brand focus:outline-none"
                  >
                    {db.teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-ink-secondary mb-1">الحد الأقصى للعملاء</label>
                  <input
                    type="number"
                    min={5}
                    max={200}
                    value={maxCustomers}
                    onChange={(e) => setMaxCustomers(Number(e.target.value))}
                    className="w-full h-10 px-3 rounded-md border border-hairline font-mono focus:border-brand focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block font-semibold text-ink-secondary mb-1.5">المناطق الجغرافية المسندة</label>
                <div className="flex flex-wrap gap-2">
                  {EGYPT_REGIONS.map((reg) => {
                    const checked = assignedRegions.includes(reg);
                    return (
                      <button
                        key={reg}
                        type="button"
                        onClick={() => toggleRegion(reg)}
                        className={`px-3 py-1.5 rounded-md border text-xs font-semibold cursor-pointer transition-colors ${
                          checked
                            ? 'bg-brand-soft border-brand-border text-brand'
                            : 'bg-surface border-hairline text-ink-secondary'
                        }`}
                      >
                        {reg}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-hairline flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="h-9 px-4 rounded-md border border-hairline text-ink-secondary font-semibold hover:bg-hover cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="h-9 px-5 rounded-md bg-brand hover:bg-brand-hover text-white font-bold cursor-pointer shadow-xs"
                >
                  حفظ البيانات
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
