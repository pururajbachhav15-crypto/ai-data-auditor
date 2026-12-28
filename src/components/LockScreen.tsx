import React, { useState } from 'react';
import {
  AlertTriangle,
  Eye,
  EyeOff,
  Lock,
  ShieldCheck,
  ShieldAlert,
  Trash2,
  Upload,
} from 'lucide-react';
import { CRYPTO_CONFIG, evaluatePassphraseStrength } from '../lib/crypto';
import { ConfirmDialog } from './ConfirmDialog';

interface LockScreenProps {
  mode: 'setup' | 'unlock';
  integrityError: string | null;
  storedIterations?: number;
  storedSitesCount?: number;
  storedRecordsCount?: number;
  cryptoUnavailable: boolean;
  onSetup: (passphrase: string, loadDemo: boolean) => Promise<void>;
  onUnlock: (passphrase: string) => Promise<string | null>;
  onResetVault: () => void;
  onRestoreBackupFromLock?: (file: File, passphrase: string) => Promise<string | null>;
}

const STRENGTH_COLORS: Record<number, string> = {
  0: 'bg-rose-500',
  1: 'bg-rose-500',
  2: 'bg-amber-400',
  3: 'bg-emerald-500',
  4: 'bg-emerald-400',
};

export const LockScreen: React.FC<LockScreenProps> = ({
  mode,
  integrityError,
  storedIterations,
  storedSitesCount = 0,
  storedRecordsCount = 0,
  cryptoUnavailable,
  onSetup,
  onUnlock,
  onResetVault,
  onRestoreBackupFromLock,
}) => {
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loadDemo, setLoadDemo] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showResetConfirm, setShowResetConfirm] = useState(false);

  // Restore .enc backup right from lock/integrity screen
  const [showRestore, setShowRestore] = useState(false);
  const [backupFile, setBackupFile] = useState<File | null>(null);
  const [backupPass, setBackupPass] = useState('');
  const [restoreError, setRestoreError] = useState<string | null>(null);

  const strength = evaluatePassphraseStrength(passphrase);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (cryptoUnavailable) {
      setError('Native Web Crypto API is unavailable in this browser context.');
      return;
    }

    if (mode === 'setup') {
      if (passphrase.length < 8) {
        setError('Choose a passphrase with at least 8 characters.');
        return;
      }
      if (passphrase !== confirmPassphrase) {
        setError('Passphrases do not match.');
        return;
      }
      setBusy(true);
      try {
        await onSetup(passphrase, loadDemo);
        setPassphrase('');
        setConfirmPassphrase('');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to create encrypted vault.');
      } finally {
        setBusy(false);
      }
    } else {
      if (!passphrase) {
        setError('Enter your master passphrase to decrypt the vault.');
        return;
      }
      setBusy(true);
      try {
        const failure = await onUnlock(passphrase);
        if (failure) {
          setError(failure);
        } else {
          setPassphrase('');
        }
      } finally {
        setBusy(false);
      }
    }
  };

  const handleRestore = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!backupFile || !backupPass || !onRestoreBackupFromLock) return;
    setRestoreError(null);
    setBusy(true);
    try {
      const failure = await onRestoreBackupFromLock(backupFile, backupPass);
      if (failure) {
        setRestoreError(failure);
      } else {
        setBackupFile(null);
        setBackupPass('');
        setShowRestore(false);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[#070D1A] text-slate-100 flex flex-col justify-center px-4 py-8 sm:px-6">
      <div className="w-full max-w-md mx-auto space-y-6">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center space-y-3">
          <div className="w-16 h-16 rounded-2xl bg-[#0D1526] border border-slate-700/70 flex items-center justify-center shadow-lg">
            <ShieldCheck className="w-8 h-8 text-emerald-400" strokeWidth={2} />
          </div>
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              AI Data Auditor
            </h1>
            <p className="text-sm text-slate-400 max-w-sm mx-auto leading-relaxed">
              {mode === 'setup'
                ? 'Set up a master passphrase to lock your personal AI privacy vault on this device.'
                : 'Your vault is encrypted at rest. Enter your master passphrase to unlock in memory.'}
            </p>
          </div>
        </div>

        {/* Integrity / Tamper Error Alert */}
        {integrityError && (
          <div
            role="alert"
            className="rounded-2xl bg-rose-950/50 border border-rose-500/40 p-4 space-y-2"
          >
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="text-sm font-semibold text-rose-200">Vault Integrity Warning</p>
                <p className="text-xs text-rose-200/90 leading-relaxed">{integrityError}</p>
              </div>
            </div>
          </div>
        )}

        {/* Main Card */}
        <div className="rounded-3xl bg-[#0D1526] border border-slate-800 p-5 sm:p-6 shadow-xl space-y-5">
          {!showRestore ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="master-passphrase"
                  className="block text-xs font-medium text-slate-300"
                >
                  {mode === 'setup' ? 'Create Master Passphrase' : 'Master Passphrase'}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="master-passphrase"
                    type={showPass ? 'text' : 'password'}
                    value={passphrase}
                    onChange={(e) => {
                      setPassphrase(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder={mode === 'setup' ? 'e.g. cedar river 48 lantern!' : 'Enter passphrase'}
                    autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
                    className="w-full min-h-[48px] rounded-xl bg-[#070D1A] border border-slate-700 pl-10 pr-12 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((prev) => !prev)}
                    aria-label={showPass ? 'Hide passphrase' : 'Show passphrase'}
                    className="absolute right-1 top-1/2 -translate-y-1/2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-slate-400 hover:text-white"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {mode === 'setup' && (
                <>
                  {/* Strength Meter */}
                  <div className="space-y-1.5">
                    <div className="grid grid-cols-4 gap-1.5">
                      {[1, 2, 3, 4].map((level) => (
                        <div
                          key={level}
                          className={`h-1.5 rounded-full transition-colors ${
                            passphrase.length > 0 && Math.max(1, strength.score) >= level
                              ? STRENGTH_COLORS[strength.score]
                              : 'bg-slate-800'
                          }`}
                        />
                      ))}
                    </div>
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-400">{strength.feedback}</span>
                      {passphrase.length > 0 && (
                        <span className="font-medium text-slate-200 shrink-0 ml-2">
                          {strength.label}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="confirm-passphrase"
                      className="block text-xs font-medium text-slate-300"
                    >
                      Confirm Passphrase
                    </label>
                    <input
                      id="confirm-passphrase"
                      type={showPass ? 'text' : 'password'}
                      value={confirmPassphrase}
                      onChange={(e) => {
                        setConfirmPassphrase(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="Re-enter your passphrase"
                      autoComplete="new-password"
                      className="w-full min-h-[48px] rounded-xl bg-[#070D1A] border border-slate-700 px-3.5 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500 transition-colors"
                    />
                  </div>

                  {/* Unrecoverable Warning */}
                  <div className="rounded-xl bg-amber-950/35 border border-amber-500/30 p-3 flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                    <p className="text-xs text-amber-100/90 leading-relaxed">
                      <strong>No recovery available:</strong> Your passphrase is never stored or
                      sent anywhere. If forgotten, encrypted records cannot be recovered.
                    </p>
                  </div>

                  {/* Demo data checkbox */}
                  <label className="flex items-start gap-3 rounded-xl bg-[#0A1120] border border-slate-800/80 p-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={loadDemo}
                      onChange={(e) => setLoadDemo(e.target.checked)}
                      className="mt-0.5 h-4 w-4 rounded accent-emerald-500 shrink-0"
                    />
                    <span className="text-xs text-slate-300 leading-relaxed">
                      Start with sample AI apps and forgotten websites (removable anytime in Settings)
                    </span>
                  </label>
                </>
              )}

              {mode === 'unlock' && !integrityError && (
                <div className="flex items-center justify-between text-xs text-slate-400 pt-0.5 font-mono tabular-nums">
                  <span>
                    {storedSitesCount} sites · {storedRecordsCount} records
                  </span>
                  <span>
                    {Math.round((storedIterations || CRYPTO_CONFIG.defaultIterations) / 1000)}k PBKDF2
                  </span>
                </div>
              )}

              {error && (
                <p role="alert" className="text-xs text-rose-400 leading-relaxed">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={busy || cryptoUnavailable}
                className="w-full min-h-[48px] rounded-xl bg-emerald-500 hover:bg-emerald-400 active:scale-[0.99] text-[#070D1A] font-semibold text-sm transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {busy
                  ? mode === 'setup'
                    ? 'Encrypting vault…'
                    : 'Deriving key & decrypting…'
                  : mode === 'setup'
                    ? 'Create Encrypted Vault'
                    : 'Unlock Vault'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRestore} className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-semibold text-white">Restore Encrypted Backup</h2>
                <p className="text-xs text-slate-400 leading-relaxed">
                  Import an <span className="font-mono text-slate-300">.enc</span> backup file to
                  decrypt and replace local vault storage.
                </p>
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Backup File (.enc)</label>
                <input
                  type="file"
                  accept=".enc,.json,application/json"
                  onChange={(e) => setBackupFile(e.target.files?.[0] || null)}
                  className="w-full text-xs text-slate-300 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-medium file:bg-slate-800 file:text-white hover:file:bg-slate-700"
                />
              </div>
              <div className="space-y-1.5">
                <label className="block text-xs font-medium text-slate-300">Backup Passphrase</label>
                <input
                  type="password"
                  value={backupPass}
                  onChange={(e) => setBackupPass(e.target.value)}
                  placeholder="Enter passphrase used during export"
                  className="w-full min-h-[46px] rounded-xl bg-[#070D1A] border border-slate-700 px-3.5 text-sm text-white placeholder:text-slate-500"
                />
              </div>
              {restoreError && <p className="text-xs text-rose-400">{restoreError}</p>}
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setShowRestore(false);
                    setRestoreError(null);
                  }}
                  className="flex-1 min-h-[46px] rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-200"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={!backupFile || !backupPass || busy}
                  className="flex-1 min-h-[46px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#070D1A] text-sm font-semibold disabled:opacity-50"
                >
                  {busy ? 'Restoring…' : 'Restore Vault'}
                </button>
              </div>
            </form>
          )}

          {/* Secondary actions */}
          {!showRestore && (
            <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-xs">
              {onRestoreBackupFromLock && (
                <button
                  type="button"
                  onClick={() => setShowRestore(true)}
                  className="inline-flex items-center gap-1.5 py-2 text-slate-400 hover:text-emerald-400 transition-colors"
                >
                  <Upload className="w-3.5 h-3.5" />
                  Restore .enc backup
                </button>
              )}
              {mode === 'unlock' && (
                <button
                  type="button"
                  onClick={() => setShowResetConfirm(true)}
                  className="inline-flex items-center gap-1.5 py-2 text-slate-400 hover:text-rose-400 transition-colors"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Reset vault
                </button>
              )}
            </div>
          )}
        </div>

        {/* Crypto & Privacy Transparency Note */}
        <div className="text-center space-y-1.5 px-2">
          <p className="text-xs text-slate-400 leading-relaxed">
            Local-only security: encrypted with AES-256-GCM and PBKDF2-HMAC-SHA256 (320,000
            iterations, 32-byte salt, fresh 12-byte IV per record) via the browser&apos;s native
            Web Crypto API. Key stays in memory only.
          </p>
          <p className="text-[11px] text-slate-500 leading-relaxed">
            No built-in AI, no external API keys, and no background spying — sites are tracked only
            via your Quick-Add entries and optional bookmark imports.
          </p>
        </div>
      </div>

      <ConfirmDialog
        open={showResetConfirm}
        onClose={() => setShowResetConfirm(false)}
        onConfirm={onResetVault}
        title="Erase Encrypted Vault?"
        description="This permanently deletes your encrypted vault from this browser so you can start fresh with a new passphrase. Exported .enc backups are not affected."
        confirmLabel="Erase Everything"
        destructive
        requireTypeText="DELETE"
      />
    </div>
  );
};
