import React, { useMemo, useState } from 'react';
import { Eye, EyeOff, Save, ScanSearch, ShieldCheck, Trash2 } from 'lucide-react';
import type { AISite, DataCategory, PermissionState, RiskLevel } from '../types/vault';
import { SAMPLE_SCAN_PROMPT, scanTextLocally, type ScanFinding } from '../lib/scanner';

interface ScannerViewProps {
  sites: AISite[];
  onSaveFindingsToSite: (
    target: { siteId?: string; newSiteName?: string; newSiteUrl?: string },
    items: {
      title: string;
      value: string;
      category: DataCategory;
      permission: PermissionState;
      riskLevel: RiskLevel;
    }[]
  ) => Promise<void>;
  onShowToast: (msg: string) => void;
}

export const ScannerView: React.FC<ScannerViewProps> = ({
  sites,
  onSaveFindingsToSite,
  onShowToast,
}) => {
  const [text, setText] = useState('');
  const [findings, setFindings] = useState<ScanFinding[] | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [revealValues, setRevealValues] = useState(false);

  const [targetSiteId, setTargetSiteId] = useState<string>(() => sites[0]?.id || '__new__');
  const [newSiteName, setNewSiteName] = useState('');
  const [newSiteUrl, setNewSiteUrl] = useState('');
  const [saving, setSaving] = useState(false);

  const activeSites = useMemo(() => sites.filter((s) => s.status !== 'deleted'), [sites]);

  const handleScan = () => {
    const detected = scanTextLocally(text);
    setFindings(detected);
    // Auto-select high and medium risk findings
    setSelectedIds(
      new Set(detected.filter((f) => f.riskLevel !== 'low').map((f) => f.id))
    );
  };

  const handleLoadSample = () => {
    setText(SAMPLE_SCAN_PROMPT);
    const detected = scanTextLocally(SAMPLE_SCAN_PROMPT);
    setFindings(detected);
    setSelectedIds(new Set(detected.map((f) => f.id)));
  };

  const handleClear = () => {
    setText('');
    setFindings(null);
    setSelectedIds(new Set());
  };

  const toggleFinding = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSaveSelected = async () => {
    if (!findings || selectedIds.size === 0) return;
    if (targetSiteId === '__new__' && !newSiteName.trim()) {
      onShowToast('Enter a site name to save these findings.');
      return;
    }

    const toSave = findings
      .filter((f) => selectedIds.has(f.id))
      .map((f) => ({
        title: `Detected ${f.ruleName}`,
        value: `Matched (${f.kind}): ${f.maskedMatch} — ${f.reason}`,
        category: f.suggestedCategory,
        permission: f.suggestedPermission,
        riskLevel: f.riskLevel,
      }));

    setSaving(true);
    try {
      await onSaveFindingsToSite(
        targetSiteId === '__new__'
          ? { newSiteName: newSiteName.trim(), newSiteUrl: newSiteUrl.trim() }
          : { siteId: targetSiteId },
        toSave
      );
      setNewSiteName('');
      setNewSiteUrl('');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 pb-4">
      <div className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight text-white">Quick Audit Scanner</h2>
        <p className="text-sm text-slate-400">
          Paste any prompt or chat before or after sending it. Uses local JavaScript rules to spot
          sensitive data—no AI, no network calls.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Input Column */}
        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-2xl bg-[#0D1526] border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="scan-input" className="text-sm font-semibold text-white">
                Prompt or chat text
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleLoadSample}
                  className="text-xs font-medium text-emerald-400 hover:text-emerald-300"
                >
                  Load sample
                </button>
                {text && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="text-xs text-slate-400 hover:text-rose-400 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    Clear
                  </button>
                )}
              </div>
            </div>

            <textarea
              id="scan-input"
              rows={8}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Paste text to check for emails, phone numbers, URLs, API keys, card numbers, IDs, or confidential keywords…"
              className="w-full rounded-xl bg-[#070D1A] border border-slate-700 p-3.5 text-sm font-mono text-white placeholder:text-slate-500 leading-relaxed"
            />

            <button
              type="button"
              onClick={handleScan}
              disabled={!text.trim()}
              className="w-full min-h-[48px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#070D1A] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
            >
              <ScanSearch className="w-4 h-4" />
              Scan Locally for Sensitive Data
            </button>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              Detects: emails, phone numbers, URLs, API keys (sk-, AIza, ghp_, AKIA, JWTs), Luhn-valid
              card numbers, SSN/PAN/12-digit IDs, and confidential keywords.
            </p>
          </div>
        </div>

        {/* Results Column */}
        <div className="lg:col-span-6 space-y-4">
          <div className="rounded-2xl bg-[#0D1526] border border-slate-800 p-4 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">
                Detected items{' '}
                {findings !== null && (
                  <span className="text-slate-400 font-normal tabular-nums">
                    ({findings.length})
                  </span>
                )}
              </h3>
              {findings && findings.length > 0 && (
                <button
                  type="button"
                  onClick={() => setRevealValues((prev) => !prev)}
                  className="text-xs text-slate-400 hover:text-white inline-flex items-center gap-1"
                >
                  {revealValues ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  {revealValues ? 'Mask' : 'Reveal'}
                </button>
              )}
            </div>

            {findings === null ? (
              <div className="py-10 text-center space-y-2">
                <ScanSearch className="w-7 h-7 text-slate-600 mx-auto" />
                <p className="text-xs text-slate-400">
                  Paste text and tap Scan to inspect what sensitive info would be exposed.
                </p>
              </div>
            ) : findings.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <ShieldCheck className="w-7 h-7 text-emerald-400 mx-auto" />
                <p className="text-sm font-medium text-emerald-300">No rule matches found</p>
                <p className="text-xs text-slate-400">
                  Still review names, private stories, or screenshots manually before sending.
                </p>
              </div>
            ) : (
              <>
                <div className="divide-y divide-slate-800/80 max-h-80 overflow-y-auto pr-1">
                  {findings.map((finding) => {
                    const checked = selectedIds.has(finding.id);
                    return (
                      <label
                        key={finding.id}
                        className="flex items-start gap-3 py-3 cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleFinding(finding.id)}
                          className="mt-1 h-4 w-4 accent-emerald-500 shrink-0"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-medium text-white truncate">
                              {finding.ruleName}
                            </span>
                            <span
                              className={`text-[11px] font-medium shrink-0 ${
                                finding.riskLevel === 'high'
                                  ? 'text-rose-400'
                                  : finding.riskLevel === 'medium'
                                    ? 'text-amber-400'
                                    : 'text-slate-400'
                              }`}
                            >
                              {finding.riskLevel.toUpperCase()}
                            </span>
                          </div>
                          <p className="text-xs font-mono text-slate-200 bg-[#070D1A] rounded-lg px-2.5 py-1.5 border border-slate-800 truncate">
                            {revealValues ? finding.rawMatch : finding.maskedMatch}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            {finding.suggestedCategory} · Saved as{' '}
                            <span className="text-slate-300">
                              {finding.suggestedPermission === 'clear_delete'
                                ? 'Clear/Delete'
                                : finding.suggestedPermission === 'restricted'
                                  ? 'Restricted'
                                  : 'Allowed'}
                            </span>
                          </p>
                        </div>
                      </label>
                    );
                  })}
                </div>

                {/* Save to Vault Target */}
                <div className="pt-3 border-t border-slate-800 space-y-3">
                  <div className="space-y-1.5">
                    <label htmlFor="scan-target" className="block text-xs font-medium text-slate-300">
                      Save checked findings to site vault
                    </label>
                    <select
                      id="scan-target"
                      value={targetSiteId}
                      onChange={(e) => setTargetSiteId(e.target.value)}
                      className="w-full min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white"
                    >
                      {activeSites.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.domain})
                        </option>
                      ))}
                      <option value="__new__">+ New AI website…</option>
                    </select>
                  </div>

                  {targetSiteId === '__new__' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="text"
                        value={newSiteName}
                        onChange={(e) => setNewSiteName(e.target.value)}
                        placeholder="Site name (e.g. WriterAI)"
                        className="w-full min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white placeholder:text-slate-500"
                      />
                      <input
                        type="text"
                        value={newSiteUrl}
                        onChange={(e) => setNewSiteUrl(e.target.value)}
                        placeholder="https://writer.example.ai"
                        className="w-full min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm font-mono text-white placeholder:text-slate-500"
                      />
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={saving || selectedIds.size === 0}
                    onClick={handleSaveSelected}
                    className="w-full min-h-[46px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#070D1A] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-40 tabular-nums"
                  >
                    <Save className="w-4 h-4" />
                    {saving
                      ? 'Encrypting & saving…'
                      : `Save ${selectedIds.size} ${selectedIds.size === 1 ? 'Finding' : 'Findings'} to Vault`}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
