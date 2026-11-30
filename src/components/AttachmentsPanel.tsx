/**
 * Arquivo: AttachmentsPanel.tsx
 *
 * Objetivo:
 * Painel reutilizável de anexos de um paciente (upload, listagem, download,
 * remoção) — usado na aba "Documentos" do perfil do paciente e no fluxo de
 * cadastro de novo paciente.
 *
 * Responsabilidades:
 * - listar os anexos já enviados;
 * - enviar um novo arquivo com uma categoria (texto livre, com sugestões);
 * - gerar link de download temporário (bucket privado, sem URL pública);
 * - remover um anexo (arquivo + metadados).
 *
 * Links:
 * - ver src/services/attachments.ts (upload/list/download/delete)
 * - ver src/views/PatientProfile.tsx (aba "Documentos")
 * - ver src/views/Patients.tsx (anexar documentos ao cadastrar um paciente novo)
 */

import { useEffect, useState } from 'react';
import {
  listAttachmentsForPatient,
  uploadAttachment,
  getAttachmentDownloadUrl,
  deleteAttachment,
  attachmentContentType,
  ATTACHMENT_ACCEPT,
  ATTACHMENT_TYPES_LABEL,
  type PatientAttachment,
} from '../services/attachments';
import { formatFullDate } from '../lib/format';
import { FileTextIcon, PlusIcon, TrashIcon, DownloadIcon } from './Icons';

const CATEGORY_SUGGESTIONS = ['Laudo', 'Relatório médico', 'Avaliação de outro profissional', 'Outro'];
const MAX_FILE_SIZE = 20 * 1024 * 1024; // 20MB — mesmo limite do bucket (ver migration)

interface AttachmentsPanelProps {
  clinicId: string;
  patientId: string;
  uploadedBy: string;
  canManage: boolean;
}

export default function AttachmentsPanel({ clinicId, patientId, uploadedBy, canManage }: AttachmentsPanelProps) {
  const [attachments, setAttachments] = useState<PatientAttachment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const [category, setCategory] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');

  const [busyId, setBusyId] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    setLoadError('');
    listAttachmentsForPatient(patientId)
      .then(setAttachments)
      .catch(() => setLoadError('Não foi possível carregar os anexos.'))
      .finally(() => setLoading(false));
  };

  useEffect(load, [patientId]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_FILE_SIZE) {
      setUploadError('Arquivo maior que 20MB. Reduza o tamanho antes de anexar.');
      return;
    }
    if (!attachmentContentType(file)) {
      setUploadError(`Tipo de arquivo não aceito. Envie ${ATTACHMENT_TYPES_LABEL}.`);
      return;
    }
    setUploadError('');
    setUploading(true);
    try {
      await uploadAttachment({ clinicId, patientId, file, category: category.trim(), uploadedBy });
      setCategory('');
      load();
    } catch {
      setUploadError('Não foi possível enviar o arquivo. Tente novamente.');
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (a: PatientAttachment) => {
    try {
      const url = await getAttachmentDownloadUrl(a.storagePath);
      window.open(url, '_blank', 'noopener,noreferrer');
    } catch {
      setLoadError('Não foi possível gerar o link de download.');
    }
  };

  const handleDelete = async (a: PatientAttachment) => {
    setBusyId(a.id);
    try {
      await deleteAttachment(a.id, a.storagePath);
      setAttachments(prev => prev.filter(x => x.id !== a.id));
    } catch {
      setLoadError('Não foi possível remover o anexo.');
    } finally {
      setBusyId(null);
    }
  };

  const inputStyle: React.CSSProperties = {
    padding: '8px 10px', border: '1px solid var(--border)', borderRadius: 5,
    fontSize: 13, color: 'var(--fg)', background: 'var(--bg)', outline: 'none',
  };

  return (
    <div>
      {canManage && (
        <div style={{ display: 'flex', gap: 10, alignItems: 'center', marginBottom: 16, flexWrap: 'wrap' }}>
          <input
            type="text"
            list="attachment-categories"
            value={category}
            onChange={e => setCategory(e.target.value)}
            placeholder="Categoria (ex.: Laudo)"
            style={{ ...inputStyle, width: 220 }}
          />
          <datalist id="attachment-categories">
            {CATEGORY_SUGGESTIONS.map(c => <option key={c} value={c} />)}
          </datalist>
          <label
            style={{
              display: 'flex', alignItems: 'center', gap: 6, padding: '8px 14px',
              background: 'var(--primary)', color: 'white', borderRadius: 5,
              fontSize: 13, fontWeight: 500, cursor: uploading ? 'not-allowed' : 'pointer',
              opacity: uploading ? 0.7 : 1,
            }}
          >
            <PlusIcon size={13} />
            {uploading ? 'Enviando…' : 'Anexar arquivo'}
            <input type="file" accept={ATTACHMENT_ACCEPT} onChange={handleFileChange} disabled={uploading} style={{ display: 'none' }} />
          </label>
          <span style={{ fontSize: 12, color: 'var(--muted)', flexBasis: '100%' }}>
            {ATTACHMENT_TYPES_LABEL} · até 20 MB
          </span>
        </div>
      )}

      {uploadError && (
        <div style={{ fontSize: 12.5, color: 'var(--red)', background: 'var(--red-light)', border: '1px solid #F0CCCC', borderRadius: 4, padding: '8px 12px', marginBottom: 14 }}>
          {uploadError}
        </div>
      )}

      {loading ? (
        <div style={{ padding: '32px 0', textAlign: 'center', color: 'var(--muted)', fontSize: 13.5 }}>
          Carregando…
        </div>
      ) : loadError ? (
        <div style={{ padding: '32px 0', textAlign: 'center', color: 'var(--red)', fontSize: 13.5 }}>
          {loadError}
        </div>
      ) : attachments.length === 0 ? (
        <div
          style={{
            padding: '48px 20px', background: 'var(--surface)', border: '1px dashed var(--border)',
            borderRadius: 7, textAlign: 'center', color: 'var(--muted)',
          }}
        >
          <FileTextIcon size={26} />
          <div style={{ marginTop: 10, fontSize: 13.5 }}>Nenhum documento anexado ainda.</div>
        </div>
      ) : (
        <div style={{ background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 7, overflow: 'hidden' }}>
          {attachments.map((a, i) => (
            <div
              key={a.id}
              style={{
                display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px',
                borderBottom: i < attachments.length - 1 ? '1px solid var(--border-light)' : 'none',
              }}
            >
              <FileTextIcon size={16} />
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 13.5, fontWeight: 500, color: 'var(--fg)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {a.fileName}
                </div>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>
                  {a.category} · {a.uploadedByName} · {formatFullDate(a.createdAt)}
                </div>
              </div>
              <button
                onClick={() => handleDownload(a)}
                aria-label="Baixar"
                style={{ padding: '6px 8px', background: 'none', border: '1px solid var(--border)', borderRadius: 4, color: 'var(--fg-2)', cursor: 'pointer', display: 'flex' }}
              >
                <DownloadIcon size={13} />
              </button>
              {canManage && (
                <button
                  onClick={() => handleDelete(a)}
                  disabled={busyId === a.id}
                  aria-label="Remover"
                  style={{ padding: '6px 8px', background: 'none', border: '1px solid var(--border)', borderRadius: 4, color: 'var(--red)', cursor: busyId === a.id ? 'not-allowed' : 'pointer', display: 'flex', opacity: busyId === a.id ? 0.6 : 1 }}
                >
                  <TrashIcon size={13} />
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
