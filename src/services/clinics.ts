/**
 * Arquivo: clinics.ts
 *
 * Objetivo:
 * Ler e atualizar os dados da própria clínica (aba "Clínica" em
 * Configurações) e resolver o contexto público de /c/:slug — substitui
 * clinic.ts (que lia a antiga tabela singleton clinic_settings).
 *
 * Responsabilidades:
 * - ler a clínica do usuário logado (RLS restringe a 1 linha: a própria);
 * - atualizar campos editáveis pelo admin — inclusive os originados do
 *   CNPJ, mas nunca sobrescrevendo-os sozinho (ver refetchCnpjData(), que
 *   busca de novo e devolve os dados para o admin confirmar antes de salvar,
 *   nunca aplica automaticamente);
 * - resolver o nome/slug/status de uma clínica pelo slug, para a tela de
 *   login mostrar contexto de /c/:slug — dado público mínimo, sem CNPJ/
 *   endereço/contato (ver get_clinic_public_info() no banco).
 *
 * Principais funções:
 * - getMyClinic()
 * - updateMyClinic()
 * - refetchCnpjData()
 * - getClinicPublicInfo()
 *
 * Nota: slug e CNPJ são editáveis por admin (updateMyClinic) desde
 * 20260912190000_allow_clinic_slug_and_cnpj_edit.sql — o link muda quando o
 * slug muda (slug nunca é mecanismo de autorização, só contexto visual, ver
 * create_clinics.sql). Unicidade de slug/CNPJ é garantida pelo banco
 * (constraint), não por esta camada — updateMyClinic propaga o erro de
 * violação de unicidade para a UI tratar.
 *
 * Links:
 * - ver supabase/migrations/20260912110000_create_clinics.sql (tabela,
 *   RLS, get_clinic_public_info())
 * - ver supabase/migrations/20260912190000_allow_clinic_slug_and_cnpj_edit.sql
 * - ver src/services/cnpj.ts (lookupCnpj(), usada por refetchCnpjData())
 * - ver src/lib/sanitize.ts (isValidSlug/slugify, cleanText)
 * - ver src/views/Settings.tsx (aba "Clínica")
 * - ver src/App.tsx (resolve /c/:slug antes do login)
 */

import { supabase } from '../lib/supabase';
import { lookupCnpj, formatCnpj, type CnpjData } from './cnpj';
import { cleanText, cleanTextOrNull, isValidSlug } from '../lib/sanitize';

export interface Clinic {
  id: string;
  slug: string;
  cnpj: string;
  legalName: string;
  tradeName: string;
  registrationStatus: string;
  addressStreet: string;
  addressNumber: string;
  addressComplement: string;
  addressDistrict: string;
  addressCity: string;
  addressState: string;
  addressZip: string;
  phone: string;
  email: string;
  cnae: string;
  technicalResponsible: string;
  status: 'ativa' | 'inativa';
  cnpjFetchedAt: string | null;
}

interface ClinicRow {
  id: string;
  slug: string;
  cnpj: string;
  legal_name: string;
  trade_name: string | null;
  registration_status: string | null;
  address_street: string | null;
  address_number: string | null;
  address_complement: string | null;
  address_district: string | null;
  address_city: string | null;
  address_state: string | null;
  address_zip: string | null;
  phone: string | null;
  email: string | null;
  cnae: string | null;
  technical_responsible: string | null;
  status: 'ativa' | 'inativa';
  cnpj_fetched_at: string | null;
}

const CLINIC_SELECT =
  'id, slug, cnpj, legal_name, trade_name, registration_status, address_street, address_number, address_complement, address_district, address_city, address_state, address_zip, phone, email, cnae, technical_responsible, status, cnpj_fetched_at';

function mapClinicRow(row: ClinicRow): Clinic {
  return {
    id: row.id,
    slug: row.slug,
    cnpj: formatCnpj(row.cnpj),
    legalName: row.legal_name,
    tradeName: row.trade_name ?? '',
    registrationStatus: row.registration_status ?? '',
    addressStreet: row.address_street ?? '',
    addressNumber: row.address_number ?? '',
    addressComplement: row.address_complement ?? '',
    addressDistrict: row.address_district ?? '',
    addressCity: row.address_city ?? '',
    addressState: row.address_state ?? '',
    addressZip: row.address_zip ?? '',
    phone: row.phone ?? '',
    email: row.email ?? '',
    cnae: row.cnae ?? '',
    technicalResponsible: row.technical_responsible ?? '',
    status: row.status,
    cnpjFetchedAt: row.cnpj_fetched_at,
  };
}

export async function getMyClinic(clinicId: string): Promise<Clinic> {
  const { data, error } = await supabase.from('clinics').select(CLINIC_SELECT).eq('id', clinicId).single();
  if (error) throw error;
  return mapClinicRow(data as unknown as ClinicRow);
}

export interface UpdateClinicInput {
  slug: string;
  cnpj: string;
  legalName: string;
  tradeName: string;
  registrationStatus: string;
  addressStreet: string;
  addressNumber: string;
  addressComplement: string;
  addressDistrict: string;
  addressCity: string;
  addressState: string;
  addressZip: string;
  phone: string;
  email: string;
  cnae: string;
  technicalResponsible: string;
}

/** @throws Error com mensagem amigável se o slug ou CNPJ já pertencer a
 * outra clínica (unique_violation, código 23505 do Postgres) — a
 * unicidade real é garantida pelo banco (constraint), isto só traduz o
 * erro para algo que a UI possa mostrar diretamente. */
