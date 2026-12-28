import React, { useMemo, useState } from 'react';
import { Check, Copy, Download, ShieldCheck } from 'lucide-react';
import type { AISite, VaultItem } from '../types/vault';
import { MAJOR_AI_PRESETS } from '../types/vault';
import { downloadTextFile } from '../lib/healthScore';

interface TransferViewProps {
  sites: AISite[];
  items: VaultItem[];
  onShowToast: (msg: string) => void;
}

export const TransferView: React.FC<TransferViewProps> = ({ sites, items, onShowToast }) => {
  const activeSites = useMemo(() => sites.filter((s) => s.status !== 'deleted'), [sites]);

  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>(() =>
    activeSites.slice(0, 2).map((s) => s.id)
  );
  const [targetName, setTargetName] = useState('Claude');
  const [format, setFormat] = useState<'markdown' | 'plain'>('markdown');
  const [includePrivacyFooter, setIncludePrivacyFooter] = useState(true);
  const [selectedItemIds, setSelectedItemIds] = useState<Set<string>>(() => {
    const allowed = items.filter((i) => i.permission === 'allowed').map((i) => i.id);
    return new Set(allowed);
  });
  const [copied, setCopied] = useState(false);

  const siteMap = useMemo(() => new Map(sites.map((s) => [s.id, s])), [sites]);

  // All items from selected source sites
  const sourceItems = useMemo(
    () => items.filter((item) => selectedSourceIds.includes(item.siteId)),
    [items, selectedSourceIds]
  );

  // ONLY "Allowed" items can be picked!
  const allowedSourceItems = useMemo(
    () => sourceItems.filter((item) => item.permission === 'allowed'),
    [sourceItems]
  );

  const excludedCount = sourceItems.length - allowedSourceItems.length;

  const chosenItems = useMemo(
    () => allowedSourceItems.filter((item) => selectedItemIds.has(item.id)),
    [allowedSourceItems, selectedItemIds]
  );

  const toggleSource = (siteId: string) => {
    setSelectedSourceIds((prev) =>
      prev.includes(siteId) ? prev.filter((id) => id !== siteId) : [...prev, siteId]
    );
  };

  const toggleItem = (itemId: string) => {
    setSelectedItemIds((prev) => {
      const next = new Set(prev);
      if (next.has(itemId)) next.delete(itemId);
      else next.add(itemId);
      return next;
    });
  };

  const selectAllAllowed = () => {
    setSelectedItemIds(new Set(allowedSourceItems.map((i) => i.id)));
  };

  const clearSelection = () => {
    setSelectedItemIds(new Set());
  };

  const targetOptions = useMemo(() => {
    const names = new Set<string>(MAJOR_AI_PRESETS.map((p) => p.name));
    activeSites.forEach((s) => names.add(s.name));
    return Array.from(names);
  }, [activeSites]);

  const generatedPack = useMemo(() => {
    const target = targetName.trim() || 'Target AI';
    const sourceLabels = selectedSourceIds
      .map((id) => siteMap.get(id)?.name)
      .filter(Boolean)
      .join(', ');
    const dateStr = new Date().toISOString().slice(0, 10);

    if (chosenItems.length === 0) {
      return 'Select at least one Allowed item above to generate your Context Transfer Pack.';
    }

    if (format === 'markdown') {
      const lines: string[] = [
        `# Context Transfer Pack for ${target}`,
        `Prepared: ${dateStr} | Sources: ${sourceLabels || 'None'}`,
        `Note: Only items explicitly marked "Allowed" were included.`,
        '',
        '## Approved Context',
      ];
      for (const item of chosenItems) {
        const src = siteMap.get(item.siteId)?.name || 'Saved Site';
        lines.push(`### ${item.title}`);
        lines.push(`- Category: ${item.category} (from ${src})`);
        if (item.value) {
          lines.push(`- Details: ${item.value}`);
        }
        lines.push('');
      }
      if (includePrivacyFooter) {
        lines.push('---');
        lines.push(
          'Privacy instruction: Use this context only for this conversation. Do not store it in long-term memory or training data.'
        );
      }
      return lines.join('\n');
    } else {
      const lines: string[] = [
        `CONTEXT TRANSFER PACK FOR ${target.toUpperCase()}`,
        `Prepared: ${dateStr}`,
        `Sources: ${sourceLabels || 'None'}`,
        `Filter: Allowed items only (${chosenItems.length} included)`,
        '----------------------------------------',
        '',
      ];
      chosenItems.forEach((item, idx) => {
        const src = siteMap.get(item.siteId)?.name || 'Saved Site';
        lines.push(`${idx + 1}. ${item.title} [${item.category} - from ${src}]`);
        if (item.value) {
          lines.push(`   ${item.value}`);
        }
        lines.push('');
      });
      if (includePrivacyFooter) {
        lines.push('----------------------------------------');
        lines.push(
          'Privacy note: Use this context only for the current session. Do not retain in memory or use for model training.'
        );
      }
      return lines.join('\n');
    }
  }, [chosenItems, format, includePrivacyFooter, selectedSourceIds, siteMap, targetName]);

  const handleCopy = async () => {
    if (chosenItems.length === 0) return;
    try {
      await navigator.clipboard.writeText(generatedPack);
      setCopied(true);
      onShowToast('Context Transfer Pack copied to clipboard.');
      setTimeout(() => setCopied(false), 2000);
    } catch {
      onShowToast('Clipboard blocked — use Download .txt instead.');
    }
  };

  const handleDownload = () => {
    if (chosenItems.length === 0) return;
    const slug = (targetName || 'ai-tool').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    downloadTextFile(`context-transfer-${slug}.txt`, generatedPack);
    onShowToast(`Downloaded context-transfer-${slug}.txt`);
  };

  return (
    <div className="space-y-6 pb-4">
      <div className="space-y-1">
        <h2 className="text-2xl font-bold tracking-tight text-white">Context Transfer Hub</h2>
        <p className="text-sm text-slate-400">
          Move only approved, &ldquo;Allowed&rdquo; details from one AI tool to another so you never
          start from zero.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Controls Column */}
        <div className="lg:col-span-6 space-y-5">
          {/* Source Selection */}
          <div className="rounded-2xl bg-[#0D1526] border border-slate-800 p-4 space-y-3">
            <h3 className="text-sm font-semibold text-white">1. Select source AI tool(s)</h3>
            {activeSites.length === 0 ? (
              <p className="text-xs text-slate-400">
                No active AI sites logged yet. Add one in the Sites tab first.
              </p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {activeSites.map((site) => {
                  const selected = selectedSourceIds.includes(site.id);
                  const allowedCount = items.filter(
                    (i) => i.siteId === site.id && i.permission === 'allowed'
                  ).length;
                  return (
                    <button
                      key={site.id}
                      type="button"
                      onClick={() => toggleSource(site.id)}
                      className={`min-h-[40px] px-3.5 rounded-xl text-xs font-medium transition-colors tabular-nums ${
                        selected
                          ? 'bg-emerald-500 text-[#070D1A] font-semibold'
                          : 'bg-[#070D1A] border border-slate-700 text-slate-300 hover:text-white'
                      }`}
                    >
                      {site.name} ({allowedCount})
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Target AI & Format */}
          <div className="rounded-2xl bg-[#0D1526] border border-slate-800 p-4 space-y-3.5">
            <h3 className="text-sm font-semibold text-white">2. Choose target AI tool & format</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="target-ai" className="block text-xs text-slate-400">
                  Target AI
                </label>
                <input
                  id="target-ai"
                  list="target-ai-list"
                  type="text"
                  value={targetName}
                  onChange={(e) => setTargetName(e.target.value)}
                  placeholder="e.g. Claude or Gemini"
                  className="w-full min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white"
                />
                <datalist id="target-ai-list">
                  {targetOptions.map((opt) => (
                    <option key={opt} value={opt} />
                  ))}
                </datalist>
              </div>
              <div className="space-y-1.5">
                <span className="block text-xs text-slate-400">Format</span>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#070D1A] border border-slate-800">
                  <button
                    type="button"
                    onClick={() => setFormat('markdown')}
                    className={`min-h-[34px] rounded-lg text-xs font-medium ${
                      format === 'markdown'
                        ? 'bg-emerald-500 text-[#070D1A] font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Markdown
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormat('plain')}
                    className={`min-h-[34px] rounded-lg text-xs font-medium ${
                      format === 'plain'
                        ? 'bg-emerald-500 text-[#070D1A] font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Plain Text
                  </button>
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={includePrivacyFooter}
                onChange={(e) => setIncludePrivacyFooter(e.target.checked)}
                className="accent-emerald-500"
              />
              Append privacy instruction (&ldquo;Do not store in training data&rdquo;)
            </label>
          </div>

          {/* Pick ONLY Allowed Items */}
          <div className="rounded-2xl bg-[#0D1526] border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">3. Pick Allowed items</h3>
              {allowedSourceItems.length > 0 && (
                <div className="flex items-center gap-2 text-xs">
                  <button
                    type="button"
                    onClick={selectAllAllowed}
                    className="text-emerald-400 hover:text-emerald-300 font-medium"
                  >
                    Select all
                  </button>
                  <span className="text-slate-600">·</span>
                  <button
                    type="button"
                    onClick={clearSelection}
                    className="text-slate-400 hover:text-slate-200"
                  >
                    None
                  </button>
                </div>
              )}
            </div>

            {excludedCount > 0 && (
              <div className="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-500/10 border border-emerald-500/20 rounded-xl px-3 py-2">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span className="tabular-nums">
                  {excludedCount} Restricted or Clear/Delete{' '}
                  {excludedCount === 1 ? 'item is' : 'items are'} automatically blocked from export.
                </span>
              </div>
            )}

            {allowedSourceItems.length === 0 ? (
              <p className="text-xs text-slate-400 py-3">
                No &ldquo;Allowed&rdquo; items found in the selected source tools. Mark safe items
                as Allowed inside a tool&apos;s vault to include them here.
              </p>
            ) : (
              <div className="divide-y divide-slate-800/80">
                {allowedSourceItems.map((item) => {
                  const src = siteMap.get(item.siteId)?.name || 'Unknown';
                  const checked = selectedItemIds.has(item.id);
                  return (
                    <label
                      key={item.id}
                      className="flex items-start gap-3 py-3 cursor-pointer group"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleItem(item.id)}
                        className="mt-1 h-4 w-4 accent-emerald-500 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-white group-hover:text-emerald-300 transition-colors">
                          {item.title}
                        </p>
                        <p className="text-xs text-slate-400 mt-0.5">
                          {src} · {item.category}
                        </p>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        {/* Preview Column */}
        <div className="lg:col-span-6">
          <div className="rounded-2xl bg-[#0D1526] border border-slate-800 p-4 space-y-4 lg:sticky lg:top-20">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-white">Context Transfer Pack Preview</h3>
              <span className="text-xs text-slate-400 tabular-nums">
                {chosenItems.length} selected
              </span>
            </div>

            <pre className="w-full max-h-[380px] overflow-auto rounded-xl bg-[#070D1A] border border-slate-800 p-4 text-xs font-mono text-slate-200 whitespace-pre-wrap leading-relaxed">
              {generatedPack}
            </pre>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={chosenItems.length === 0}
                onClick={handleCopy}
                className="min-h-[46px] rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#070D1A] text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                {copied ? 'Copied' : 'Copy Text'}
              </button>
              <button
                type="button"
                disabled={chosenItems.length === 0}
                onClick={handleDownload}
                className="min-h-[46px] rounded-xl bg-[#111C32] hover:bg-[#172644] border border-slate-700 text-slate-100 text-sm font-medium inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-40"
              >
                <Download className="w-4 h-4 text-emerald-400" />
                Download .txt
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
