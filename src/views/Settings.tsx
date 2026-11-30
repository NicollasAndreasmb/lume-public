/**
 * Arquivo: Settings.tsx
 *
 * Objetivo:
 * Tela de configurações (Usuários, Perfis de acesso, Clínica, Segurança,
 * Histórico de alterações) — só alcançável por admin/supervisor (ver
 * src/components/Nav.tsx).
 *
 * Responsabilidades:
 * - listar/convidar/editar papel de usuários (convite e troca de papel
 *   restritos a admin);
 * - ler/editar dados da clínica (edição restrita a admin);
 * - mostrar o estado real de segurança do login e exportar o histórico
 *   de auditoria em CSV;
 * - mostrar o histórico de auditoria (restrito por RLS a admin/supervisor).
 *
 * Links:
 * - ver src/services/users.ts (inviteUser chama a Edge Function invite-user)
 * - ver supabase/functions/invite-user/index.ts (cria a conta com service role)
 * - ver src/services/clinics.ts, src/services/audit.ts
 * - ver supabase/migrations/20260910130000_create_login_security.sql
 *   (valores mostrados na aba Segurança)
 */

import { useEffect, useState } from 'react';
import type { Profile, UserRole } from '../types';
import { listAuditLog, type AuditLogEntry } from '../services/audit';
import { listUsers, updateUserRole, inviteUser, type UserRow } from '../services/users';
import {
  getMyClinic,
  updateMyClinic,
  refetchCnpjData,
  applyCnpjDataToUpdateInput,
  type Clinic,
  type UpdateClinicInput,
} from '../services/clinics';
import { formatDateTime, dateInputOf } from '../lib/format';
import { avatarColorFor } from '../lib/avatarColor';
import { isValidSlug, slugify } from '../lib/sanitize';
import { formatCnpj, isValidCnpj } from '../services/cnpj';
import { ShieldIcon, CheckIcon, XIcon, LockIcon, LogIcon } from '../components/Icons';

function clinicToUpdateInput(clinic: Clinic): UpdateClinicInput {
  return {
    slug: clinic.slug,
    cnpj: clinic.cnpj,
    legalName: clinic.legalName,
    tradeName: clinic.tradeName,
    registrationStatus: clinic.registrationStatus,
    addressStreet: clinic.addressStreet,
    addressNumber: clinic.addressNumber,
    addressComplement: clinic.addressComplement,
    addressDistrict: clinic.addressDistrict,
    addressCity: clinic.addressCity,
    addressState: clinic.addressState,
    addressZip: clinic.addressZip,
    phone: clinic.phone,
    email: clinic.email,
    cnae: clinic.cnae,
    technicalResponsible: clinic.technicalResponsible,
  };
}

interface SettingsProps {
  profile: Profile | null;
}

type Tab = 'usuarios' | 'permissoes' | 'clinica' | 'seguranca' | 'historico';

const TABS: { id: Tab; label: string }[] = [
  { id: 'usuarios', label: 'Usuários' },
  { id: 'permissoes', label: 'Perfis de acesso' },
  { id: 'clinica', label: 'Clínica' },
  { id: 'seguranca', label: 'Segurança' },
  { id: 'historico', label: 'Histórico de alterações' },
];

const ROLES = [
  {
    id: 'admin', label: 'Administrador', color: 'var(--amber)', bg: 'var(--amber-light)', border: '#F0DCBC',
    perms: ['Gerenciar usuários', 'Configurar clínica', 'Exportar dados', 'Ver todos os pacientes', 'Ver relatórios de todos'],
  },
  {
    id: 'supervisor', label: 'Supervisora', color: 'var(--primary)', bg: 'var(--primary-light)', border: '#C6DDD8',
    perms: ['Ver todos os pacientes', 'Supervisionar aplicadores(as)', 'Aprovar objetivos', 'Ver todos os relatórios', 'Registrar supervisão'],
  },
  {
    id: 'aplicador', label: 'Aplicador(a)', color: 'var(--fg-2)', bg: 'var(--bg)', border: 'var(--border)',
    perms: ['Ver próprios pacientes', 'Registrar atendimentos', 'Ver objetivos dos próprios pacientes', 'Gerar relatórios dos próprios pacientes'],
    restricted: ['Gerenciar usuários', 'Configurações da clínica', 'Ver pacientes de outros aplicadores(as)'],
  },
];

