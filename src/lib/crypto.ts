import type {
  AISite,
  BackupEnvelope,
  DecryptedVault,
  EncryptedPayload,
  VaultEnvelope,
  VaultItem,
  VaultMeta,
  VaultSettings,
} from '../types/vault';

export const CRYPTO_CONFIG = {
  kdfName: 'PBKDF2' as const,
  kdfHash: 'SHA-256' as const,
  minIterations: 310_000,
  defaultIterations: 320_000,
  minSaltBytes: 16,
  saltBytes: 32,
  ivBytes: 12,
  // Display / envelope metadata label (never passed into crypto.subtle)
  cipher: 'AES-256-GCM' as const,
  // Exact Web Crypto API algorithm name for crypto.subtle
  subtleCipher: 'AES-GCM' as const,
  keyLengthBits: 256,
};

function isSupportedKdfName(name: unknown): boolean {
  return name === 'PBKDF2' || name === 'PBKDF2-HMAC-SHA256';
}

function isSupportedHashName(hash: unknown): boolean {
  return hash === 'SHA-256' || hash === 'SHA256';
}

function isSupportedCipherName(cipher: unknown): boolean {
  return cipher === 'AES-256-GCM' || cipher === 'AES-GCM';
}

const CANARY_TOKEN = 'AI_DATA_AUDITOR_KEY_CHECK_V1';
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

export type VaultErrorCode =
  | 'WEB_CRYPTO_UNAVAILABLE'
  | 'INVALID_PASSPHRASE'
  | 'INTEGRITY_ERROR'
  | 'INVALID_FORMAT'
  | 'INVALID_BACKUP_FORMAT';

export class VaultCryptoError extends Error {
  code: VaultErrorCode;

  constructor(code: VaultErrorCode, message: string) {
    super(message);
    this.name = 'VaultCryptoError';
    this.code = code;
  }
}

export function isWebCryptoAvailable(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.crypto !== 'undefined' &&
    typeof window.crypto.subtle !== 'undefined' &&
    typeof window.crypto.getRandomValues === 'function'
  );
}

function ensureCrypto(): SubtleCrypto {
  if (!isWebCryptoAvailable()) {
    throw new VaultCryptoError(
      'WEB_CRYPTO_UNAVAILABLE',
      'Native Web Crypto API is unavailable in this browser context. Use HTTPS or localhost.'
    );
  }
  return window.crypto.subtle;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  if (typeof b64 !== 'string' || b64.length === 0) {
    throw new VaultCryptoError('INVALID_FORMAT', 'Malformed base64 field inside encrypted envelope.');
  }
  try {
    const binary = atob(b64);
    const buffer = new ArrayBuffer(binary.length);
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    throw new VaultCryptoError('INVALID_FORMAT', 'Corrupted base64 encoding detected in vault envelope.');
  }
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return copy;
}

export interface PassphraseStrength {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too weak' | 'Weak' | 'Fair' | 'Strong' | 'Very strong';
  feedback: string;
}

export function evaluatePassphraseStrength(passphrase: string): PassphraseStrength {
  if (!passphrase || passphrase.length < 6) {
    return {
      score: 0,
      label: 'Too weak',
      feedback: 'Use at least 10 characters (a short memorable phrase works best).',
    };
  }
  let points = 0;
  if (passphrase.length >= 10) points += 1;
  if (passphrase.length >= 14) points += 1;
  if (/[a-z]/.test(passphrase) && /[A-Z]/.test(passphrase)) points += 1;
  if (/\d/.test(passphrase)) points += 1;
  if (/[^a-zA-Z0-9\s]/.test(passphrase)) points += 1;
  // Passphrase bonus for multi-word length
  if (passphrase.trim().split(/\s+/).length >= 3 && passphrase.length >= 16) {
    points = Math.max(points, 4);
  }
  // Penalize repeated simple patterns
  if (/^(.)\1+$/.test(passphrase) || /^(123456|password|qwerty)/i.test(passphrase)) {
    return {
      score: 1,
      label: 'Weak',
      feedback: 'Avoid common words or repeated characters.',
    };
  }

  if (points <= 1) {
    return { score: 1, label: 'Weak', feedback: 'Add more length, numbers, or symbols.' };
  }
  if (points === 2) {
    return { score: 2, label: 'Fair', feedback: 'Good start — adding 4+ characters makes it much stronger.' };
  }
  if (points === 3) {
    return { score: 3, label: 'Strong', feedback: 'Strong passphrase suitable for protecting your vault.' };
  }
  return { score: 4, label: 'Very strong', feedback: 'Excellent resistance against offline guessing.' };
}

