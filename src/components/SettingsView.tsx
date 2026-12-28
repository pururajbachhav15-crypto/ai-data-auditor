import React, { useRef, useState } from 'react';
import {
  CheckCircle2,
  Database,
  Download,
  KeyRound,
  Lock,
  ShieldCheck,
  Smartphone,
  Trash2,
  Upload,
} from 'lucide-react';
import type { DecryptedVault, VaultSettings } from '../types/vault';
import {
  CRYPTO_CONFIG,
  decryptEncryptedBackup,
  evaluatePassphraseStrength,
} from '../lib/crypto';
import { getStoredVaultBytes } from '../lib/storage';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { ConfirmDialog } from './ConfirmDialog';

interface SettingsViewProps {
  vault: DecryptedVault;
  iterations: number;
  onUpdateSettings: (settings: VaultSettings) => Promise<void>;
  onExportBackup: (backupPassphrase: string) => Promise<void>;
  onImportDecryptedBackup: (
    importedVault: DecryptedVault,
    mode: 'merge' | 'replace'
  ) => Promise<void>;
  onChangePassphrase: (currentPass: string, newPass: string) => Promise<string | null>;
  onToggleDemoData: (enable: boolean) => Promise<void>;
  onLockVault: () => void;
  onFullWipe: () => void;
  onShowToast: (msg: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  vault,
  iterations,
  onUpdateSettings,
  onExportBackup,
  onImportDecryptedBackup,
  onChangePassphrase,
  onToggleDemoData,
  onLockVault,
  onFullWipe,
  onShowToast,
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, install } = usePWAInstall();

  // Export backup
  const [exportPass, setExportPass] = useState('');
  const [exportConfirm, setExportConfirm] = useState('');
  const [exportError, setExportError] = useState<string | null>(null);
  const [exportBusy, setExportBusy] = useState(false);

