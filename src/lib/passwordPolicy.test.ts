import { describe, expect, it } from 'vitest';
import { passwordPolicyError } from './passwordPolicy';

describe('passwordPolicyError', () => {
  it('aceita 8+ caracteres com letra e dígito', () => {
    expect(passwordPolicyError('senha123')).toBeNull();
    expect(passwordPolicyError('Abcdefg9')).toBeNull();
  });

  it('recusa senha curta', () => {
    expect(passwordPolicyError('abc1234')).toMatch(/8 caracteres/);
  });

  it('recusa senha sem dígito ou sem letra', () => {
    expect(passwordPolicyError('abcdefgh')).toMatch(/letra/);
    expect(passwordPolicyError('12345678')).toMatch(/letra/);
  });

  it('não conta letra acentuada como letra (mesma regra do GoTrue)', () => {
    expect(passwordPolicyError('ééééééé1')).toMatch(/letra/);
  });
});