const ROLE_LABEL: Record<UserRole, string> = { admin: 'Administrador', supervisor: 'Supervisora', aplicador: 'Aplicador(a)' };
const ROLE_BADGE: Record<UserRole, { color: string; bg: string; border: string }> = {
  admin: { color: 'var(--amber)', bg: 'var(--amber-light)', border: '#F0DCBC' },
  supervisor: { color: 'var(--primary)', bg: 'var(--primary-light)', border: '#C6DDD8' },
  aplicador: { color: 'var(--fg-2)', bg: 'var(--bg)', border: 'var(--border)' },
};

const inputStyle: React.CSSProperties = {
  width: '100%', padding: '9px 12px', border: '1px solid var(--border)',
  borderRadius: 5, fontSize: 13.5, color: 'var(--fg)', background: 'var(--bg)', outline: 'none',
};

const labelStyle: React.CSSProperties = {
  display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--fg-2)', marginBottom: 6, letterSpacing: '0.02em',
};

interface InviteUserModalProps {
  onClose: () => void;
  onInvited: () => void;
}

function InviteUserModal({ onClose, onInvited }: InviteUserModalProps) {
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('aplicador');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !fullName) {
      setError('Preencha e-mail e nome completo.');
      return;
    }
    setError('');
    setSaving(true);
    try {
      await inviteUser({ email, fullName, role });
      setSent(true);
      onInvited();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível convidar o usuário.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(27, 26, 23, 0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
      <div className="modal-card" style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: '28px', maxWidth: 440, width: '90%', boxShadow: '0 8px 32px rgba(0,0,0,0.12)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--fg)' }}>Convidar usuário</span>
          <button onClick={onClose} aria-label="Fechar" style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', padding: 4 }}>
            <XIcon size={16} />
          </button>
        </div>

        {sent ? (
          <div>
            <div style={{ fontSize: 13.5, color: 'var(--fg-2)', lineHeight: 1.6, marginBottom: 20 }}>
              Convite enviado para <strong style={{ color: 'var(--fg)' }}>{email}</strong>. A pessoa vai receber um e-mail para definir a senha e acessar a plataforma.
            </div>
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <button onClick={onClose} style={{ padding: '8px 18px', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 5, fontSize: 13.5, fontWeight: 500, cursor: 'pointer' }}>
                Fechar
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div>
              <label htmlFor="settings-nome-completo" style={labelStyle}>Nome completo</label>
              <input id="settings-nome-completo" type="text" value={fullName} onChange={e => setFullName(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label htmlFor="settings-e-mail" style={labelStyle}>E-mail</label>
              <input id="settings-e-mail" type="email" value={email} onChange={e => setEmail(e.target.value)} style={inputStyle} />
            </div>
            <div>
              <label htmlFor="settings-perfil-de-acesso" style={labelStyle}>Perfil de acesso</label>
              <select id="settings-perfil-de-acesso" value={role} onChange={e => setRole(e.target.value as UserRole)} style={{ ...inputStyle, appearance: 'none' }}>
                <option value="aplicador">Aplicador(a)</option>
                <option value="supervisor">Supervisora</option>
                <option value="admin">Administrador</option>
              </select>
            </div>

            {error && (
              <div style={{ fontSize: 12.5, color: 'var(--red)', background: 'var(--red-light)', border: '1px solid #F0CCCC', borderRadius: 4, padding: '8px 12px' }}>
                {error}
              </div>
            )}

            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 6 }}>
              <button type="button" onClick={onClose} style={{ padding: '8px 16px', background: 'none', border: '1px solid var(--border)', borderRadius: 5, fontSize: 13.5, color: 'var(--fg-2)', cursor: 'pointer' }}>
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                style={{ padding: '8px 18px', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 5, fontSize: 13.5, fontWeight: 500, cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1 }}
              >
                {saving ? 'Enviando…' : 'Enviar convite'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

interface EditRoleModalProps {
  user: UserRow;
  onClose: () => void;
  onSaved: (role: UserRole) => void;
}

function EditRoleModal({ user, onClose, onSaved }: EditRoleModalProps) {
  const [role, setRole] = useState<UserRole>(user.role);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      await updateUserRole(user.id, role);
      onSaved(role);
    } catch {
      setError('Não foi possível salvar. Tente novamente.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(27, 26, 23, 0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }}>
      <div className="modal-card" style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: '28px', maxWidth: 380, width: '90%', boxShadow: '0 8px 32px rgba(0,0,0,0.12)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
          <span style={{ fontSize: 16, fontWeight: 500, color: 'var(--fg)' }}>Editar perfil — {user.fullName}</span>
          <button onClick={onClose} aria-label="Fechar" style={{ background: 'none', border: 'none', color: 'var(--muted)', cursor: 'pointer', padding: 4 }}>
            <XIcon size={16} />
          </button>
        </div>
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div>
            <label htmlFor="settings-perfil-de-acesso-2" style={labelStyle}>Perfil de acesso</label>
            <select id="settings-perfil-de-acesso-2" value={role} onChange={e => setRole(e.target.value as UserRole)} style={{ ...inputStyle, appearance: 'none' }}>
              <option value="aplicador">Aplicador(a)</option>
              <option value="supervisor">Supervisora</option>
              <option value="admin">Administrador</option>
            </select>
          </div>
          {error && (
            <div style={{ fontSize: 12.5, color: 'var(--red)', background: 'var(--red-light)', border: '1px solid #F0CCCC', borderRadius: 4, padding: '8px 12px' }}>
              {error}
            </div>
          )}
          <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 6 }}>
            <button type="button" onClick={onClose} style={{ padding: '8px 16px', background: 'none', border: '1px solid var(--border)', borderRadius: 5, fontSize: 13.5, color: 'var(--fg-2)', cursor: 'pointer' }}>
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              style={{ padding: '8px 18px', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 5, fontSize: 13.5, fontWeight: 500, cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1 }}
            >
              {saving ? 'Salvando…' : 'Salvar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function downloadCsv(filename: string, rows: string[][]) {
  const csv = rows.map(row => row.map(cell => `"${cell.replace(/"/g, '""')}"`).join(',')).join('\r\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export default function Settings({ profile }: SettingsProps) {
  const [tab, setTab] = useState<Tab>('usuarios');
  const isAdmin = profile?.role === 'admin';

  const [users, setUsers] = useState<UserRow[]>([]);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [usersError, setUsersError] = useState('');
  const [showInvite, setShowInvite] = useState(false);
  const [editingUser, setEditingUser] = useState<UserRow | null>(null);

  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [clinicForm, setClinicForm] = useState<UpdateClinicInput | null>(null);
  const [loadingClinic, setLoadingClinic] = useState(true);
  const [clinicError, setClinicError] = useState('');
  const [savingClinic, setSavingClinic] = useState(false);
  const [clinicSaved, setClinicSaved] = useState(false);
  const [refetchingCnpj, setRefetchingCnpj] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  const [auditLog, setAuditLog] = useState<AuditLogEntry[]>([]);
  const [loadingAudit, setLoadingAudit] = useState(true);
  const [auditError, setAuditError] = useState('');

  const loadUsers = () => {
    setLoadingUsers(true);
    listUsers()
      .then(setUsers)
      .catch(() => setUsersError('Não foi possível carregar os usuários.'))
      .finally(() => setLoadingUsers(false));
  };

  useEffect(() => {
    if (tab === 'usuarios') loadUsers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    if (tab !== 'clinica' || !profile) return;
    setLoadingClinic(true);
    getMyClinic(profile.clinicId)
      .then(c => {
        setClinic(c);
        setClinicForm(clinicToUpdateInput(c));
      })
      .catch(() => setClinicError('Não foi possível carregar os dados da clínica.'))
      .finally(() => setLoadingClinic(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab]);

  useEffect(() => {
    if (tab !== 'historico') return;
    setLoadingAudit(true);
    listAuditLog()
      .then(setAuditLog)
      .catch(() => setAuditError('Não foi possível carregar o histórico.'))
      .finally(() => setLoadingAudit(false));
  }, [tab]);

  const handleSaveClinic = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!clinic || !clinicForm) return;
    setSavingClinic(true);
    setClinicError('');
    try {
      await updateMyClinic(clinic.id, clinicForm);
      setClinic(prev => (prev ? { ...prev, slug: clinicForm.slug, cnpj: formatCnpj(clinicForm.cnpj) } : prev));
      setClinicSaved(true);
    } catch (err) {
      setClinicError(err instanceof Error ? err.message : 'Não foi possível salvar. Tente novamente.');
    } finally {
      setSavingClinic(false);
    }
  };

  const handleRefetchCnpj = async () => {
    if (!clinic || !clinicForm) return;
    setRefetchingCnpj(true);
    setClinicError('');
    try {
      const fresh = await refetchCnpjData(clinicForm.cnpj);
      // Nunca sobrescreve sozinho — só preenche o formulário para o admin
      // conferir e decidir salvar (ver src/services/clinics.ts).
      setClinicForm(prev => (prev ? applyCnpjDataToUpdateInput(prev, fresh) : prev));
      setClinicSaved(false);
    } catch (err) {
      setClinicError(err instanceof Error ? err.message : 'Não foi possível consultar o CNPJ agora.');
    } finally {
      setRefetchingCnpj(false);
    }
  };

  const clinicPublicLink = `${window.location.origin}/c/${clinicForm?.slug ?? clinic?.slug ?? ''}`;

  const handleCopyClinicLink = async () => {
    try {
      await navigator.clipboard.writeText(clinicPublicLink);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      // Clipboard indisponível — o link já está visível no campo para copiar manualmente.
    }
  };

  const handleExportAudit = async () => {
    try {
      const full = await listAuditLog(1000);
      downloadCsv(
        `historico-lume-${dateInputOf(new Date())}.csv`,
        [
          ['Data/hora', 'Usuário', 'Ação', 'Tipo', 'ID do registro'],
          ...full.map(e => [formatDateTime(e.occurredAt), e.actorName, e.action, e.entityType, e.entityId ?? '']),
        ],
      );
    } catch {
      setAuditError('Não foi possível exportar o histórico.');
    }
  };

  const logColor = (entityType: string) => {
    if (entityType === 'report') return 'var(--amber)';
    return 'var(--primary)';
  };

  const clinicField = (key: keyof UpdateClinicInput, label: string) => (
    <div style={{ marginBottom: 16 }}>
      <label htmlFor={`clinic-field-${key}`} style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--fg-2)', marginBottom: 6 }}>{label}</label>
      <input
        id={`clinic-field-${key}`}
        type="text"
        value={clinicForm?.[key] ?? ''}
        disabled={!isAdmin}
        onChange={e => { setClinicForm(prev => prev ? { ...prev, [key]: e.target.value } : prev); setClinicSaved(false); }}
        style={{ ...inputStyle, opacity: isAdmin ? 1 : 0.7 }}
        onFocus={e => (e.currentTarget.style.borderColor = 'var(--primary)')}
        onBlur={e => (e.currentTarget.style.borderColor = 'var(--border)')}
      />
    </div>
  );

  return (
    <div style={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      {/* Header + Tabs */}
      <div style={{ background: 'var(--surface)', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
        <div style={{ padding: '20px 32px 0', maxWidth: 900, margin: '0 auto' }}>
          <h1 style={{ fontSize: 20, fontWeight: 500, fontFamily: "'Lora', serif", color: 'var(--fg)', margin: '0 0 16px' }}>
            Configurações
          </h1>
          <div className="tabs-scroll" style={{ display: 'flex', gap: 0 }}>
            {TABS.map(t => (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                style={{
                  padding: '8px 16px',
                  background: 'none', border: 'none',
                  borderBottom: `2px solid ${tab === t.id ? 'var(--primary)' : 'transparent'}`,
                  color: tab === t.id ? 'var(--primary)' : 'var(--muted)',
                  fontSize: 13.5, fontWeight: tab === t.id ? 500 : 400,
                  cursor: 'pointer', transition: 'color 0.1s, border-color 0.1s',
                  marginBottom: -1,
                }}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Content */}
      <div style={{ flex: 1, overflow: 'auto', padding: '28px 32px' }}>
        <div style={{ maxWidth: 820, margin: '0 auto' }}>

          {/* Usuários */}
          {tab === 'usuarios' && (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
                <div style={{ fontSize: 13, color: 'var(--muted)' }}>{users.length} usuários</div>
                {isAdmin && (
                  <button
                    onClick={() => setShowInvite(true)}
                    style={{ padding: '7px 14px', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 5, fontSize: 13, fontWeight: 500, cursor: 'pointer' }}
                  >
                    Convidar usuário
                  </button>
                )}
              </div>
              <div className="table-scroll" tabIndex={0} role="region" aria-label="Usuários da clínica" style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, overflowX: 'auto', overflowY: 'hidden' }}>
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1.4fr 100px 100px 80px', minWidth: 760, padding: '8px 16px', borderBottom: '1px solid var(--border)', background: 'var(--bg)', gap: 12 }}>
                  {['Nome', 'E-mail', 'Perfil', 'Último acesso', ''].map((h, i) => (
                    <div key={i} style={{ fontSize: 11, fontWeight: 600, color: 'var(--muted)', letterSpacing: '0.05em', textTransform: 'uppercase' }}>{h}</div>
                  ))}
                </div>
                {loadingUsers ? (
                  <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>Carregando…</div>
                ) : usersError ? (
                  <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--red)', fontSize: 13.5 }}>{usersError}</div>
                ) : (
                  users.map((user, i) => {
                    const badge = ROLE_BADGE[user.role];
                    return (
                      <div key={user.id} style={{
                        display: 'grid', gridTemplateColumns: '2fr 1.4fr 100px 100px 80px', minWidth: 760,
                        padding: '12px 16px', gap: 12,
                        borderBottom: i < users.length - 1 ? '1px solid var(--border-light)' : 'none',
                        alignItems: 'center',
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div style={{
                            width: 28, height: 28, borderRadius: '50%',
                            background: `${avatarColorFor(user.id)}1F`, color: avatarColorFor(user.id),
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            fontSize: 10, fontWeight: 600,
                          }}>
                            {user.fullName.split(' ').filter(Boolean).slice(0, 2).map(n => n[0]?.toUpperCase()).join('')}
                          </div>
                          <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)' }}>{user.fullName}</div>
                        </div>
                        <div style={{ fontSize: 13, color: 'var(--muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{user.email}</div>
                        <div>
                          <span style={{
                            fontSize: 11.5, fontWeight: 500, color: badge.color, background: badge.bg,
                            border: `1px solid ${badge.border}`, padding: '2px 8px', borderRadius: 3,
                          }}>
                            {ROLE_LABEL[user.role]}
                          </span>
                        </div>
                        <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{user.lastAccess}</div>
                        <div style={{ display: 'flex', gap: 6 }}>
                          {isAdmin && (
                            <button
                              onClick={() => setEditingUser(user)}
                              style={{ padding: '4px 8px', background: 'none', border: '1px solid var(--border)', borderRadius: 3, fontSize: 12, color: 'var(--muted)', cursor: 'pointer' }}
                            >
                              Editar
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {/* Permissões */}
          {tab === 'permissoes' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 4 }}>
                Os perfis de acesso definem o que cada usuário pode visualizar e modificar no sistema.
              </div>
              {ROLES.map(role => (
                <div key={role.id} style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, overflow: 'hidden' }}>
                  <div style={{
                    padding: '12px 18px', borderBottom: '1px solid var(--border-light)',
                    display: 'flex', alignItems: 'center', gap: 10,
                    background: role.bg,
                  }}>
                    <div style={{ color: role.color, flexShrink: 0 }}><ShieldIcon size={14} /></div>
                    <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--fg)' }}>{role.label}</span>
                  </div>
                  <div style={{ padding: '14px 18px', display: 'flex', gap: 24, flexWrap: 'wrap' }}>
                    <div style={{ flex: 1 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--green)', marginBottom: 8, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                        Permitido
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                        {role.perms.map(p => (
                          <div key={p} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, color: 'var(--fg-2)' }}>
                            <span style={{ color: 'var(--green)' }}><CheckIcon size={12} /></span> {p}
                          </div>
                        ))}
                      </div>
                    </div>
                    {role.restricted && (
                      <div style={{ flex: 1 }}>
                        <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--red)', marginBottom: 8, letterSpacing: '0.04em', textTransform: 'uppercase' }}>
                          Restrito
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                          {role.restricted.map(p => (
                            <div key={p} style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13, color: 'var(--muted)' }}>
                              <span style={{ color: 'var(--red)' }}><XIcon size={12} /></span> {p}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Clínica */}
          {tab === 'clinica' && (
            <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, padding: '24px', maxWidth: 560 }}>
              <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--fg)', marginBottom: 20 }}>Dados da clínica</div>
              {loadingClinic ? (
                <div style={{ color: 'var(--muted)', fontSize: 13.5 }}>Carregando…</div>
              ) : !clinic ? (
                <div style={{ color: 'var(--red)', fontSize: 13.5 }}>{clinicError || 'Não foi possível carregar.'}</div>
              ) : (
                <form onSubmit={handleSaveClinic}>
                  <div style={{ marginBottom: 16 }}>
                    <label htmlFor="settings-link-da-clinica" style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--fg-2)', marginBottom: 6 }}>Link da clínica</label>
                    <div style={{ display: 'flex', gap: 8 }}>
                      <div style={{ ...inputStyle, display: 'flex', alignItems: 'center', gap: 0, opacity: isAdmin ? 1 : 0.7, padding: '0 0 0 12px' }}>
                        <span style={{ color: 'var(--muted)', whiteSpace: 'nowrap' }}>{window.location.origin}/c/</span>
                        <input
                          id="settings-link-da-clinica"
                          type="text"
                          value={clinicForm?.slug ?? ''}
                          disabled={!isAdmin}
                          onChange={e => {
                            const value = e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '');
                            setClinicForm(prev => (prev ? { ...prev, slug: value } : prev));
                            setClinicSaved(false);
                          }}
                          style={{ flex: 1, border: 'none', outline: 'none', background: 'transparent', padding: '9px 12px 9px 0', fontSize: 13.5, color: 'var(--fg)', minWidth: 0 }}
                        />
                      </div>
                      {isAdmin && (
                        <button
                          type="button"
                          title="Gerar a partir do nome fantasia/razão social"
                          onClick={() => setClinicForm(prev => (prev ? { ...prev, slug: slugify(prev.tradeName || prev.legalName) } : prev))}
                          style={{ padding: '0 12px', background: 'none', border: '1px solid var(--border)', borderRadius: 5, fontSize: 12, color: 'var(--fg-2)', cursor: 'pointer', whiteSpace: 'nowrap' }}
                        >
                          Gerar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleCopyClinicLink}
                        style={{ padding: '0 14px', background: 'none', border: '1px solid var(--border)', borderRadius: 5, fontSize: 12.5, color: 'var(--fg-2)', cursor: 'pointer', whiteSpace: 'nowrap' }}
                      >
                        {linkCopied ? 'Copiado!' : 'Copiar'}
                      </button>
                    </div>
                    {clinicForm && clinicForm.slug !== '' && !isValidSlug(clinicForm.slug) && (
                      <div style={{ fontSize: 11.5, color: 'var(--red)', marginTop: 5 }}>
                        Só letras minúsculas, números e hífen simples entre palavras (ex.: clinica-exemplo).
                      </div>
                    )}
                    <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 5 }}>
                      O link é só um atalho visual — nunca controla quem acessa o quê (isso é sempre por login).
                    </div>
                  </div>

                  <div style={{ marginBottom: 16 }}>
                    <label htmlFor="settings-cnpj" style={{ display: 'block', fontSize: 12, fontWeight: 500, color: 'var(--fg-2)', marginBottom: 6 }}>CNPJ</label>
                    <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                      <input
                        id="settings-cnpj"
                        type="text"
                        value={clinicForm?.cnpj ?? ''}
                        disabled={!isAdmin}
                        onChange={e => { setClinicForm(prev => (prev ? { ...prev, cnpj: e.target.value } : prev)); setClinicSaved(false); }}
                        style={{ ...inputStyle, opacity: isAdmin ? 1 : 0.7 }}
                      />
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={handleRefetchCnpj}
                          disabled={refetchingCnpj || !clinicForm || !isValidCnpj(clinicForm.cnpj)}
                          style={{ padding: '9px 12px', background: 'none', border: '1px solid var(--border)', borderRadius: 5, fontSize: 12.5, color: 'var(--fg-2)', cursor: refetchingCnpj ? 'not-allowed' : 'pointer', whiteSpace: 'nowrap' }}
                        >
                          {refetchingCnpj ? 'Consultando…' : 'Consultar CNPJ novamente'}
                        </button>
                      )}
                    </div>
                    {clinicForm && clinicForm.cnpj !== '' && !isValidCnpj(clinicForm.cnpj) && (
                      <div style={{ fontSize: 11.5, color: 'var(--red)', marginTop: 5 }}>CNPJ inválido — confira os dígitos.</div>
                    )}
                    <div style={{ fontSize: 11.5, color: 'var(--muted)', marginTop: 5 }}>
                      Dados vindos da consulta pública de CNPJ — nunca são sobrescritos automaticamente. "Consultar novamente" busca pelo CNPJ acima e só preenche os campos abaixo para você conferir antes de salvar.
                    </div>
                  </div>

                  {clinicField('legalName', 'Razão social')}
                  {clinicField('tradeName', 'Nome fantasia')}
                  {clinicField('technicalResponsible', 'Responsável técnico')}
                  {clinicField('addressStreet', 'Endereço')}
                  {clinicField('addressCity', 'Cidade')}
                  {clinicField('addressState', 'UF')}
                  {clinicField('addressZip', 'CEP')}
                  {clinicField('phone', 'Telefone')}
                  {clinicField('email', 'E-mail institucional')}

                  {clinicError && (
                    <div style={{ fontSize: 12.5, color: 'var(--red)', background: 'var(--red-light)', border: '1px solid #F0CCCC', borderRadius: 4, padding: '8px 12px', marginBottom: 14 }}>
                      {clinicError}
                    </div>
                  )}

                  {isAdmin ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                      <button
                        type="submit"
                        disabled={savingClinic}
                        style={{ padding: '9px 18px', background: 'var(--primary)', color: 'white', border: 'none', borderRadius: 5, fontSize: 13.5, fontWeight: 500, cursor: savingClinic ? 'not-allowed' : 'pointer', opacity: savingClinic ? 0.7 : 1 }}
                      >
                        {savingClinic ? 'Salvando…' : 'Salvar alterações'}
                      </button>
                      {clinicSaved && <span style={{ fontSize: 12.5, color: 'var(--green)' }}>Salvo.</span>}
                    </div>
                  ) : (
                    <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>Apenas administradores podem editar os dados da clínica.</div>
                  )}
                </form>
              )}
            </div>
          )}

          {/* Segurança */}
          {tab === 'seguranca' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 560 }}>
              <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, padding: '20px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                  <LockIcon size={14} />
                  <span style={{ fontSize: 14, fontWeight: 500, color: 'var(--fg)' }}>Autenticação — status real do sistema</span>
                </div>
                {[
                  { label: 'Expiração de token de sessão', detail: '60 min, renovado automaticamente enquanto houver interação' },
                  { label: 'Encerramento por inatividade', detail: '20 min sem interação encerram a sessão' },
                  { label: 'Bloqueio após tentativas falhas', detail: '5 tentativas em 15 min bloqueiam o e-mail por 15 min' },
                  { label: 'Verificação por e-mail após bloqueio', detail: 'Código de 6 dígitos exigido antes de aceitar a senha novamente' },
                  { label: 'Limite de tentativas por IP', detail: '10 tentativas de login a cada 5 min, aplicado pelo servidor de autenticação' },
                ].map(item => (
                  <div key={item.label} style={{
                    display: 'flex', flexDirection: 'column', gap: 2,
                    padding: '10px 0', borderBottom: '1px solid var(--border-light)',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ color: 'var(--green)' }}><CheckIcon size={13} /></span>
                      <span style={{ fontSize: 13.5, color: 'var(--fg)', fontWeight: 500 }}>{item.label}</span>
                    </div>
                    <span style={{ fontSize: 12, color: 'var(--muted)', marginLeft: 21 }}>{item.detail}</span>
                  </div>
                ))}
              </div>

              <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, padding: '20px' }}>
                <div style={{ fontSize: 14, fontWeight: 500, color: 'var(--fg)', marginBottom: 12 }}>
                  Ações de segurança
                </div>
                <button
                  onClick={handleExportAudit}
                  style={{
                    padding: '9px 14px', background: 'none', border: '1px solid var(--border)',
                    borderRadius: 5, fontSize: 13.5, color: 'var(--fg-2)', cursor: 'pointer', textAlign: 'left',
                  }}
                >
                  Exportar histórico completo de acessos (CSV)
                </button>
              </div>
            </div>
          )}

          {/* Histórico */}
          {tab === 'historico' && (
            <div>
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                  Todas as ações realizadas no sistema são registradas automaticamente. Restrito a administração e supervisão.
                </div>
              </div>
              <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, overflow: 'hidden' }}>
                {loadingAudit ? (
                  <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
                    Carregando…
                  </div>
                ) : auditError ? (
                  <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--red)', fontSize: 13.5 }}>
                    {auditError}
                  </div>
                ) : auditLog.length === 0 ? (
                  <div style={{ padding: '32px 16px', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
                    Nenhum evento registrado ainda.
                  </div>
                ) : (
                  auditLog.map((entry, i) => {
                    const subject = typeof entry.metadata?.name === 'string' ? entry.metadata.name : entry.entityId ?? entry.entityType;
                    return (
                      <div key={entry.id} style={{
                        display: 'flex', alignItems: 'flex-start', gap: 12,
                        padding: '12px 16px',
                        borderBottom: i < auditLog.length - 1 ? '1px solid var(--border-light)' : 'none',
                      }}>
                        <div style={{ color: logColor(entry.entityType), marginTop: 1, flexShrink: 0 }}>
                          <LogIcon size={13} />
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                            <span style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)' }}>{entry.actorName}</span>
                            <span style={{ fontSize: 13, color: 'var(--muted)' }}>{entry.action}</span>
                          </div>
                          <div style={{ fontSize: 12.5, color: 'var(--muted)' }}>{subject}</div>
                        </div>
                        <div style={{ fontSize: 12, color: 'var(--muted)', flexShrink: 0 }}>{formatDateTime(entry.occurredAt)}</div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {showInvite && (
        <InviteUserModal onClose={() => setShowInvite(false)} onInvited={loadUsers} />
      )}

      {editingUser && (
        <EditRoleModal
          user={editingUser}
          onClose={() => setEditingUser(null)}
          onSaved={role => {
            setUsers(prev => prev.map(u => u.id === editingUser.id ? { ...u, role } : u));
            setEditingUser(null);
          }}
        />
      )}
    </div>
  );
}