export async function updateMyClinic(clinicId: string, input: UpdateClinicInput): Promise<void> {
  const slug = input.slug.trim().toLowerCase();
  if (!isValidSlug(slug)) {
    throw new Error('Link inválido — use apenas letras minúsculas, números e hífen (ex.: clinica-exemplo).');
  }

  const cnpjDigits = input.cnpj.replace(/\D/g, '');

  const { error } = await supabase
    .from('clinics')
    .update({
      slug,
      cnpj: cnpjDigits,
      legal_name: cleanText(input.legalName, 200),
      trade_name: cleanTextOrNull(input.tradeName, 200),
      registration_status: cleanTextOrNull(input.registrationStatus, 100),
      address_street: cleanTextOrNull(input.addressStreet, 200),
      address_number: cleanTextOrNull(input.addressNumber, 20),
      address_complement: cleanTextOrNull(input.addressComplement, 100),
      address_district: cleanTextOrNull(input.addressDistrict, 100),
      address_city: cleanTextOrNull(input.addressCity, 100),
      address_state: cleanTextOrNull(input.addressState, 2),
      address_zip: cleanTextOrNull(input.addressZip, 9),
      phone: cleanTextOrNull(input.phone, 30),
      email: cleanTextOrNull(input.email, 200),
      cnae: cleanTextOrNull(input.cnae, 200),
      technical_responsible: cleanTextOrNull(input.technicalResponsible, 200),
    })
    .eq('id', clinicId);

  if (error) {
    if (error.code === '23505') {
      if (error.message.includes('slug')) throw new Error('Este link já está em uso por outra clínica.');
      if (error.message.includes('cnpj')) throw new Error('Este CNPJ já está cadastrado em outra clínica.');
      throw new Error('Já existe uma clínica com um destes dados.');
    }
    if (error.message.includes('is_valid_cnpj')) {
      throw new Error('CNPJ inválido — confira os dígitos informados.');
    }
    throw error;
  }
}

/**
 * Busca os dados públicos de CNPJ de novo (mesmo provedor de
 * src/services/cnpj.ts) para o admin comparar com o que já está salvo antes
 * de decidir sobrescrever — nunca aplica sozinho (ver seção "não
 * sobrescrever dado editado manualmente" do escopo de CNPJ).
 */
export async function refetchCnpjData(cnpj: string): Promise<CnpjData> {
  return lookupCnpj(cnpj);
}

export function applyCnpjDataToUpdateInput(current: UpdateClinicInput, cnpjData: CnpjData): UpdateClinicInput {
  return {
    ...current,
    legalName: cnpjData.legalName || current.legalName,
    tradeName: cnpjData.tradeName || current.tradeName,
    registrationStatus: cnpjData.registrationStatus || current.registrationStatus,
    addressStreet: cnpjData.street || current.addressStreet,
    addressNumber: cnpjData.number || current.addressNumber,
    addressComplement: cnpjData.complement || current.addressComplement,
    addressDistrict: cnpjData.district || current.addressDistrict,
    addressCity: cnpjData.city || current.addressCity,
    addressState: cnpjData.state || current.addressState,
    addressZip: cnpjData.zip || current.addressZip,
    phone: cnpjData.phone || current.phone,
    email: cnpjData.email || current.email,
    cnae: cnpjData.cnae || current.cnae,
  };
}

export interface CreateClinicInput extends CnpjData {
  adminEmail: string;
  adminFullName: string;
  setupToken: string;
}

export interface CreateClinicResult {
  clinicId: string;
  slug: string;
}

/**
 * Cria uma clínica nova e convida o primeiro admin dela — ferramenta
 * interna protegida por token de setup, chamada só por
 * src/views/NewClinicSetup.tsx (não por nenhuma tela do app autenticado).
 * Ver supabase/functions/create-clinic para a validação real do token.
 */
export async function createClinic(input: CreateClinicInput): Promise<CreateClinicResult> {
  const { setupToken, adminEmail, adminFullName, ...cnpjData } = input;

  const { data, error } = await supabase.functions.invoke<CreateClinicResult>('create-clinic', {
    headers: { 'x-setup-token': setupToken },
    body: {
      cnpj: cnpjData.cnpj,
      legalName: cnpjData.legalName,
      tradeName: cnpjData.tradeName,
      registrationStatus: cnpjData.registrationStatus,
      street: cnpjData.street,
      number: cnpjData.number,
      complement: cnpjData.complement,
      district: cnpjData.district,
      city: cnpjData.city,
      state: cnpjData.state,
      zip: cnpjData.zip,
      phone: cnpjData.phone,
      email: cnpjData.email,
      cnae: cnpjData.cnae,
      cnpjSource: cnpjData.source,
      adminEmail,
      adminFullName,
    },
  });

  if (error) throw new Error('Não foi possível criar a clínica. Confira o token de setup e tente novamente.');
  if (!data) throw new Error('Resposta inesperada ao criar a clínica.');
  return data;
}

export interface ClinicPublicInfo {
  name: string;
  tradeName: string;
  slug: string;
  status: string;
}

/** Dado público mínimo para a tela de login mostrar o contexto de
 * /c/:slug. NUNCA usar como mecanismo de autorização — só cosmético. */
export async function getClinicPublicInfo(slug: string): Promise<ClinicPublicInfo | null> {
  const { data, error } = await supabase.rpc('get_clinic_public_info', { p_slug: slug }).maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const row = data as { name: string; trade_name: string | null; slug: string; status: string };
  return { name: row.name, tradeName: row.trade_name ?? '', slug: row.slug, status: row.status };
}
