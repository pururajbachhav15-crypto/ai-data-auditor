import React, { useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  Clock,
  ExternalLink,
  Plus,
  Search,
  Upload,
} from 'lucide-react';
import type { AISite, DataCategory, SiteKind, VaultItem } from '../types/vault';
import { DATA_CATEGORIES, MAJOR_AI_PRESETS } from '../types/vault';
import {
  extractDomain,
  formatRelativeDays,
  getShortCode,
  isSiteForgotten,
  sanitizeHttpUrl,
} from '../lib/healthScore';
import {
  parseBookmarkOrHistoryFile,
  type ParsedBookmarkEntry,
} from '../lib/bookmarkParser';
import { ModalSheet } from './ModalSheet';

type TrackerFilter = 'all' | 'active' | 'forgotten' | 'needs_clearing' | 'deleted';

interface TrackerViewProps {
  sites: AISite[];
  items: VaultItem[];
  forgottenThresholdDays: number;
  quickAddOpen: boolean;
  onSetQuickAddOpen: (open: boolean) => void;
  onAddSite: (siteInput: {
    name: string;
    url: string;
    kind: SiteKind;
    dateVisited: string;
    accountEmail: string;
    dataTypesShared: DataCategory[];
    notes: string;
    source: AISite['source'];
  }) => Promise<void>;
  onBulkImportSites: (entries: ParsedBookmarkEntry[]) => Promise<number>;
  onOpenSite: (siteId: string) => void;
  onShowToast: (msg: string) => void;
}

const FILTER_TABS: { id: TrackerFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'active', label: 'Active' },
  { id: 'forgotten', label: 'Forgotten (30+ days)' },
  { id: 'needs_clearing', label: 'Needs Clearing' },
  { id: 'deleted', label: 'Deleted' },
];