export function generateSalt(length = CRYPTO_CONFIG.saltBytes): Uint8Array<ArrayBuffer> {
  if (length < CRYPTO_CONFIG.minSaltBytes) {
    throw new Error('Salt must be at least 16 bytes.');
  }
  const buffer = new ArrayBuffer(length);
  const salt = new Uint8Array(buffer);
  window.crypto.getRandomValues(salt);
  return salt;
}

export async function deriveVaultKey(
  passphrase: string,
  saltBytes: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const subtle = ensureCrypto();
  if (iterations < CRYPTO_CONFIG.minIterations) {
    throw new VaultCryptoError(
      'INVALID_FORMAT',
      `Refusing weak key derivation parameters (${iterations} iterations < ${CRYPTO_CONFIG.minIterations}).`
    );
  }
  if (saltBytes.byteLength < CRYPTO_CONFIG.minSaltBytes) {
    throw new VaultCryptoError(
      'INVALID_FORMAT',
      'Refusing vault envelope with insufficient salt length.'
    );
  }

  const keyMaterial = await subtle.importKey(
    'raw',
    toArrayBuffer(textEncoder.encode(passphrase)),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  // Key is non-extractable so it stays protected inside Web Crypto memory
  return subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(saltBytes),
      iterations,
      hash: 'SHA-256',
    },
    keyMaterial,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptJSON<T>(
  key: CryptoKey,
  value: T,
  aadContext: string
): Promise<EncryptedPayload> {
  const subtle = ensureCrypto();
  const ivBuffer = new ArrayBuffer(CRYPTO_CONFIG.ivBytes);
  const iv = new Uint8Array(ivBuffer);
  window.crypto.getRandomValues(iv);

  const plaintext = toArrayBuffer(textEncoder.encode(JSON.stringify(value)));
  const ciphertextBuffer = await subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: toArrayBuffer(textEncoder.encode(aadContext)),
      tagLength: 128,
    },
    key,
    plaintext
  );

  return {
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(ciphertextBuffer)),
  };
}

export async function decryptJSON<T>(
  key: CryptoKey,
  payload: EncryptedPayload,
  aadContext: string
): Promise<T> {
  const subtle = ensureCrypto();
  if (!payload || typeof payload.iv !== 'string' || typeof payload.ciphertext !== 'string') {
    throw new VaultCryptoError('INVALID_FORMAT', 'Encrypted record envelope is missing IV or ciphertext.');
  }

  const iv = base64ToBytes(payload.iv);
  if (iv.byteLength !== CRYPTO_CONFIG.ivBytes) {
    throw new VaultCryptoError(
      'INTEGRITY_ERROR',
      'Encrypted record has an unexpected IV length and may have been tampered with.'
    );
  }

  const ciphertext = base64ToBytes(payload.ciphertext);
  let decryptedBuffer: ArrayBuffer;
  try {
    decryptedBuffer = await subtle.decrypt(
      {
        name: 'AES-GCM',
        iv,
        additionalData: toArrayBuffer(textEncoder.encode(aadContext)),
        tagLength: 128,
      },
      key,
      ciphertext
    );
  } catch {
    throw new VaultCryptoError(
      'INTEGRITY_ERROR',
      'Authenticated decryption failed. Data may be corrupted or modified.'
    );
  }

  try {
    const json = textDecoder.decode(decryptedBuffer);
    return JSON.parse(json) as T;
  } catch {
    throw new VaultCryptoError(
      'INTEGRITY_ERROR',
      'Decrypted content failed JSON structure verification.'
    );
  }
}

