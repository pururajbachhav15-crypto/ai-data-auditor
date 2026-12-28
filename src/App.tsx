import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Download,
  Globe,
  LayoutDashboard,
  Lock,
  ScanSearch,
  Settings,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import type {
  AISite,
  AppTab,
  DataCategory,
  DecryptedVault,
  PermissionState,
  RiskLevel,
  SiteKind,
  VaultEnvelope,
  VaultItem,
  VaultSettings,
} from './types/vault';
import { buildChecklistForSite, DEFAULT_SETTINGS } from './types/vault';
import {
  createEncryptedBackup,
  createEncryptedEnvelope,
  decryptEncryptedBackup,
  isWebCryptoAvailable,
  reEncryptVaultRecords,
  unlockEncryptedEnvelope,
  VaultCryptoError,
  verifyCurrentPassphrase,
} from './lib/crypto';
import {
  clearStoredVault,
  loadVaultEnvelope,
  saveVaultEnvelope,
} from './lib/storage';
import { createDemoData } from './lib/demoData';
import {
  createId,
  downloadTextFile,
  extractDomain,
  isSiteForgotten,
  sanitizeHttpUrl,
} from './lib/healthScore';
import type { ParsedBookmarkEntry } from './lib/bookmarkParser';
import { usePWAInstall } from './hooks/usePWAInstall';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { LockScreen } from './components/LockScreen';
import { DashboardView } from './components/DashboardView';
import { TrackerView } from './components/TrackerView';
import { VaultDetailView } from './components/VaultDetailView';
import { TransferView } from './components/TransferView';
import { ScannerView } from './components/ScannerView';
import { SettingsView } from './components/SettingsView';