  // Import backup
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [importFileText, setImportFileText] = useState<string | null>(null);
  const [importFileName, setImportFileName] = useState('');
  const [importPass, setImportPass] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importBusy, setImportBusy] = useState(false);
  const [previewBackup, setPreviewBackup] = useState<{
    vault: DecryptedVault;
    exportedAt: string;
  } | null>(null);

  // Passphrase change
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');
  const [newPassConfirm, setNewPassConfirm] = useState('');
  const [passError, setPassError] = useState<string | null>(null);
  const [passBusy, setPassBusy] = useState(false);

  // Confirm full wipe
  const [wipeConfirmOpen, setWipeConfirmOpen] = useState(false);

  const storageBytes = getStoredVaultBytes();
  const newPassStrength = evaluatePassphraseStrength(newPass);

  const handleExport = async (e: React.FormEvent) => {
    e.preventDefault();
    setExportError(null);
    if (exportPass.length < 8) {
      setExportError('Use at least 8 characters to protect your backup file.');
      return;
    }
    if (exportPass !== exportConfirm) {
      setExportError('Backup passphrases do not match.');
      return;
    }
    setExportBusy(true);
    try {
      await onExportBackup(exportPass);
      setExportPass('');
      setExportConfirm('');
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExportBusy(false);
    }
  };

  const handleImportFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setPreviewBackup(null);
    setImportFileName(file.name);
    try {
      const content = await file.text();
      setImportFileText(content);
    } catch {
      setImportError('Could not read the selected file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleDecryptBackupPreview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importFileText || !importPass) return;
    setImportError(null);
    setImportBusy(true);
    try {
      const result = await decryptEncryptedBackup(importPass, importFileText);
      setPreviewBackup(result);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Failed to decrypt backup.');
    } finally {
      setImportBusy(false);
    }
  };

  const handleApplyImport = async (mode: 'merge' | 'replace') => {
    if (!previewBackup) return;
    setImportBusy(true);
    try {
      await onImportDecryptedBackup(previewBackup.vault, mode);
      setPreviewBackup(null);
      setImportFileText(null);
      setImportFileName('');
      setImportPass('');
      onShowToast(
        mode === 'replace'
          ? 'Vault replaced from encrypted backup.'
          : 'Backup records merged into your encrypted vault.'
      );
    } finally {
      setImportBusy(false);
    }
  };

  const handleChangePass = async (e: React.FormEvent) => {
    e.preventDefault();
    setPassError(null);
    if (!curPass) {
      setPassError('Enter your current master passphrase.');
      return;
    }
    if (newPass.length < 8) {
      setPassError('New passphrase must be at least 8 characters.');
      return;
    }
    if (newPass !== newPassConfirm) {
      setPassError('New passphrases do not match.');
      return;
    }
    setPassBusy(true);
    try {
      const err = await onChangePassphrase(curPass, newPass);
      if (err) {
        setPassError(err);
      } else {
        setCurPass('');
        setNewPass('');
        setNewPassConfirm('');
        onShowToast('Master passphrase updated and all vault records re-encrypted.');
      }
    } finally {
      setPassBusy(false);
    }
  };

  return (
    <div className="space-y-5 pb-6 max-w-4xl">
      <div className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight text-white">Settings & Backups</h2>
        <p className="text-sm text-slate-400">
          Manage vault security, encrypted exports, Android installation, and local storage.
        </p>
      </div>

      {/* Install PWA Card */}
      <section className="rounded-2xl bg-[#0D1526] border border-slate-800 p-4 sm:p-5 space-y-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5 text-emerald-400" />
          </div>
          <div className="space-y-1 flex-1">
            <h3 className="text-sm font-semibold text-white">Install on Home Screen (PWA)</h3>
            {isInstalled ? (
              <p className="text-xs text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                Already installed and running in standalone app mode.
              </p>
            ) : isInstallable ? (
              <p className="text-xs text-slate-400 leading-relaxed">
                Install AI Data Auditor on your Android or desktop device for quick offline launch
                with zero browser chrome.
              </p>
            ) : isIOS ? (
              <p className="text-xs text-slate-400 leading-relaxed">
                On iPhone/iPad Safari: tap the <strong>Share</strong> icon, then choose{' '}
                <strong>Add to Home Screen</strong>.
              </p>
            ) : isAndroid ? (
              <p className="text-xs text-slate-400 leading-relaxed">
                On Android Chrome: tap the <strong>⋮ menu</strong> (top-right), then choose{' '}
                <strong>Install app</strong> or <strong>Add to Home screen</strong>.
              </p>
            ) : (
              <p className="text-xs text-slate-400 leading-relaxed">
                Open your browser menu and select <strong>Install AI Data Auditor</strong> to launch
                it like a standalone offline app.
              </p>
            )}
          </div>
        </div>
        {!isInstalled && isInstallable && (
          <button
            type="button"
            onClick={install}
            className="min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#070D1A] text-sm font-semibold inline-flex items-center gap-2"
          >
            <Download className="w-4 h-4" />
            Install AI Data Auditor
          </button>
        )}
      </section>

      {/* Auto-Lock Preferences */}
      <section className="rounded-2xl bg-[#0D1526] border border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Lock className="w-4 h-4 text-emerald-400" />
            <h3 className="text-sm font-semibold text-white">Auto-Lock Security</h3>
          </div>
          <button
            type="button"
            onClick={onLockVault}
            className="min-h-[38px] px-3.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white"
          >
            Lock Now
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="autolock-min" className="block text-xs text-slate-400">
              Inactivity auto-lock
            </label>
            <select
              id="autolock-min"
              value={vault.settings.autoLockMinutes}
              onChange={(e) =>
                onUpdateSettings({
                  ...vault.settings,
                  autoLockMinutes: Number(e.target.value) as VaultSettings['autoLockMinutes'],
                })
              }
              className="w-full min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white"
            >
              <option value={1}>After 1 minute</option>
              <option value={5}>After 5 minutes</option>
              <option value={15}>After 15 minutes</option>
              <option value={30}>After 30 minutes</option>
              <option value={0}>Off (manual lock only)</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="tab-grace" className="block text-xs text-slate-400">
              When switching tabs or apps
            </label>
            <select
              id="tab-grace"
              value={
                vault.settings.lockOnTabSwitch
                  ? String(vault.settings.lockOnTabGraceSeconds)
                  : 'off'
              }
              onChange={(e) => {
                const v = e.target.value;
                if (v === 'off') {
                  onUpdateSettings({ ...vault.settings, lockOnTabSwitch: false });
                } else {
                  onUpdateSettings({
                    ...vault.settings,
                    lockOnTabSwitch: true,
                    lockOnTabGraceSeconds: Number(v) as VaultSettings['lockOnTabGraceSeconds'],
                  });
                }
              }}
              className="w-full min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white"
            >
              <option value="0">Lock immediately</option>
              <option value="15">Lock after 15 seconds</option>
              <option value="30">Lock after 30 seconds</option>
              <option value="off">Do not lock on tab switch</option>
            </select>
          </div>
        </div>
      </section>

      {/* Encrypted Backup Export & Import */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="rounded-2xl bg-[#0D1526] border border-slate-800 p-4 sm:p-5 space-y-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-white inline-flex items-center gap-2">
              <Download className="w-4 h-4 text-emerald-400" />
              Export Encrypted Backup (.enc)
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Creates a portable AES-256-GCM encrypted file with a fresh salt and IV.
            </p>
          </div>
          <form onSubmit={handleExport} className="space-y-3">
            <input
              type="password"
              value={exportPass}
              onChange={(e) => setExportPass(e.target.value)}
              placeholder="Backup passphrase (8+ chars)"
              autoComplete="new-password"
              className="w-full min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white placeholder:text-slate-500"
            />
            <input
              type="password"
              value={exportConfirm}
              onChange={(e) => setExportConfirm(e.target.value)}
              placeholder="Confirm backup passphrase"
              autoComplete="new-password"
              className="w-full min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white placeholder:text-slate-500"
            />
            {exportError && <p className="text-xs text-rose-400">{exportError}</p>}
            <button
              type="submit"
              disabled={exportBusy}
              className="w-full min-h-[44px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#070D1A] text-sm font-semibold disabled:opacity-50"
            >
              {exportBusy ? 'Encrypting backup…' : 'Download .enc Backup'}
            </button>
          </form>
          {vault.meta.lastBackupAt && (
            <p className="text-[11px] text-slate-500 tabular-nums">
              Last exported: {new Date(vault.meta.lastBackupAt).toLocaleString()}
            </p>
          )}
        </section>

        <section className="rounded-2xl bg-[#0D1526] border border-slate-800 p-4 sm:p-5 space-y-4">
          <div className="space-y-1">
            <h3 className="text-sm font-semibold text-white inline-flex items-center gap-2">
              <Upload className="w-4 h-4 text-emerald-400" />
              Import Encrypted Backup (.enc)
            </h3>
            <p className="text-xs text-slate-400 leading-relaxed">
              Decrypt and verify an exported vault file before merging or replacing.
            </p>
          </div>

          <input
            ref={importInputRef}
            type="file"
            accept=".enc,.json,application/json"
            onChange={handleImportFileSelect}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => importInputRef.current?.click()}
            className="w-full min-h-[44px] rounded-xl bg-[#070D1A] hover:bg-slate-800/80 border border-dashed border-slate-700 text-xs font-medium text-slate-200 px-3 truncate"
          >
            {importFileName || 'Choose .enc backup file'}
          </button>

          {importFileText && !previewBackup && (
            <form onSubmit={handleDecryptBackupPreview} className="space-y-3">
              <input
                type="password"
                value={importPass}
                onChange={(e) => setImportPass(e.target.value)}
                placeholder="Enter backup passphrase"
                className="w-full min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white placeholder:text-slate-500"
              />
              <button
                type="submit"
                disabled={importBusy || !importPass}
                className="w-full min-h-[44px] rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-white disabled:opacity-50"
              >
                {importBusy ? 'Verifying & decrypting…' : 'Verify & Preview Backup'}
              </button>
            </form>
          )}

          {importError && <p className="text-xs text-rose-400">{importError}</p>}

          {previewBackup && (
            <div className="rounded-xl bg-[#070D1A] border border-emerald-500/35 p-3.5 space-y-3">
              <div className="text-xs space-y-1">
                <p className="font-semibold text-emerald-300">Backup authenticated</p>
                <p className="text-slate-300 tabular-nums">
                  {previewBackup.vault.sites.length} sites · {previewBackup.vault.items.length} items
                </p>
                <p className="text-slate-500">
                  Exported {new Date(previewBackup.exportedAt).toLocaleString()}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={importBusy}
                  onClick={() => handleApplyImport('merge')}
                  className="min-h-[40px] rounded-lg bg-emerald-500 hover:bg-emerald-400 text-[#070D1A] text-xs font-semibold"
                >
                  Merge Records
                </button>
                <button
                  type="button"
                  disabled={importBusy}
                  onClick={() => handleApplyImport('replace')}
                  className="min-h-[40px] rounded-lg bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold"
                >
                  Replace Vault
                </button>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* Change Master Passphrase */}
      <section className="rounded-2xl bg-[#0D1526] border border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-white inline-flex items-center gap-2">
            <KeyRound className="w-4 h-4 text-emerald-400" />
            Change Master Passphrase
          </h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            Re-encrypts every site and record with a brand new random salt and fresh IVs.
          </p>
        </div>

        <form onSubmit={handleChangePass} className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="password"
            value={curPass}
            onChange={(e) => setCurPass(e.target.value)}
            placeholder="Current passphrase"
            autoComplete="current-password"
            className="min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white placeholder:text-slate-500"
          />
          <input
            type="password"
            value={newPass}
            onChange={(e) => setNewPass(e.target.value)}
            placeholder="New passphrase"
            autoComplete="new-password"
            className="min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white placeholder:text-slate-500"
          />
          <input
            type="password"
            value={newPassConfirm}
            onChange={(e) => setNewPassConfirm(e.target.value)}
            placeholder="Confirm new passphrase"
            autoComplete="new-password"
            className="min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white placeholder:text-slate-500"
          />
          <div className="sm:col-span-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-400">
              {newPass ? `Strength: ${newPassStrength.label} — ${newPassStrength.feedback}` : 'Choose a strong memorable phrase.'}
            </p>
            <button
              type="submit"
              disabled={passBusy}
              className="min-h-[44px] px-5 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-white shrink-0 disabled:opacity-50"
            >
              {passBusy ? 'Re-encrypting…' : 'Update Passphrase'}
            </button>
          </div>
          {passError && <p className="sm:col-span-3 text-xs text-rose-400">{passError}</p>}
        </form>
      </section>

      {/* Demo Data & Local Crypto Info */}
      <section className="rounded-2xl bg-[#0D1526] border border-slate-800 p-4 sm:p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <Database className="w-4 h-4 text-emerald-400 mt-0.5 shrink-0" />
            <div>
              <h3 className="text-sm font-semibold text-white">Sample Demo Data</h3>
              <p className="text-xs text-slate-400 mt-0.5">
                {vault.settings.demoDataActive
                  ? 'Sample AI apps and forgotten websites are currently loaded. Removing them keeps your own records.'
                  : 'Load realistic sample AI apps and forgotten sites to test the dashboard and scanner.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onToggleDemoData(!vault.settings.demoDataActive)}
            className="min-h-[42px] px-4 rounded-xl bg-[#111C32] hover:bg-[#172644] border border-slate-700 text-xs font-semibold text-white whitespace-nowrap shrink-0"
          >
            {vault.settings.demoDataActive ? 'Remove Demo Data' : 'Load Demo Data'}
          </button>
        </div>

        <div className="pt-4 border-t border-slate-800/80 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div>
            <span className="text-slate-400 block">Cipher</span>
            <span className="font-mono text-slate-200 mt-0.5 block">{CRYPTO_CONFIG.cipher}</span>
          </div>
          <div>
            <span className="text-slate-400 block">Key Derivation</span>
            <span className="font-mono text-slate-200 mt-0.5 block tabular-nums">
              PBKDF2 {Math.round(iterations / 1000)}k
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Salt / Record IV</span>
            <span className="font-mono text-slate-200 mt-0.5 block tabular-nums">
              {CRYPTO_CONFIG.saltBytes}B / {CRYPTO_CONFIG.ivBytes}B
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Vault Size</span>
            <span className="font-mono text-slate-200 mt-0.5 block tabular-nums">
              {(storageBytes / 1024).toFixed(1)} KB
            </span>
          </div>
        </div>

        <div className="flex items-start gap-2 text-[11px] text-slate-500">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
          <p className="leading-relaxed">
            Built exclusively with the browser&apos;s native Web Crypto API. Keys are non-extractable
            and live only in memory while unlocked. Every site log and item is encrypted separately
            with authenticated AAD record binding.
          </p>
        </div>
      </section>

      {/* Danger Zone: Full Confirmed Wipe */}
      <section className="rounded-2xl bg-rose-950/25 border border-rose-500/30 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-semibold text-rose-200">Full Vault Wipe</h3>
          <p className="text-xs text-rose-200/70 mt-0.5">
            Permanently erase all encrypted sites, items, and keys stored in this browser.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setWipeConfirmOpen(true)}
          className="min-h-[44px] px-4 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 shrink-0"
        >
          <Trash2 className="w-4 h-4" />
          Wipe All Data
        </button>
      </section>

      <ConfirmDialog
        open={wipeConfirmOpen}
        onClose={() => setWipeConfirmOpen(false)}
        onConfirm={onFullWipe}
        title="Permanently Wipe Vault?"
        description="This immediately clears all encrypted records from localStorage and locks the app. Exported .enc backups on your device will not be deleted."
        confirmLabel="Confirm Full Wipe"
        destructive
        requireTypeText="DELETE"
      />
    </div>
  );
};