export function validateVaultEnvelopeShape(raw: unknown): VaultEnvelope {
  if (!raw || typeof raw !== 'object') {
    throw new VaultCryptoError('INVALID_FORMAT', 'Stored vault is not a valid object.');
  }
  const env = raw as Partial<VaultEnvelope>;
  if (env.format !== 'ai-data-auditor-vault' || env.version !== 1) {
    throw new VaultCryptoError('INVALID_FORMAT', 'Unsupported or damaged vault envelope version.');
  }
  if (
    !isSupportedCipherName(env.cipher) ||
    !env.kdf ||
    !isSupportedKdfName(env.kdf.name) ||
    !isSupportedHashName(env.kdf.hash) ||
    typeof env.kdf.salt !== 'string' ||
    typeof env.kdf.iterations !== 'number'
  ) {
    throw new VaultCryptoError('INVALID_FORMAT', 'Vault cryptographic header is invalid or tampered with.');
  }
  if (env.kdf.iterations < CRYPTO_CONFIG.minIterations) {
    throw new VaultCryptoError(
      'INTEGRITY_ERROR',
      'Vault KDF iteration count is below the required security threshold.'
    );
  }
  const saltBytes = base64ToBytes(env.kdf.salt);
  if (saltBytes.byteLength < CRYPTO_CONFIG.minSaltBytes) {
    throw new VaultCryptoError('INTEGRITY_ERROR', 'Vault salt length is below 16 bytes.');
  }
  if (
    !env.canary ||
    !env.settings ||
    !env.meta ||
    !env.sites ||
    typeof env.sites !== 'object' ||
    !env.records ||
    typeof env.records !== 'object'
  ) {
    throw new VaultCryptoError('INVALID_FORMAT', 'Vault envelope is missing required encrypted sections.');
  }
  return env as VaultEnvelope;
}

export async function createEncryptedEnvelope(
  passphrase: string,
  vault: DecryptedVault
): Promise<{ envelope: VaultEnvelope; key: CryptoKey }> {
  const saltBytes = generateSalt(CRYPTO_CONFIG.saltBytes);
  const iterations = CRYPTO_CONFIG.defaultIterations;
  const key = await deriveVaultKey(passphrase, saltBytes, iterations);

  const canary = await encryptJSON(key, { token: CANARY_TOKEN }, 'canary');
  const sites: Record<string, EncryptedPayload> = {};
  for (const site of vault.sites) {
    sites[site.id] = await encryptJSON(key, site, `site:${site.id}`);
  }
  const records: Record<string, EncryptedPayload> = {};
  for (const item of vault.items) {
    records[item.id] = await encryptJSON(key, item, `item:${item.id}`);
  }
  const settings = await encryptJSON(key, vault.settings, 'settings');
  const meta = await encryptJSON(key, vault.meta, 'meta');

  const envelope: VaultEnvelope = {
    format: 'ai-data-auditor-vault',
    version: 1,
    kdf: {
      name: CRYPTO_CONFIG.kdfName,
      hash: CRYPTO_CONFIG.kdfHash,
      salt: bytesToBase64(saltBytes),
      iterations,
    },
    cipher: CRYPTO_CONFIG.cipher,
    canary,
    sites,
    records,
    settings,
    meta,
  };

  return { envelope, key };
}

