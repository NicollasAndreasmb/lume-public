/**
 * Arquivo: cnpj.ts
 *
 * Objetivo:
 * Consultar dados cadastrais públicos de uma empresa a partir do CNPJ —
 * usado no cadastro de clínica nova (ver src/views/NewClinicSetup.tsx) para
 * pré-preencher e validar, nunca para travar os dados da clínica.
 *
 * Responsabilidades:
 * - validar formato + checksum do CNPJ no cliente (feedback imediato, sem
 *   round-trip) — a fonte de verdade da validação continua sendo
 *   is_valid_cnpj() no banco (defesa em profundidade);
 * - chamar a Edge Function lookup-cnpj, que decide o provedor (BrasilAPI
 *   primário, ReceitaWS fallback), cacheia e nunca expõe chave nenhuma ao
 *   cliente.
 *
 * Principais funções:
 * - formatCnpj()
 * - isValidCnpj()
 * - lookupCnpj()
 *
 * Links:
 * - ver supabase/functions/lookup-cnpj (provedor, cache, normalização)
 * - ver supabase/migrations/20260912110000_create_clinics.sql (is_valid_cnpj no banco)
 * - ver src/views/NewClinicSetup.tsx (único consumidor)
 */

import { supabase } from '../lib/supabase';

export interface CnpjData {
  cnpj: string;
  legalName: string;
  tradeName: string;
  registrationStatus: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
  zip: string;
  phone: string;
  email: string;
  cnae: string;
  source: string;
}

/** Mesmo checksum mod-11 usado em is_valid_cnpj() (banco) e em lookup-cnpj
 * (Edge Function) — duplicado de propósito para feedback imediato no
 * formulário, sem esperar uma chamada de rede para dizer "CNPJ inválido". */
export function isValidCnpj(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  if (digits.length !== 14 || /^(\d)\1{13}$/.test(digits)) return false;

  const nums = digits.split('').map(Number);
  const calcCheck = (length: number, firstWeight: number) => {
    let sum = 0;
    let weight = firstWeight;
    for (let i = 0; i < length; i++) {
      sum += nums[i] * weight;
      weight = weight === 2 ? 9 : weight - 1;
    }
    const mod = sum % 11;
    return mod < 2 ? 0 : 11 - mod;
  };

  return calcCheck(12, 5) === nums[12] && calcCheck(13, 6) === nums[13];
}

export function formatCnpj(raw: string): string {
  const digits = raw.replace(/\D/g, '').slice(0, 14);
  return digits
    .replace(/^(\d{2})(\d)/, '$1.$2')
    .replace(/^(\d{2})\.(\d{3})(\d)/, '$1.$2.$3')
    .replace(/\.(\d{3})(\d)/, '.$1/$2')
    .replace(/(\d{4})(\d)/, '$1-$2');
}

/** setupToken: obrigatório na ferramenta de setup (sem sessão); omitido
 * quando quem consulta é um admin logado (Configurações) — a Edge Function
 * aceita um ou outro, ver supabase/functions/lookup-cnpj. */
export async function lookupCnpj(cnpj: string, setupToken?: string): Promise<CnpjData> {
  const { data, error } = await supabase.functions.invoke<CnpjData>('lookup-cnpj', {
    body: { cnpj: cnpj.replace(/\D/g, '') },
    headers: setupToken ? { 'x-setup-token': setupToken } : undefined,
  });

  if (error) {
    const status = (error as { context?: Response }).context?.status;
    if (status === 403) throw new Error('Sem permissão para consultar CNPJ — confira o token de setup.');
    throw new Error('Não foi possível consultar o CNPJ agora. Tente novamente em instantes.');
  }
  if (!data) throw new Error('CNPJ não encontrado na base pública consultada.');
  return data;
}
