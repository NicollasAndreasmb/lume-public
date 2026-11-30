/**
 * Arquivo: attachments.ts
 *
 * Objetivo:
 * Centralizar upload, listagem, download e remoção de documentos anexados
 * a um paciente (laudos, relatórios médicos/de outros profissionais,
 * outros) no bucket privado `patient-attachments`.
 *
 * Responsabilidades:
 * - enviar um arquivo para o bucket e registrar seus metadados;
 * - listar os anexos de um paciente (RLS já restringe o(a) aplicador(a) aos
 *   próprios pacientes, igual ao resto dos dados clínicos);
 * - gerar uma URL assinada para download/visualização (bucket é privado —
 *   nunca uma URL pública);
 * - remover um anexo (arquivo + metadados);
 * - restringir os tipos aceitos (documentos e imagens) — a mesma lista é
 *   imposta pelo bucket (allowed_mime_types), então a checagem aqui é só
 *   para dar uma mensagem clara antes do envio.
 *
 * Principais funções:
 * - listAttachmentsForPatient()
 * - uploadAttachment()
 * - getAttachmentDownloadUrl()
 * - deleteAttachment()
 * - attachmentContentType() / ATTACHMENT_ACCEPT
 *
 * Links:
 * - ver supabase/migrations/20260911180000_create_patient_attachments.sql
 *   (tabela, bucket e RLS de tabela + storage.objects)
 * - ver src/views/PatientProfile.tsx (aba "Documentos", único consumidor)
 */

import { supabase } from '../lib/supabase';
import { cleanText } from '../lib/sanitize';

const BUCKET = 'patient-attachments';

// Tipos aceitos: documentos (PDF, Word, LibreOffice, planilhas, texto) e
// fotos (inclusive HEIC de iPhone). Ficam de fora HTML, SVG e executáveis,
// que poderiam rodar código ao serem abertos. Mesma lista da migration
// 20261117001544_restrict_attachment_types_and_prune_login_attempts.sql (bucket).
const ALLOWED_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  odt: 'application/vnd.oasis.opendocument.text',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ods: 'application/vnd.oasis.opendocument.spreadsheet',
  txt: 'text/plain',
};

/** Valor do atributo `accept` do <input type="file"> de anexos. */
export const ATTACHMENT_ACCEPT = Object.keys(ALLOWED_TYPES).map(ext => `.${ext}`).join(',');

/** Rótulo curto para mensagens ao usuário. */
export const ATTACHMENT_TYPES_LABEL = 'PDF, Word, planilhas, texto ou imagem (JPG, PNG, HEIC)';

/**
 * Content-Type a usar no upload, ou null se o tipo não é aceito. Decide pela
 * extensão (o navegador às vezes não informa o tipo, ex.: HEIC no Windows) e
 * só aceita o tipo informado pelo navegador quando ele bate com a lista.
 */
export function attachmentContentType(file: File): string | null {
  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const byExt = ALLOWED_TYPES[ext];
  if (!byExt) return null;
  const allowed = new Set(Object.values(ALLOWED_TYPES));
  return file.type && allowed.has(file.type) ? file.type : byExt;
}

export class UnsupportedAttachmentTypeError extends Error {
  constructor() {
    super(`Tipo de arquivo não aceito. Envie ${ATTACHMENT_TYPES_LABEL}.`);
  }
}

export interface PatientAttachment {
  id: string;
  patientId: string;
  storagePath: string;
  fileName: string;
  category: string;
  uploadedByName: string;
  createdAt: string;
}

interface AttachmentRow {
  id: string;
  patient_id: string;
  storage_path: string;
  file_name: string;
  category: string;
  created_at: string;
  uploader: { full_name: string } | null;
}

export async function listAttachmentsForPatient(patientId: string): Promise<PatientAttachment[]> {
  const { data, error } = await supabase
    .from('patient_attachments')
    .select('id, patient_id, storage_path, file_name, category, created_at, uploader:profiles!patient_attachments_uploaded_by_fkey(full_name)')
    .eq('patient_id', patientId)
    .order('created_at', { ascending: false });

  if (error) throw error;

  return (data as unknown as AttachmentRow[]).map(row => ({
    id: row.id,
    patientId: row.patient_id,
    storagePath: row.storage_path,
    fileName: row.file_name,
    category: row.category,
    uploadedByName: row.uploader?.full_name ?? 'Não informado',
    createdAt: row.created_at,
  }));
}

function sanitizeFileName(name: string): string {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9._-]+/g, '-');
}

export interface UploadAttachmentInput {
  clinicId: string;
  patientId: string;
  file: File;
  category: string;
  uploadedBy: string;
}

export async function uploadAttachment(input: UploadAttachmentInput): Promise<PatientAttachment> {
  const contentType = attachmentContentType(input.file);
  if (!contentType) throw new UnsupportedAttachmentTypeError();
  const storagePath = `${input.patientId}/${crypto.randomUUID()}-${sanitizeFileName(input.file.name)}`;

  const { error: uploadError } = await supabase.storage.from(BUCKET).upload(storagePath, input.file, { contentType });
  if (uploadError) throw uploadError;

  const { data, error } = await supabase
    .from('patient_attachments')
    .insert({
      clinic_id: input.clinicId,
      patient_id: input.patientId,
      storage_path: storagePath,
      file_name: cleanText(input.file.name, 255) || input.file.name,
      category: cleanText(input.category, 100) || 'Outro',
      uploaded_by: input.uploadedBy,
    })
    .select('id, patient_id, storage_path, file_name, category, created_at')
    .single();

  if (error) {
    // Metadados falharam depois do upload — remove o arquivo órfão para não
    // deixar um objeto no bucket sem registro nenhum apontando para ele.
    await supabase.storage.from(BUCKET).remove([storagePath]);
    throw error;
  }

  return {
    id: data.id,
    patientId: data.patient_id,
    storagePath: data.storage_path,
    fileName: data.file_name,
    category: data.category,
    uploadedByName: 'Você',
    createdAt: data.created_at,
  };
}

/** URL assinada válida por 1 minuto — bucket é privado, nunca uma URL pública direta. */
export async function getAttachmentDownloadUrl(storagePath: string): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(storagePath, 60);
  if (error) throw error;
  return data.signedUrl;
}

export async function deleteAttachment(id: string, storagePath: string): Promise<void> {
  const { error: storageError } = await supabase.storage.from(BUCKET).remove([storagePath]);
  if (storageError) throw storageError;

  const { error } = await supabase.from('patient_attachments').delete().eq('id', id);
  if (error) throw error;
}