export async function unlockEncryptedEnvelope(
  passphrase: string,
  rawEnvelope: unknown
): Promise<{ vault: DecryptedVault; key: CryptoKey; envelope: VaultEnvelope }> {
  const envelope = validateVaultEnvelopeShape(rawEnvelope);
  const saltBytes = base64ToBytes(envelope.kdf.salt);
  const key = await deriveVaultKey(passphrase, saltBytes, envelope.kdf.iterations);

  // First verify key against canary
  try {
    const check = await decryptJSON<{ token: string }>(key, envelope.canary, 'canary');
    if (check.token !== CANARY_TOKEN) {
      throw new VaultCryptoError(
        'INTEGRITY_ERROR',
        'Vault verification token mismatch. Storage may have been altered.'
      );
    }
  } catch (err) {
    if (err instanceof VaultCryptoError && err.code === 'INTEGRITY_ERROR') {
      throw new VaultCryptoError(
        'INVALID_PASSPHRASE',
        'Incorrect passphrase or the vault header was modified.'
      );
    }
    throw err;
  }

  // Once canary passes, any subsequent decryption failure is a genuine integrity/tamper error!
  try {
    const settings = await decryptJSON<VaultSettings>(key, envelope.settings, 'settings');
    const meta = await decryptJSON<VaultMeta>(key, envelope.meta, 'meta');

    const sites: AISite[] = [];
    for (const [id, payload] of Object.entries(envelope.sites)) {
      const site = await decryptJSON<AISite>(key, payload, `site:${id}`);
      if (!site || site.id !== id) {
        throw new VaultCryptoError(
          'INTEGRITY_ERROR',
          `Site record "${id}" failed identity verification.`
        );
      }
      sites.push(site);
    }

    const items: VaultItem[] = [];
    for (const [id, payload] of Object.entries(envelope.records)) {
      const item = await decryptJSON<VaultItem>(key, payload, `item:${id}`);
      if (!item || item.id !== id) {
        throw new VaultCryptoError(
          'INTEGRITY_ERROR',
          `Vault item "${id}" failed identity verification.`
        );
      }
      items.push(item);
    }

    return {
      vault: { sites, items, settings, meta },
      key,
      envelope,
    };
  } catch (err) {
    if (err instanceof VaultCryptoError) {
      throw new VaultCryptoError(
        'INTEGRITY_ERROR',
        err.message || 'One or more encrypted records failed AES-GCM authentication.'
      );
    }
    throw new VaultCryptoError(
      'INTEGRITY_ERROR',
      'Vault integrity check failed while decrypting records.'
    );
  }
}

export async function reEncryptVaultRecords(
  key: CryptoKey,
  previousEnvelope: VaultEnvelope,
  vault: DecryptedVault,
  options?: {
    changedSiteIds?: string[];
    changedItemIds?: string[];
    removedSiteIds?: string[];
    removedItemIds?: string[];
    settingsChanged?: boolean;
    metaChanged?: boolean;
    reEncryptAll?: boolean;
  }
): Promise<VaultEnvelope> {
  const nextSites: Record<string, EncryptedPayload> = options?.reEncryptAll
    ? {}
    : { ...previousEnvelope.sites };
  const nextRecords: Record<string, EncryptedPayload> = options?.reEncryptAll
    ? {}
    : { ...previousEnvelope.records };

  if (options?.removedSiteIds) {
    for (const id of options.removedSiteIds) {
      delete nextSites[id];
    }
  }
  if (options?.removedItemIds) {
    for (const id of options.removedItemIds) {
      delete nextRecords[id];
    }
  }

  const changedSiteSet = new Set(options?.changedSiteIds ?? []);
  const changedItemSet = new Set(options?.changedItemIds ?? []);

  for (const site of vault.sites) {
    if (options?.reEncryptAll || changedSiteSet.has(site.id) || !nextSites[site.id]) {
      nextSites[site.id] = await encryptJSON(key, site, `site:${site.id}`);
    }
  }

  // Prune any orphaned site ciphertexts
  const liveSiteIds = new Set(vault.sites.map((s) => s.id));
  for (const id of Object.keys(nextSites)) {
    if (!liveSiteIds.has(id)) delete nextSites[id];
  }

  for (const item of vault.items) {
    if (options?.reEncryptAll || changedItemSet.has(item.id) || !nextRecords[item.id]) {
      nextRecords[item.id] = await encryptJSON(key, item, `item:${item.id}`);
    }
  }

  const liveItemIds = new Set(vault.items.map((i) => i.id));
  for (const id of Object.keys(nextRecords)) {
    if (!liveItemIds.has(id)) delete nextRecords[id];
  }

  const settings =
    options?.reEncryptAll || options?.settingsChanged !== false
      ? await encryptJSON(key, vault.settings, 'settings')
      : previousEnvelope.settings;

  const meta =
    options?.reEncryptAll || options?.metaChanged !== false
      ? await encryptJSON(key, vault.meta, 'meta')
      : previousEnvelope.meta;

  return {
    ...previousEnvelope,
    sites: nextSites,
    records: nextRecords,
    settings,
    meta,
  };
}