const NAV_ITEMS: { id: AppTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'dashboard', label: 'Audit', icon: LayoutDashboard },
  { id: 'tracker', label: 'Sites', icon: Globe },
  { id: 'transfer', label: 'Transfer', icon: ArrowLeftRight },
  { id: 'scanner', label: 'Scanner', icon: ScanSearch },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const cryptoAvailable = isWebCryptoAvailable();
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, install } = usePWAInstall();

  const [storedEnvelope, setStoredEnvelope] = useState<VaultEnvelope | null>(null);
  const [integrityError, setIntegrityError] = useState<string | null>(null);
  const [hasVault, setHasVault] = useState(false);

  // Key and decrypted vault stay strictly in memory only
  const [vaultKey, setVaultKey] = useState<CryptoKey | null>(null);
  const [vault, setVault] = useState<DecryptedVault | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [selectedSiteId, setSelectedSiteId] = useState<string | null>(null);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const inactivityTimerRef = useRef<number | null>(null);
  const hiddenGraceTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Load encrypted envelope metadata on boot
  useEffect(() => {
    const { envelope, error } = loadVaultEnvelope();
    if (error) {
      setHasVault(true);
      setStoredEnvelope(null);
      setIntegrityError(error);
    } else if (envelope) {
      setHasVault(true);
      setStoredEnvelope(envelope);
      setIntegrityError(null);
    } else {
      setHasVault(false);
      setStoredEnvelope(null);
      setIntegrityError(null);
    }
  }, []);

  const lockVault = useCallback(
    (reason?: string) => {
      if (inactivityTimerRef.current) {
        window.clearTimeout(inactivityTimerRef.current);
        inactivityTimerRef.current = null;
      }
      if (hiddenGraceTimerRef.current) {
        window.clearTimeout(hiddenGraceTimerRef.current);
        hiddenGraceTimerRef.current = null;
      }
      setVaultKey(null);
      setVault(null);
      setSelectedSiteId(null);
      setQuickAddOpen(false);
      if (reason) showToast(reason);
    },
    [showToast]
  );

  // Auto-lock on inactivity
  useEffect(() => {
    if (!vault || !vaultKey) return;
    const minutes = vault.settings.autoLockMinutes;
    if (!minutes || minutes <= 0) return;

    const resetTimer = () => {
      if (inactivityTimerRef.current) window.clearTimeout(inactivityTimerRef.current);
      inactivityTimerRef.current = window.setTimeout(() => {
        lockVault(`Vault auto-locked after ${minutes}m of inactivity.`);
      }, minutes * 60 * 1000);
    };

    const events = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
      if (inactivityTimerRef.current) window.clearTimeout(inactivityTimerRef.current);
    };
  }, [vault, vaultKey, lockVault]);

  // Auto-lock on tab switch / backgrounding
  useEffect(() => {
    if (!vault || !vaultKey || !vault.settings.lockOnTabSwitch) return;
    const graceMs = vault.settings.lockOnTabGraceSeconds * 1000;

    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (graceMs === 0) {
          lockVault('Vault locked on tab switch.');
        } else {
          if (hiddenGraceTimerRef.current) window.clearTimeout(hiddenGraceTimerRef.current);
          hiddenGraceTimerRef.current = window.setTimeout(() => {
            lockVault('Vault locked while app was in background.');
          }, graceMs);
        }
      } else if (hiddenGraceTimerRef.current) {
        window.clearTimeout(hiddenGraceTimerRef.current);
        hiddenGraceTimerRef.current = null;
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (hiddenGraceTimerRef.current) window.clearTimeout(hiddenGraceTimerRef.current);
    };
  }, [vault, vaultKey, lockVault]);

  // Persist encrypted mutation helper
  const persistVaultChange = useCallback(
    async (
      nextVault: DecryptedVault,
      options?: {
        changedSiteIds?: string[];
        changedItemIds?: string[];
        removedSiteIds?: string[];
        removedItemIds?: string[];
        settingsChanged?: boolean;
        reEncryptAll?: boolean;
      }
    ) => {
      if (!vaultKey || !storedEnvelope) return;
      const stampedVault: DecryptedVault = {
        ...nextVault,
        meta: {
          ...nextVault.meta,
          updatedAt: new Date().toISOString(),
        },
      };
      const updatedEnvelope = await reEncryptVaultRecords(vaultKey, storedEnvelope, stampedVault, {
        ...options,
        metaChanged: true,
      });
      saveVaultEnvelope(updatedEnvelope);
      setStoredEnvelope(updatedEnvelope);
      setVault(stampedVault);
    },
    [vaultKey, storedEnvelope]
  );

  // Setup new vault
  const handleSetup = async (passphrase: string, loadDemo: boolean) => {
    const now = new Date().toISOString();
    const demo = loadDemo ? createDemoData() : { sites: [], items: [] };
    const initialVault: DecryptedVault = {
      sites: demo.sites,
      items: demo.items,
      settings: {
        ...DEFAULT_SETTINGS,
        demoDataActive: loadDemo,
      },
      meta: {
        createdAt: now,
        updatedAt: now,
      },
    };
    const { envelope, key } = await createEncryptedEnvelope(passphrase, initialVault);
    saveVaultEnvelope(envelope);
    setStoredEnvelope(envelope);
    setHasVault(true);
    setIntegrityError(null);
    setVaultKey(key);
    setVault(initialVault);
    setActiveTab('dashboard');
    showToast('Encrypted vault created on this device.');
  };

  // Unlock existing vault
  const handleUnlock = async (passphrase: string): Promise<string | null> => {
    const { envelope: latestEnv, error: loadErr } = loadVaultEnvelope();
    if (loadErr || !latestEnv) {
      const msg = loadErr || 'No valid vault envelope found in localStorage.';
      setIntegrityError(msg);
      return msg;
    }
    try {
      const { vault: decrypted, key, envelope } = await unlockEncryptedEnvelope(
        passphrase,
        latestEnv
      );
      setStoredEnvelope(envelope);
      setIntegrityError(null);
      setVaultKey(key);
      setVault(decrypted);
      return null;
    } catch (err) {
      if (err instanceof VaultCryptoError) {
        if (err.code === 'INTEGRITY_ERROR' || err.code === 'INVALID_FORMAT') {
          setIntegrityError(err.message);
        }
        return err.message;
      }
      return 'Unable to unlock vault.';
    }
  };

  // Restore .enc backup right from lock screen
  const handleRestoreFromLock = async (file: File, passphrase: string): Promise<string | null> => {
    try {
      const raw = await file.text();
      const { vault: restored } = await decryptEncryptedBackup(passphrase, raw);
      const { envelope, key } = await createEncryptedEnvelope(passphrase, restored);
      saveVaultEnvelope(envelope);
      setStoredEnvelope(envelope);
      setHasVault(true);
      setIntegrityError(null);
      setVaultKey(key);
      setVault(restored);
      setActiveTab('dashboard');
      showToast('Vault restored from encrypted backup.');
      return null;
    } catch (err) {
      return err instanceof Error ? err.message : 'Failed to decrypt backup file.';
    }
  };

  // Full wipe
  const handleFullWipe = () => {
    clearStoredVault();
    setStoredEnvelope(null);
    setHasVault(false);
    setIntegrityError(null);
    setVaultKey(null);
    setVault(null);
    setSelectedSiteId(null);
    setActiveTab('dashboard');
    showToast('Encrypted vault permanently erased from this browser.');
  };

  // Site Actions
  const handleAddSite = async (siteInput: {
    name: string;
    url: string;
    kind: SiteKind;
    dateVisited: string;
    accountEmail: string;
    dataTypesShared: DataCategory[];
    notes: string;
    source: AISite['source'];
  }) => {
    if (!vault) return;
    const id = createId('site');
    const safeUrl = sanitizeHttpUrl(siteInput.url) || `https://${extractDomain(siteInput.name)}`;
    const newSite: AISite = {
      id,
      name: siteInput.name,
      url: safeUrl,
      domain: extractDomain(safeUrl),
      kind: siteInput.kind,
      dateVisited: siteInput.dateVisited || new Date().toISOString().slice(0, 10),
      lastReviewedAt: siteInput.dateVisited || new Date().toISOString().slice(0, 10),
      accountEmail: siteInput.accountEmail,
      dataTypesShared: siteInput.dataTypesShared,
      status: 'active',
      source: siteInput.source,
      notes: siteInput.notes,
      checklist: buildChecklistForSite(siteInput.name),
    };
    await persistVaultChange(
      { ...vault, sites: [newSite, ...vault.sites] },
      { changedSiteIds: [id], settingsChanged: false }
    );
    showToast(`Added ${newSite.name} to your encrypted vault.`);
  };

  const handleBulkImportSites = async (entries: ParsedBookmarkEntry[]): Promise<number> => {
    if (!vault) return 0;
    const existingDomains = new Set(vault.sites.map((s) => s.domain.toLowerCase()));
    const newSites: AISite[] = [];
    for (const entry of entries) {
      if (existingDomains.has(entry.domain.toLowerCase())) continue;
      existingDomains.add(entry.domain.toLowerCase());
      newSites.push({
        id: createId('site'),
        name: entry.title,
        url: entry.url,
        domain: entry.domain,
        kind: 'website',
        dateVisited: entry.dateVisited,
        lastReviewedAt: entry.dateVisited,
        accountEmail: '',
        dataTypesShared: ['Login/Email'],
        status: 'active',
        source: 'bookmark_import',
        notes: `Imported from bookmark/history (${entry.matchReason}). Review what data was shared.`,
        checklist: buildChecklistForSite(entry.title),
      });
    }
    if (newSites.length > 0) {
      await persistVaultChange(
        { ...vault, sites: [...newSites, ...vault.sites] },
        { changedSiteIds: newSites.map((s) => s.id), settingsChanged: false }
      );
    }
    return newSites.length;
  };

  const handleUpdateSite = async (updatedSite: AISite) => {
    if (!vault) return;
    await persistVaultChange(
      {
        ...vault,
        sites: vault.sites.map((s) => (s.id === updatedSite.id ? updatedSite : s)),
      },
      { changedSiteIds: [updatedSite.id], settingsChanged: false }
    );
  };

  const handleDeleteSite = async (siteId: string) => {
    if (!vault) return;
    const removedItems = vault.items.filter((i) => i.siteId === siteId).map((i) => i.id);
    await persistVaultChange(
      {
        ...vault,
        sites: vault.sites.filter((s) => s.id !== siteId),
        items: vault.items.filter((i) => i.siteId !== siteId),
      },
      { removedSiteIds: [siteId], removedItemIds: removedItems, settingsChanged: false }
    );
    showToast('Removed site and its items from vault.');
  };

  const handleMarkReviewed = async (siteId: string) => {
    if (!vault) return;
    const target = vault.sites.find((s) => s.id === siteId);
    if (!target) return;
    const today = new Date().toISOString().slice(0, 10);
    await handleUpdateSite({ ...target, lastReviewedAt: today });
    showToast(`Marked ${target.name} as reviewed today.`);
  };

  const handleMarkForDeletion = async (siteId: string) => {
    if (!vault) return;
    const target = vault.sites.find((s) => s.id === siteId);
    if (!target) return;
    await handleUpdateSite({
      ...target,
      status: 'needs_clearing',
      lastReviewedAt: new Date().toISOString().slice(0, 10),
    });
    showToast(`Flagged ${target.name} for clearing & deletion.`);
  };

  // Vault Item Actions
  const handleAddItem = async (input: {
    siteId: string;
    title: string;
    value: string;
    category: DataCategory;
    permission: PermissionState;
    riskLevel: RiskLevel;
  }) => {
    if (!vault) return;
    const now = new Date().toISOString();
    const id = createId('item');
    const newItem: VaultItem = {
      id,
      siteId: input.siteId,
      title: input.title,
      value: input.value,
      category: input.category,
      permission: input.permission,
      riskLevel: input.riskLevel,
      source: 'manual',
      createdAt: now,
      updatedAt: now,
    };
    const nextSites = vault.sites.map((s) =>
      s.id === input.siteId && !s.dataTypesShared.includes(input.category)
        ? { ...s, dataTypesShared: [...s.dataTypesShared, input.category] }
        : s
    );
    await persistVaultChange(
      { ...vault, sites: nextSites, items: [newItem, ...vault.items] },
      { changedItemIds: [id], changedSiteIds: [input.siteId], settingsChanged: false }
    );
    showToast('Item encrypted and saved.');
  };

  const handleUpdateItemPermission = async (itemId: string, permission: PermissionState) => {
    if (!vault) return;
    const target = vault.items.find((i) => i.id === itemId);
    if (!target) return;
    const updated: VaultItem = { ...target, permission, updatedAt: new Date().toISOString() };
    await persistVaultChange(
      { ...vault, items: vault.items.map((i) => (i.id === itemId ? updated : i)) },
      { changedItemIds: [itemId], settingsChanged: false }
    );
  };

  const handleDeleteItem = async (itemId: string) => {
    if (!vault) return;
    await persistVaultChange(
      { ...vault, items: vault.items.filter((i) => i.id !== itemId) },
      { removedItemIds: [itemId], settingsChanged: false }
    );
    showToast('Item removed from encrypted vault.');
  };

  // Save Scanner findings directly to a site's vault
  const handleSaveFindingsToSite = async (
    target: { siteId?: string; newSiteName?: string; newSiteUrl?: string },
    itemsToSave: {
      title: string;
      value: string;
      category: DataCategory;
      permission: PermissionState;
      riskLevel: RiskLevel;
    }[]
  ) => {
    if (!vault || itemsToSave.length === 0) return;
    const now = new Date().toISOString();
    const today = now.slice(0, 10);
    let nextSites = [...vault.sites];
    let siteId = target.siteId || '';
    const changedSiteIds: string[] = [];

    if (!siteId && target.newSiteName) {
      siteId = createId('site');
      const safeUrl =
        sanitizeHttpUrl(target.newSiteUrl || '') ||
        `https://${extractDomain(target.newSiteName)}`;
      const newSite: AISite = {
        id: siteId,
        name: target.newSiteName,
        url: safeUrl,
        domain: extractDomain(safeUrl),
        kind: 'website',
        dateVisited: today,
        lastReviewedAt: today,
        accountEmail: '',
        dataTypesShared: Array.from(new Set(itemsToSave.map((i) => i.category))),
        status: 'active',
        source: 'scanner',
        notes: 'Created from Quick Audit scanner.',
        checklist: buildChecklistForSite(target.newSiteName),
      };
      nextSites = [newSite, ...nextSites];
      changedSiteIds.push(siteId);
    }

    const createdItems: VaultItem[] = itemsToSave.map((entry) => ({
      id: createId('item'),
      siteId,
      title: entry.title,
      value: entry.value,
      category: entry.category,
      permission: entry.permission,
      riskLevel: entry.riskLevel,
      source: 'scanner',
      createdAt: now,
      updatedAt: now,
    }));

    await persistVaultChange(
      { ...vault, sites: nextSites, items: [...createdItems, ...vault.items] },
      {
        changedSiteIds,
        changedItemIds: createdItems.map((i) => i.id),
        settingsChanged: false,
      }
    );

    const siteName = nextSites.find((s) => s.id === siteId)?.name || 'site';
    showToast(`Saved ${createdItems.length} detected items to ${siteName}.`);
    setSelectedSiteId(siteId);
  };

  // Settings actions
  const handleUpdateSettings = async (settings: VaultSettings) => {
    if (!vault) return;
    await persistVaultChange({ ...vault, settings }, { settingsChanged: true });
  };

  const handleExportBackup = async (backupPassphrase: string) => {
    if (!vault) return;
    const backup = await createEncryptedBackup(backupPassphrase, vault);
    const dateStamp = new Date().toISOString().slice(0, 10);
    downloadTextFile(
      `ai-data-auditor-backup-${dateStamp}.enc`,
      JSON.stringify(backup, null, 2),
      'application/json'
    );
    await persistVaultChange(
      { ...vault, meta: { ...vault.meta, lastBackupAt: backup.exportedAt } },
      { settingsChanged: false }
    );
    showToast(`Exported ai-data-auditor-backup-${dateStamp}.enc`);
  };

  const handleImportDecryptedBackup = async (
    importedVault: DecryptedVault,
    mode: 'merge' | 'replace'
  ) => {
    if (!vault) return;
    if (mode === 'replace') {
      await persistVaultChange(importedVault, { reEncryptAll: true });
      return;
    }

    const existingSiteIds = new Set(vault.sites.map((s) => s.id));
    const existingItemIds = new Set(vault.items.map((i) => i.id));
    const mergedSites = [
      ...vault.sites,
      ...importedVault.sites.filter((s) => !existingSiteIds.has(s.id)),
    ];
    const mergedItems = [
      ...vault.items,
      ...importedVault.items.filter((i) => !existingItemIds.has(i.id)),
    ];
    await persistVaultChange(
      { ...vault, sites: mergedSites, items: mergedItems },
      { reEncryptAll: true }
    );
  };

  const handleChangePassphrase = async (
    currentPass: string,
    newPass: string
  ): Promise<string | null> => {
    if (!vault || !storedEnvelope) return 'Vault is locked.';
    const ok = await verifyCurrentPassphrase(currentPass, storedEnvelope);
    if (!ok) {
      return 'Current master passphrase is incorrect.';
    }
    const { envelope, key } = await createEncryptedEnvelope(newPass, vault);
    saveVaultEnvelope(envelope);
    setStoredEnvelope(envelope);
    setVaultKey(key);
    return null;
  };

  const handleToggleDemoData = async (enable: boolean) => {
    if (!vault) return;
    if (enable) {
      const demo = createDemoData();
      const liveSiteIds = new Set(vault.sites.map((s) => s.id));
      const liveItemIds = new Set(vault.items.map((i) => i.id));
      const nextSites = [...vault.sites, ...demo.sites.filter((s) => !liveSiteIds.has(s.id))];
      const nextItems = [...vault.items, ...demo.items.filter((i) => !liveItemIds.has(i.id))];
      await persistVaultChange(
        {
          ...vault,
          sites: nextSites,
          items: nextItems,
          settings: { ...vault.settings, demoDataActive: true },
        },
        {
          changedSiteIds: demo.sites.map((s) => s.id),
          changedItemIds: demo.items.map((i) => i.id),
          settingsChanged: true,
        }
      );
      showToast('Sample AI apps and forgotten sites added.');
    } else {
      const removedSiteIds = vault.sites.filter((s) => s.source === 'demo').map((s) => s.id);
      const removedItemIds = vault.items.filter((i) => i.source === 'demo').map((i) => i.id);
      await persistVaultChange(
        {
          ...vault,
          sites: vault.sites.filter((s) => s.source !== 'demo'),
          items: vault.items.filter((i) => i.source !== 'demo'),
          settings: { ...vault.settings, demoDataActive: false },
        },
        { removedSiteIds, removedItemIds, settingsChanged: true }
      );
      if (selectedSiteId && removedSiteIds.includes(selectedSiteId)) {
        setSelectedSiteId(null);
      }
      showToast('Demo data removed. Your own records remain untouched.');
    }
  };

  // Locked or First-Launch View
  if (!vault || !vaultKey) {
    return (
      <LockScreen
        mode={hasVault ? 'unlock' : 'setup'}
        integrityError={integrityError}
        storedIterations={storedEnvelope?.kdf.iterations}
        storedSitesCount={storedEnvelope ? Object.keys(storedEnvelope.sites).length : 0}
        storedRecordsCount={storedEnvelope ? Object.keys(storedEnvelope.records).length : 0}
        cryptoUnavailable={!cryptoAvailable}
        onSetup={handleSetup}
        onUnlock={handleUnlock}
        onResetVault={handleFullWipe}
        onRestoreBackupFromLock={handleRestoreFromLock}
      />
    );
  }

  const selectedSite = selectedSiteId
    ? vault.sites.find((s) => s.id === selectedSiteId) || null
    : null;
  const forgottenCount = vault.sites.filter((s) =>
    isSiteForgotten(s, vault.settings.forgottenThresholdDays)
  ).length;

  return (
    <div className="min-h-[100dvh] bg-[#070D1A] text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Side Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 lg:sticky lg:top-0 lg:h-[100dvh] bg-[#0A1120] border-r border-slate-800/90 px-4 py-5 justify-between">
        <div className="space-y-6">
          <div className="flex items-center gap-2.5 px-2">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 flex items-center justify-center shrink-0">
              <ShieldCheck className="w-5 h-5 text-emerald-400" />
            </div>
            <span className="text-base font-bold tracking-tight text-white whitespace-nowrap">
              AI Data Auditor
            </span>
          </div>

          <nav className="space-y-1" aria-label="Primary">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = !selectedSite && activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setSelectedSiteId(null);
                    setActiveTab(item.id);
                  }}
                  className={`w-full min-h-[44px] px-3.5 rounded-xl flex items-center justify-between text-sm font-medium transition-colors ${
                    isActive
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                  }`}
                >
                  <span className="inline-flex items-center gap-3">
                    <Icon className="w-[18px] h-[18px]" />
                    {item.label}
                  </span>
                  {item.id === 'dashboard' && forgottenCount > 0 && (
                    <span className="text-xs font-mono text-amber-400 tabular-nums">
                      {forgottenCount}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-2.5 pt-4 border-t border-slate-800/80">
          {!isInstalled && isInstallable && (
            <button
              type="button"
              onClick={install}
              className="w-full min-h-[42px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#070D1A] text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4" />
              Install App
            </button>
          )}
          <button
            type="button"
            onClick={() => lockVault('Vault locked.')}
            className="w-full min-h-[42px] px-3.5 rounded-xl bg-[#0D1526] hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-200 inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Lock className="w-3.5 h-3.5 text-emerald-400" />
            Lock Vault
          </button>
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Compact Mobile Top Header (52px) */}
        <header className="lg:hidden sticky top-0 z-30 h-[52px] pt-safe px-4 bg-[#070D1A]/90 backdrop-blur-md border-b border-slate-800/80 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0">
            <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
            <span className="text-base font-bold tracking-tight text-white whitespace-nowrap truncate">
              AI Data Auditor
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {!isInstalled && isInstallable && (
              <button
                type="button"
                onClick={install}
                aria-label="Install app"
                className="min-h-[38px] px-3 rounded-lg bg-emerald-500 text-[#070D1A] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Download className="w-3.5 h-3.5" />
                Install
              </button>
            )}
            <button
              type="button"
              onClick={() => lockVault('Vault locked.')}
              className="min-h-[38px] px-3 rounded-lg bg-[#0D1526] border border-slate-800 text-xs font-semibold text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Lock className="w-3.5 h-3.5 text-emerald-400" />
              Lock
            </button>
          </div>
        </header>

        {/* Scrollable Workspace */}
        <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-5 pb-24 lg:pb-10">
          {!isOnline && (
            <div className="mb-4 rounded-xl bg-amber-950/50 border border-amber-500/35 px-3.5 py-2.5 flex items-center gap-2 text-xs text-amber-200">
              <WifiOff className="w-4 h-4 text-amber-400 shrink-0" />
              <span>Offline mode — your local encrypted vault remains fully usable.</span>
            </div>
          )}

          {selectedSite ? (
            <VaultDetailView
              site={selectedSite}
              items={vault.items.filter((i) => i.siteId === selectedSite.id)}
              forgottenThresholdDays={vault.settings.forgottenThresholdDays}
              onBack={() => setSelectedSiteId(null)}
              onUpdateSite={handleUpdateSite}
              onDeleteSite={handleDeleteSite}
              onAddItem={handleAddItem}
              onUpdateItemPermission={handleUpdateItemPermission}
              onDeleteItem={handleDeleteItem}
            />
          ) : activeTab === 'dashboard' ? (
            <DashboardView
              sites={vault.sites}
              items={vault.items}
              forgottenThresholdDays={vault.settings.forgottenThresholdDays}
              onOpenSite={(id) => setSelectedSiteId(id)}
              onMarkReviewed={handleMarkReviewed}
              onMarkForDeletion={handleMarkForDeletion}
              onNavigateTab={(tab) => setActiveTab(tab)}
              onOpenQuickAdd={() => {
                setActiveTab('tracker');
                setQuickAddOpen(true);
              }}
            />
          ) : activeTab === 'tracker' ? (
            <TrackerView
              sites={vault.sites}
              items={vault.items}
              forgottenThresholdDays={vault.settings.forgottenThresholdDays}
              quickAddOpen={quickAddOpen}
              onSetQuickAddOpen={setQuickAddOpen}
              onAddSite={handleAddSite}
              onBulkImportSites={handleBulkImportSites}
              onOpenSite={(id) => setSelectedSiteId(id)}
              onShowToast={showToast}
            />
          ) : activeTab === 'transfer' ? (
            <TransferView
              sites={vault.sites}
              items={vault.items}
              onShowToast={showToast}
            />
          ) : activeTab === 'scanner' ? (
            <ScannerView
              sites={vault.sites}
              onSaveFindingsToSite={handleSaveFindingsToSite}
              onShowToast={showToast}
            />
          ) : (
            <SettingsView
              vault={vault}
              iterations={storedEnvelope?.kdf.iterations || 320000}
              onUpdateSettings={handleUpdateSettings}
              onExportBackup={handleExportBackup}
              onImportDecryptedBackup={handleImportDecryptedBackup}
              onChangePassphrase={handleChangePassphrase}
              onToggleDemoData={handleToggleDemoData}
              onLockVault={() => lockVault('Vault locked.')}
              onFullWipe={handleFullWipe}
              onShowToast={showToast}
            />
          )}
        </main>

        {/* Mobile Bottom Navigation Bar (60px height — combined with 52px header stays well under 15% cap) */}
        <nav
          aria-label="Mobile navigation"
          className="lg:hidden fixed bottom-0 left-0 right-0 z-40 h-[60px] pb-safe bg-[#0A1120]/95 backdrop-blur-md border-t border-slate-800/90 grid grid-cols-5 items-center"
        >
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = !selectedSite && activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSelectedSiteId(null);
                  setActiveTab(item.id);
                }}
                className={`h-full min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors relative ${
                  isActive ? 'text-emerald-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-[20px] h-[20px]" />
                <span className="text-[10px] font-medium tracking-tight leading-none">
                  {item.label}
                </span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* Inline Toast Feedback */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-[74px] lg:bottom-6 left-4 right-4 sm:left-auto sm:right-6 sm:max-w-sm z-50 rounded-xl bg-[#131F36] border border-emerald-500/35 px-4 py-3 text-xs font-medium text-white shadow-2xl fade-enter"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
