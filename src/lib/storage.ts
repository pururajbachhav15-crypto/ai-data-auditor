import type { VaultEnvelope } from '../types/vault';
import { validateVaultEnvelopeShape, VaultCryptoError } from './crypto';

export const VAULT_STORAGE_KEY = 'ai_data_auditor_vault_v1';

export function hasStoredVault(): boolean {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem(VAULT_STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

export function loadVaultEnvelope(): { envelope: VaultEnvelope | null; error: string | null } {
  try {
    const raw = window.localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) {
      return { envelope: null, error: null };
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      return {
        envelope: null,
        error: 'Stored encrypted vault JSON is corrupted. Restore from an encrypted backup (.enc) or reset the vault.',
      };
    }
    const envelope = validateVaultEnvelopeShape(parsed);
    return { envelope, error: null };
  } catch (err) {
    if (err instanceof VaultCryptoError) {
      return { envelope: null, error: err.message };
    }
    return { envelope: null, error: 'Unable to read encrypted vault from local storage.' };
  }
}

export function saveVaultEnvelope(envelope: VaultEnvelope): void {
  try {
    window.localStorage.setItem(VAULT_STORAGE_KEY, JSON.stringify(envelope));
  } catch {
    throw new Error('Could not save encrypted vault. Browser storage may be full or restricted.');
  }
}

export function clearStoredVault(): void {
  try {
    window.localStorage.removeItem(VAULT_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

export function getStoredVaultBytes(): number {
  try {
    const raw = window.localStorage.getItem(VAULT_STORAGE_KEY);
    if (!raw) return 0;
    return new Blob([raw]).size;
  } catch {
    return 0;
  }
}