export async function verifyCurrentPassphrase(
  passphrase: string,
  envelope: VaultEnvelope
): Promise<boolean> {
  const validEnv = validateVaultEnvelopeShape(envelope);
  const saltBytes = base64ToBytes(validEnv.kdf.salt);
  const key = await deriveVaultKey(passphrase, saltBytes, validEnv.kdf.iterations);
  try {
    const check = await decryptJSON<{ token: string }>(key, validEnv.canary, 'canary');
    return check.token === CANARY_TOKEN;
  } catch {
    return false;
  }
}

export async function createEncryptedBackup(
  passphrase: string,
  vault: DecryptedVault
): Promise<BackupEnvelope> {
  const saltBytes = generateSalt(CRYPTO_CONFIG.saltBytes);
  const iterations = CRYPTO_CONFIG.defaultIterations;
  const backupKey = await deriveVaultKey(passphrase, saltBytes, iterations);
  const exportedAt = new Date().toISOString();

  const payload = await encryptJSON<DecryptedVault>(
    backupKey,
    vault,
    'ai-data-auditor-backup-v1'
  );

  return {
    format: 'ai-data-auditor-backup',
    version: 1,
    exportedAt,
    kdf: {
      name: CRYPTO_CONFIG.kdfName,
      hash: CRYPTO_CONFIG.kdfHash,
      salt: bytesToBase64(saltBytes),
      iterations,
    },
    cipher: CRYPTO_CONFIG.cipher,
    payload,
  };
}

export async function decryptEncryptedBackup(
  passphrase: string,
  rawJson: string
): Promise<{ vault: DecryptedVault; exportedAt: string }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    throw new VaultCryptoError(
      'INVALID_BACKUP_FORMAT',
      'The selected file is not valid JSON.'
    );
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new VaultCryptoError('INVALID_BACKUP_FORMAT', 'Invalid backup file structure.');
  }

  const env = parsed as Partial<BackupEnvelope>;
  if (
    env.format !== 'ai-data-auditor-backup' ||
    env.version !== 1 ||
    !isSupportedCipherName(env.cipher) ||
    !env.kdf ||
    !isSupportedKdfName(env.kdf.name) ||
    !isSupportedHashName(env.kdf.hash) ||
    typeof env.kdf.salt !== 'string' ||
    typeof env.kdf.iterations !== 'number' ||
    !env.payload
  ) {
    throw new VaultCryptoError(
      'INVALID_BACKUP_FORMAT',
      'This file is not a valid AI Data Auditor encrypted backup (.enc).'
    );
  }

  const saltBytes = base64ToBytes(env.kdf.salt);
  const backupKey = await deriveVaultKey(passphrase, saltBytes, env.kdf.iterations);

  try {
    const vault = await decryptJSON<DecryptedVault>(
      backupKey,
      env.payload,
      'ai-data-auditor-backup-v1'
    );
    if (!vault || !Array.isArray(vault.sites) || !Array.isArray(vault.items)) {
      throw new VaultCryptoError(
        'INTEGRITY_ERROR',
        'Decrypted backup contents are incomplete or damaged.'
      );
    }
    return {
      vault,
      exportedAt: typeof env.exportedAt === 'string' ? env.exportedAt : new Date().toISOString(),
    };
  } catch (err) {
    if (err instanceof VaultCryptoError && err.code === 'INVALID_BACKUP_FORMAT') {
      throw err;
    }
    throw new VaultCryptoError(
      'INTEGRITY_ERROR',
      'Backup authentication failed. Check your passphrase or confirm the file was not modified.'
    );
  }
}
