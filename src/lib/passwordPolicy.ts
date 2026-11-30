/**
 * Arquivo: passwordPolicy.ts
 *
 * Objetivo:
 * Validar no frontend a mesma política de senha aplicada pelo Supabase Auth,
 * para o usuário receber a mensagem antes de enviar (o servidor continua
 * sendo quem decide — esta checagem só evita uma ida e volta).
 *
 * Responsabilidades:
 * - exigir pelo menos 8 caracteres, uma letra e um dígito — o equivalente a
 *   minimum_password_length = 8 e password_requirements = "letters_digits"
 *   do GoTrue, que só conta letras ASCII (a-z, A-Z) como "letra".
 *
 * Principais exportações:
 * - PASSWORD_MIN_LENGTH
 * - passwordPolicyError()
 *
 * Links:
 * - ver supabase/config.toml ([auth] minimum_password_length / password_requirements)
 * - ver docs/DEPLOY-VERCEL.md (mesma política no projeto hospedado)
 * - usado por src/views/SetNewPassword.tsx
 */

export const PASSWORD_MIN_LENGTH = 8;

/** Mensagem de erro para a senha, ou null se ela atende a política. */
export function passwordPolicyError(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `A senha precisa ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`;
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'A senha precisa ter pelo menos uma letra (sem acento) e um número.';
  }
  return null;
}