export const TrackerView: React.FC<TrackerViewProps> = ({
  sites,
  items,
  forgottenThresholdDays,
  quickAddOpen,
  onSetQuickAddOpen,
  onAddSite,
  onBulkImportSites,
  onOpenSite,
  onShowToast,
}) => {
  const [filter, setFilter] = useState<TrackerFilter>('all');
  const [query, setQuery] = useState('');

  // Quick-Add Form State
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [kind, setKind] = useState<SiteKind>('website');
  const [dateVisited, setDateVisited] = useState(() => new Date().toISOString().slice(0, 10));
  const [accountEmail, setAccountEmail] = useState('');
  const [sharedTypes, setSharedTypes] = useState<DataCategory[]>(['Personal Details']);
  const [notes, setNotes] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Bookmark Importer State
  const [importOpen, setImportOpen] = useState(false);
  const [parsedEntries, setParsedEntries] = useState<ParsedBookmarkEntry[]>([]);
  const [selectedImportIds, setSelectedImportIds] = useState<Set<string>>(new Set());
  const [onlyAISites, setOnlyAISites] = useState(true);
  const [importFilename, setImportFilename] = useState('');
  const [importError, setImportError] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const counts = useMemo(() => {
    const active = sites.filter((s) => s.status === 'active').length;
    const forgotten = sites.filter((s) => isSiteForgotten(s, forgottenThresholdDays)).length;
    const needsClearing = sites.filter((s) => s.status === 'needs_clearing').length;
    const deleted = sites.filter((s) => s.status === 'deleted').length;
    return { all: sites.length, active, forgotten, needs_clearing: needsClearing, deleted };
  }, [sites, forgottenThresholdDays]);

  const filteredSites = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sites.filter((site) => {
      if (filter === 'active' && site.status !== 'active') return false;
      if (filter === 'forgotten' && !isSiteForgotten(site, forgottenThresholdDays)) return false;
      if (filter === 'needs_clearing' && site.status !== 'needs_clearing') return false;
      if (filter === 'deleted' && site.status !== 'deleted') return false;
      if (!q) return true;
      return (
        site.name.toLowerCase().includes(q) ||
        site.domain.toLowerCase().includes(q) ||
        site.accountEmail.toLowerCase().includes(q) ||
        site.notes.toLowerCase().includes(q)
      );
    });
  }, [sites, filter, query, forgottenThresholdDays]);

  const resetQuickAdd = () => {
    setName('');
    setUrl('');
    setKind('website');
    setDateVisited(new Date().toISOString().slice(0, 10));
    setAccountEmail('');
    setSharedTypes(['Personal Details']);
    setNotes('');
    setFormError(null);
  };

  const applyPreset = (presetName: string) => {
    const preset = MAJOR_AI_PRESETS.find((p) => p.name === presetName);
    if (!preset) return;
    setName(preset.name);
    setUrl(preset.url);
    setKind(preset.kind);
    setFormError(null);
  };

  const toggleSharedType = (cat: DataCategory) => {
    setSharedTypes((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat]
    );
  };

  const handleSaveSite = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim()) {
      setFormError('Enter an app or website name.');
      return;
    }
    const safeUrl = url.trim() ? sanitizeHttpUrl(url) : '';
    if (url.trim() && !safeUrl) {
      setFormError('Enter a valid http:// or https:// website URL.');
      return;
    }
    setSaving(true);
    try {
      await onAddSite({
        name: name.trim(),
        url: safeUrl || `https://${extractDomain(name)}`,
        kind,
        dateVisited,
        accountEmail: accountEmail.trim(),
        dataTypesShared: sharedTypes,
        notes: notes.trim(),
        source: 'quick_add',
      });
      resetQuickAdd();
      onSetQuickAddOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Unable to save site.');
    } finally {
      setSaving(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImportError(null);
    setImportFilename(file.name);
    try {
      if (file.size > 5 * 1024 * 1024) {
        setImportError('File is too large (max 5 MB).');
        return;
      }
      const text = await file.text();
      const parsed = parseBookmarkOrHistoryFile(text, file.name);
      if (parsed.length === 0) {
        setParsedEntries([]);
        setSelectedImportIds(new Set());
        setImportError('No valid web URLs were found in this file.');
        return;
      }
      setParsedEntries(parsed);
      const aiIds = parsed.filter((p) => p.isLikelyAI).map((p) => p.id);
      setSelectedImportIds(new Set(aiIds));
      setOnlyAISites(aiIds.length > 0);
    } catch {
      setImportError('Could not read the selected file.');
    } finally {
      e.target.value = '';
    }
  };

  const visibleImportEntries = onlyAISites
    ? parsedEntries.filter((p) => p.isLikelyAI)
    : parsedEntries;

  const existingDomains = useMemo(
    () => new Set(sites.map((s) => s.domain.toLowerCase())),
    [sites]
  );

  const toggleImportId = (id: string) => {
    setSelectedImportIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleConfirmImport = async () => {
    const chosen = parsedEntries.filter(
      (entry) => selectedImportIds.has(entry.id) && !existingDomains.has(entry.domain.toLowerCase())
    );
    if (chosen.length === 0) {
      onShowToast('All selected sites are already in your vault.');
      return;
    }
    setImporting(true);
    try {
      const added = await onBulkImportSites(chosen);
      onShowToast(`Imported ${added} AI ${added === 1 ? 'site' : 'sites'} into your encrypted vault.`);
      setImportOpen(false);
      setParsedEntries([]);
      setSelectedImportIds(new Set());
      setImportFilename('');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-5 pb-4">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold tracking-tight text-white">AI Sites & Apps Hub</h2>
          <p className="text-sm text-slate-400">
            Log every AI app or one-off website so nothing gets forgotten.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="min-h-[44px] px-4 rounded-xl bg-[#111C32] hover:bg-[#172644] border border-slate-700/70 text-sm font-medium text-slate-100 inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Upload className="w-4 h-4 text-emerald-400" />
            Import Bookmarks
          </button>
          <button
            type="button"
            onClick={() => onSetQuickAddOpen(true)}
            className="min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#070D1A] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} />
            Quick Add
          </button>
        </div>
      </div>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search AI tools, domains, or login emails…"
          className="w-full min-h-[46px] rounded-xl bg-[#0D1526] border border-slate-800 pl-10 pr-4 text-sm text-white placeholder:text-slate-500 focus:border-emerald-500"
        />
      </div>

      {/* Interactive Filter Tabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {FILTER_TABS.map((tab) => {
          const active = filter === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilter(tab.id)}
              className={`min-h-[40px] px-3.5 rounded-xl text-xs font-medium whitespace-nowrap shrink-0 transition-colors tabular-nums ${
                active
                  ? 'bg-emerald-500 text-[#070D1A] font-semibold'
                  : 'bg-[#0D1526] border border-slate-800 text-slate-300 hover:text-white hover:border-slate-700'
              }`}
            >
              {tab.label} ({counts[tab.id]})
            </button>
          );
        })}
      </div>

      {/* Site List */}
      <div className="rounded-2xl bg-[#0D1526] border border-slate-800 overflow-hidden divide-y divide-slate-800/80">
        {filteredSites.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <p className="text-sm font-medium text-slate-200">No matching AI sites found</p>
            <p className="text-xs text-slate-400">
              Try changing your filter or log a new website with Quick Add.
            </p>
          </div>
        ) : (
          filteredSites.map((site) => {
            const siteItems = items.filter((i) => i.siteId === site.id);
            const forgotten = isSiteForgotten(site, forgottenThresholdDays);
            return (
              <div
                key={site.id}
                className="flex items-center gap-3 px-4 py-3.5 hover:bg-[#111C32] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => onOpenSite(site.id)}
                  className="flex items-center gap-3.5 flex-1 min-w-0 text-left min-h-[48px]"
                >
                  <div
                    className={`w-10 h-10 rounded-xl flex items-center justify-center text-xs font-bold font-mono shrink-0 ${
                      site.status === 'deleted'
                        ? 'bg-slate-800/60 text-slate-500'
                        : forgotten || site.status === 'needs_clearing'
                          ? 'bg-amber-500/15 text-amber-300'
                          : 'bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    {getShortCode(site.name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-sm font-semibold text-white truncate">{site.name}</span>
                      {forgotten && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-400 shrink-0">
                          <Clock className="w-3 h-3" />
                          30d+
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-slate-400 mt-0.5 truncate tabular-nums">
                      {site.domain}
                      {site.accountEmail ? ` · ${site.accountEmail}` : ''}
                      {` · ${siteItems.length} ${siteItems.length === 1 ? 'item' : 'items'}`}
                      {` · ${formatRelativeDays(site.lastReviewedAt || site.dateVisited)}`}
                    </p>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                </button>
              </div>
            );
          })
        )}
      </div>

      {/* Transparency footnote */}
      <p className="text-xs text-slate-500 leading-relaxed px-1">
        Tip: Export bookmarks from Chrome/Edge/Firefox as HTML, CSV, or TXT and import them here
        to quickly catch AI websites you visited once and forgot about. Parsing runs 100% locally in
        your browser.
      </p>

      {/* Quick-Add Modal */}
      <ModalSheet
        open={quickAddOpen}
        onClose={() => {
          onSetQuickAddOpen(false);
          setFormError(null);
        }}
        title="Quick-Add AI Site or App"
        subtitle="Save login details, visit date, and data shared into your encrypted vault."
      >
        <form onSubmit={handleSaveSite} className="space-y-4">
          {/* Major AI Preset Row */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-400">Quick presets</span>
            <div className="flex flex-wrap gap-1.5">
              {MAJOR_AI_PRESETS.map((preset) => (
                <button
                  key={preset.name}
                  type="button"
                  onClick={() => applyPreset(preset.name)}
                  className="min-h-[34px] px-3 rounded-lg bg-[#070D1A] hover:bg-slate-800 border border-slate-700/80 text-xs font-medium text-slate-200 transition-colors"
                >
                  {preset.name}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label htmlFor="qa-name" className="block text-xs font-medium text-slate-300">
                App or Website Name *
              </label>
              <input
                id="qa-name"
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. QuickPDF AI"
                className="w-full min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="qa-date" className="block text-xs font-medium text-slate-300">
                Date Visited
              </label>
              <input
                id="qa-date"
                type="date"
                value={dateVisited}
                onChange={(e) => setDateVisited(e.target.value)}
                className="w-full min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="qa-url" className="block text-xs font-medium text-slate-300">
              Website URL
            </label>
            <input
              id="qa-url"
              type="text"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://example.ai"
              className="w-full min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white font-mono placeholder:text-slate-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label htmlFor="qa-email" className="block text-xs font-medium text-slate-300">
                Account / Email Used
              </label>
              <input
                id="qa-email"
                type="email"
                value={accountEmail}
                onChange={(e) => setAccountEmail(e.target.value)}
                placeholder="you@email.com or Google SSO"
                className="w-full min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white placeholder:text-slate-500"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="qa-kind" className="block text-xs font-medium text-slate-300">
                Type
              </label>
              <select
                id="qa-kind"
                value={kind}
                onChange={(e) => setKind(e.target.value as SiteKind)}
                className="w-full min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white"
              >
                <option value="website">AI Website</option>
                <option value="major">Major AI App</option>
                <option value="app">Mobile / Desktop App</option>
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-xs font-medium text-slate-300">Data Shared</span>
            <div className="grid grid-cols-2 gap-2">
              {DATA_CATEGORIES.map((cat) => {
                const checked = sharedTypes.includes(cat);
                return (
                  <label
                    key={cat}
                    className={`flex items-center gap-2.5 min-h-[40px] px-3 rounded-xl border text-xs cursor-pointer transition-colors ${
                      checked
                        ? 'bg-emerald-500/15 border-emerald-500/50 text-emerald-100'
                        : 'bg-[#070D1A] border-slate-800 text-slate-400 hover:border-slate-700'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleSharedType(cat)}
                      className="accent-emerald-500"
                    />
                    <span className="truncate">{cat}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="qa-notes" className="block text-xs font-medium text-slate-300">
              Notes (optional)
            </label>
            <textarea
              id="qa-notes"
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Uploaded a PDF contract once, remember to delete account."
              className="w-full rounded-xl bg-[#070D1A] border border-slate-700 px-3 py-2.5 text-sm text-white placeholder:text-slate-500"
            />
          </div>

          {formError && <p className="text-xs text-rose-400">{formError}</p>}

          <div className="flex items-center justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => onSetQuickAddOpen(false)}
              className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#070D1A] text-sm font-semibold disabled:opacity-50"
            >
              {saving ? 'Encrypting…' : 'Save to Vault'}
            </button>
          </div>
        </form>
      </ModalSheet>

      {/* Bookmark / History File Importer Modal */}
      <ModalSheet
        open={importOpen}
        onClose={() => setImportOpen(false)}
        title="Import Bookmarks or History"
        subtitle="Upload an HTML, CSV, or TXT export to find AI sites locally. Nothing leaves your phone."
        maxWidthClass="sm:max-w-xl"
      >
        <div className="space-y-4">
          <div className="rounded-2xl bg-[#070D1A] border border-dashed border-slate-700 p-5 text-center space-y-3">
            <Upload className="w-7 h-7 text-emerald-400 mx-auto" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-white">
                {importFilename || 'Select bookmark/history file'}
              </p>
              <p className="text-xs text-slate-400">
                Supports Chrome/Firefox <span className="font-mono">.html</span>, exported{' '}
                <span className="font-mono">.csv</span>, or plain URL lists (
                <span className="font-mono">.txt</span>)
              </p>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".html,.htm,.csv,.txt,text/html,text/csv,text/plain"
              onChange={handleFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="min-h-[42px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white transition-colors"
            >
              Choose File
            </button>
          </div>

          {importError && <p className="text-xs text-rose-400">{importError}</p>}

          {parsedEntries.length > 0 && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-300 tabular-nums">
                  Found {parsedEntries.length} URLs ·{' '}
                  <span className="text-emerald-400">
                    {parsedEntries.filter((p) => p.isLikelyAI).length} AI matches
                  </span>
                </span>
                <label className="inline-flex items-center gap-2 text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={onlyAISites}
                    onChange={(e) => setOnlyAISites(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  Only show AI matches
                </label>
              </div>

              <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-800 divide-y divide-slate-800/80 bg-[#070D1A]">
                {visibleImportEntries.length === 0 ? (
                  <p className="p-4 text-xs text-slate-400 text-center">
                    No AI matches detected. Uncheck &ldquo;Only show AI matches&rdquo; to browse all
                    URLs.
                  </p>
                ) : (
                  visibleImportEntries.map((entry) => {
                    const exists = existingDomains.has(entry.domain.toLowerCase());
                    const checked = selectedImportIds.has(entry.id) && !exists;
                    return (
                      <label
                        key={entry.id}
                        className={`flex items-start gap-3 px-3.5 py-2.5 text-xs ${
                          exists ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer hover:bg-[#0D1526]'
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={exists}
                          checked={checked}
                          onChange={() => toggleImportId(entry.id)}
                          className="mt-1 accent-emerald-500"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-white truncate">{entry.title}</span>
                            <span className="text-[11px] text-slate-400 shrink-0">
                              {exists ? 'Already logged' : entry.matchReason}
                            </span>
                          </div>
                          <p className="text-slate-400 truncate font-mono text-[11px] mt-0.5 inline-flex items-center gap-1">
                            {entry.domain}
                            <ExternalLink className="w-3 h-3 shrink-0" />
                          </p>
                        </div>
                      </label>
                    );
                  })
                )}
              </div>

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setImportOpen(false)}
                  className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-200"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={importing || selectedImportIds.size === 0}
                  onClick={handleConfirmImport}
                  className="min-h-[44px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#070D1A] text-sm font-semibold disabled:opacity-50 tabular-nums"
                >
                  {importing
                    ? 'Importing…'
                    : `Import Selected (${selectedImportIds.size})`}
                </button>
              </div>
            </div>
          )}
        </div>
      </ModalSheet>
    </div>
  );
};
