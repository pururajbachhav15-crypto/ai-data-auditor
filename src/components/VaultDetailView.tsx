import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  AISite,
  DataCategory,
  PermissionState,
  RiskLevel,
  SiteStatus,
  VaultItem,
} from '../types/vault';
import { DATA_CATEGORIES } from '../types/vault';
import {
  formatRelativeDays,
  getShortCode,
  inferRiskForCategory,
  isSiteForgotten,
  sanitizeHttpUrl,
} from '../lib/healthScore';
import { ModalSheet } from './ModalSheet';
import { ConfirmDialog } from './ConfirmDialog';

interface VaultDetailViewProps {
  site: AISite;
  items: VaultItem[];
  forgottenThresholdDays: number;
  onBack: () => void;
  onUpdateSite: (site: AISite) => Promise<void>;
  onDeleteSite: (siteId: string) => Promise<void>;
  onAddItem: (input: {
    siteId: string;
    title: string;
    value: string;
    category: DataCategory;
    permission: PermissionState;
    riskLevel: RiskLevel;
  }) => Promise<void>;
  onUpdateItemPermission: (itemId: string, permission: PermissionState) => Promise<void>;
  onDeleteItem: (itemId: string) => Promise<void>;
}

const PERMISSION_OPTIONS: { id: PermissionState; label: string; activeClass: string }[] = [
  {
    id: 'allowed',
    label: 'Allowed',
    activeClass: 'bg-emerald-500 text-[#070D1A] font-semibold',
  },
  {
    id: 'restricted',
    label: 'Restricted',
    activeClass: 'bg-amber-400 text-[#070D1A] font-semibold',
  },
  {
    id: 'clear_delete',
    label: 'Clear/Delete',
    activeClass: 'bg-rose-500 text-white font-semibold',
  },
];

const STATUS_BUTTONS: { id: SiteStatus; label: string }[] = [
  { id: 'active', label: 'Active' },
  { id: 'needs_clearing', label: 'Needs Clearing' },
  { id: 'deleted', label: 'Deleted' },
];

export const VaultDetailView: React.FC<VaultDetailViewProps> = ({
  site,
  items,
  forgottenThresholdDays,
  onBack,
  onUpdateSite,
  onDeleteSite,
  onAddItem,
  onUpdateItemPermission,
  onDeleteItem,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<'all' | DataCategory>('all');
  const [activeSubView, setActiveSubView] = useState<'items' | 'checklist'>('items');

  // Add item modal state
  const [addItemOpen, setAddItemOpen] = useState(false);
  const [itemTitle, setItemTitle] = useState('');
  const [itemValue, setItemValue] = useState('');
  const [itemCategory, setItemCategory] = useState<DataCategory>('Personal Details');
  const [itemPermission, setItemPermission] = useState<PermissionState>('restricted');
  const [itemRisk, setItemRisk] = useState<RiskLevel>('low');
  const [itemError, setItemError] = useState<string | null>(null);
  const [savingItem, setSavingItem] = useState(false);

  // Add custom checklist step
  const [newStepText, setNewStepText] = useState('');

  // Confirm delete site
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  const forgotten = isSiteForgotten(site, forgottenThresholdDays);
  const safeExternalUrl = sanitizeHttpUrl(site.url);

  const filteredItems = useMemo(() => {
    if (categoryFilter === 'all') return items;
    return items.filter((i) => i.category === categoryFilter);
  }, [items, categoryFilter]);

  const checklistDone = site.checklist.filter((c) => c.done).length;
  const checklistPct =
    site.checklist.length > 0 ? Math.round((checklistDone / site.checklist.length) * 100) : 0;

  const handleToggleChecklist = async (checkId: string) => {
    const updated = site.checklist.map((c) => (c.id === checkId ? { ...c, done: !c.done } : c));
    await onUpdateSite({
      ...site,
      checklist: updated,
      lastReviewedAt: new Date().toISOString().slice(0, 10),
    });
  };

  const handleAddChecklistStep = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = newStepText.trim();
    if (!text) return;
    await onUpdateSite({
      ...site,
      checklist: [
        ...site.checklist,
        { id: `chk-${Date.now().toString(36)}`, label: text, done: false },
      ],
    });
    setNewStepText('');
  };

  const handleStatusChange = async (status: SiteStatus) => {
    await onUpdateSite({
      ...site,
      status,
      lastReviewedAt: new Date().toISOString().slice(0, 10),
    });
  };

  const handleMarkReviewedToday = async () => {
    await onUpdateSite({
      ...site,
      lastReviewedAt: new Date().toISOString().slice(0, 10),
    });
  };

  const handleSaveNewItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setItemError(null);
    if (!itemTitle.trim()) {
      setItemError('Enter a title describing what was shared.');
      return;
    }
    setSavingItem(true);
    try {
      await onAddItem({
        siteId: site.id,
        title: itemTitle.trim(),
        value: itemValue.trim(),
        category: itemCategory,
        permission: itemPermission,
        riskLevel: itemRisk,
      });
      setItemTitle('');
      setItemValue('');
      setItemCategory('Personal Details');
      setItemPermission('restricted');
      setItemRisk('low');
      setAddItemOpen(false);
    } finally {
      setSavingItem(false);
    }
  };

  return (
    <div className="space-y-5 pb-4">
      {/* Back Button + Title Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            aria-label="Back"
            className="min-h-[44px] min-w-[44px] rounded-xl bg-[#0D1526] hover:bg-[#111C32] border border-slate-800 flex items-center justify-center text-slate-300 hover:text-white shrink-0"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-300 font-mono font-bold text-xs flex items-center justify-center shrink-0">
                {getShortCode(site.name)}
              </div>
              <h2 className="text-xl sm:text-2xl font-bold text-white truncate">{site.name}</h2>
            </div>
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400 mt-1">
              {safeExternalUrl ? (
                <a
                  href={safeExternalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 hover:text-emerald-400 font-mono truncate max-w-[210px]"
                >
                  {site.domain}
                  <ExternalLink className="w-3 h-3 shrink-0" />
                </a>
              ) : (
                <span className="font-mono">{site.domain}</span>
              )}
              <span aria-hidden="true">·</span>
              <span className="tabular-nums">
                Reviewed {formatRelativeDays(site.lastReviewedAt || site.dateVisited)}
              </span>
              {forgotten && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="text-amber-400 font-medium">Forgotten (30+ days)</span>
                </>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setConfirmDeleteOpen(true)}
          aria-label="Delete site log"
          className="min-h-[44px] min-w-[44px] rounded-xl bg-[#0D1526] hover:bg-rose-950/60 border border-slate-800 hover:border-rose-500/40 flex items-center justify-center text-slate-400 hover:text-rose-400 shrink-0 transition-colors"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Site Summary & Status Controls */}
      <div className="rounded-2xl bg-[#0D1526] border border-slate-800 p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div>
            <span className="text-slate-400 block">Account / Login used</span>
            <span className="text-slate-100 font-medium mt-0.5 block truncate">
              {site.accountEmail || 'Not recorded'}
            </span>
          </div>
          <div>
            <span className="text-slate-400 block">Date first logged</span>
            <span className="text-slate-100 font-mono tabular-nums mt-0.5 block">
              {site.dateVisited}
            </span>
          </div>
        </div>

        {site.notes && (
          <p className="text-xs text-slate-300 leading-relaxed pt-2 border-t border-slate-800/80">
            {site.notes}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
          <div className="inline-flex items-center p-1 rounded-xl bg-[#070D1A] border border-slate-800">
            {STATUS_BUTTONS.map((btn) => (
              <button
                key={btn.id}
                type="button"
                onClick={() => handleStatusChange(btn.id)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  site.status === btn.id
                    ? btn.id === 'deleted'
                      ? 'bg-slate-700 text-white'
                      : btn.id === 'needs_clearing'
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-emerald-500/20 text-emerald-300'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {btn.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleMarkReviewedToday}
            className="min-h-[40px] px-3.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            Mark Reviewed Today
          </button>
        </div>
      </div>

      {/* Sub-view Switcher: Shared Items vs Deletion Checklist */}
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex p-1 rounded-xl bg-[#0D1526] border border-slate-800">
          <button
            type="button"
            onClick={() => setActiveSubView('items')}
            className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
              activeSubView === 'items'
                ? 'bg-emerald-500 text-[#070D1A]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Shared Data ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveSubView('checklist')}
            className={`min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap tabular-nums ${
              activeSubView === 'checklist'
                ? 'bg-emerald-500 text-[#070D1A]'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Deletion Checklist ({checklistDone}/{site.checklist.length})
          </button>
        </div>

        {activeSubView === 'items' && (
          <button
            type="button"
            onClick={() => setAddItemOpen(true)}
            className="min-h-[40px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#070D1A] text-xs font-semibold inline-flex items-center gap-1.5 shrink-0"
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} />
            Add Item
          </button>
        )}
      </div>

      {activeSubView === 'items' ? (
        <div className="space-y-4">
          {/* Category Filter Scroll */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
            <button
              type="button"
              onClick={() => setCategoryFilter('all')}
              className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                categoryFilter === 'all'
                  ? 'bg-slate-200 text-[#070D1A]'
                  : 'bg-[#0D1526] border border-slate-800 text-slate-400 hover:text-white'
              }`}
            >
              All categories
            </button>
            {DATA_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  categoryFilter === cat
                    ? 'bg-slate-200 text-[#070D1A]'
                    : 'bg-[#0D1526] border border-slate-800 text-slate-400 hover:text-white'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {filteredItems.length === 0 ? (
            <div className="rounded-2xl bg-[#0D1526] border border-slate-800 p-7 text-center space-y-2">
              <p className="text-sm font-medium text-slate-200">No items logged in this category</p>
              <p className="text-xs text-slate-400">
                Record details you shared with {site.name} or scan a chat draft in Quick Audit.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredItems.map((item) => (
                <div
                  key={item.id}
                  className="rounded-2xl bg-[#0D1526] border border-slate-800 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <p className="text-sm font-semibold text-white">{item.title}</p>
                      <p className="text-xs text-slate-400">
                        {item.category}
                        <span aria-hidden="true"> · </span>
                        <span
                          className={
                            item.riskLevel === 'high'
                              ? 'text-rose-400 font-medium'
                              : item.riskLevel === 'medium'
                                ? 'text-amber-400 font-medium'
                                : 'text-slate-400'
                          }
                        >
                          {item.riskLevel.charAt(0).toUpperCase() + item.riskLevel.slice(1)} risk
                        </span>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onDeleteItem(item.id)}
                      aria-label={`Delete ${item.title}`}
                      className="min-h-[38px] min-w-[38px] -mr-1 -mt-1 rounded-lg flex items-center justify-center text-slate-500 hover:text-rose-400 hover:bg-rose-950/40 transition-colors shrink-0"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  {item.value && (
                    <p className="text-xs text-slate-300 leading-relaxed bg-[#070D1A] rounded-xl px-3 py-2.5 border border-slate-800/80">
                      {item.value}
                    </p>
                  )}

                  {/* Permission Toggle */}
                  <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#070D1A] border border-slate-800">
                    {PERMISSION_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onUpdateItemPermission(item.id, opt.id)}
                        className={`min-h-[38px] rounded-lg text-xs transition-colors whitespace-nowrap ${
                          item.permission === opt.id
                            ? opt.activeClass
                            : 'text-slate-400 hover:text-white'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Deletion Checklist */
        <div className="rounded-2xl bg-[#0D1526] border border-slate-800 p-4 sm:p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white">
                How to clear data on {site.name}
              </h3>
              <p className="text-xs text-slate-400 mt-0.5 tabular-nums">
                {checklistDone} of {site.checklist.length} steps completed ({checklistPct}%)
              </p>
            </div>
          </div>

          <div className="h-2 w-full rounded-full bg-[#070D1A] overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${checklistPct}%` }}
            />
          </div>

          <div className="divide-y divide-slate-800/80">
            {site.checklist.map((step) => (
              <label
                key={step.id}
                className="flex items-start gap-3 py-3 cursor-pointer group"
              >
                <input
                  type="checkbox"
                  checked={step.done}
                  onChange={() => handleToggleChecklist(step.id)}
                  className="mt-1 h-4 w-4 rounded accent-emerald-500 shrink-0"
                />
                <div className="min-w-0">
                  <p
                    className={`text-sm leading-snug ${
                      step.done ? 'line-through text-slate-500' : 'text-slate-100 group-hover:text-white'
                    }`}
                  >
                    {step.label}
                  </p>
                  {step.detail && (
                    <p className="text-xs text-slate-400 mt-0.5 leading-relaxed">{step.detail}</p>
                  )}
                </div>
              </label>
            ))}
          </div>

          <form onSubmit={handleAddChecklistStep} className="flex gap-2 pt-2">
            <input
              type="text"
              value={newStepText}
              onChange={(e) => setNewStepText(e.target.value)}
              placeholder="Add custom cleanup reminder…"
              className="flex-1 min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white placeholder:text-slate-500"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-semibold text-white shrink-0"
            >
              Add
            </button>
          </form>
        </div>
      )}

      {/* Add Item Modal */}
      <ModalSheet
        open={addItemOpen}
        onClose={() => setAddItemOpen(false)}
        title={`Log Shared Item — ${site.name}`}
        subtitle="Encrypted individually with AES-256-GCM and a fresh 12-byte IV."
      >
        <form onSubmit={handleSaveNewItem} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="vi-title" className="block text-xs font-medium text-slate-300">
              Item Title *
            </label>
            <input
              id="vi-title"
              type="text"
              value={itemTitle}
              onChange={(e) => setItemTitle(e.target.value)}
              placeholder="e.g. Q4 Project Brief PDF or Work Email"
              className="w-full min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white placeholder:text-slate-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="space-y-1.5">
              <label htmlFor="vi-cat" className="block text-xs font-medium text-slate-300">
                Category
              </label>
              <select
                id="vi-cat"
                value={itemCategory}
                onChange={(e) => {
                  const cat = e.target.value as DataCategory;
                  setItemCategory(cat);
                  setItemRisk(inferRiskForCategory(cat));
                }}
                className="w-full min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white"
              >
                {DATA_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="vi-risk" className="block text-xs font-medium text-slate-300">
                Sensitivity Level
              </label>
              <select
                id="vi-risk"
                value={itemRisk}
                onChange={(e) => setItemRisk(e.target.value as RiskLevel)}
                className="w-full min-h-[44px] rounded-xl bg-[#070D1A] border border-slate-700 px-3 text-sm text-white"
              >
                <option value="low">Low risk</option>
                <option value="medium">Medium risk</option>
                <option value="high">High risk</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-slate-300">Initial Permission</span>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#070D1A] border border-slate-800">
              {PERMISSION_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setItemPermission(opt.id)}
                  className={`min-h-[38px] rounded-lg text-xs transition-colors ${
                    itemPermission === opt.id
                      ? opt.activeClass
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="vi-value" className="block text-xs font-medium text-slate-300">
              Details / Summary Note
            </label>
            <textarea
              id="vi-value"
              rows={3}
              value={itemValue}
              onChange={(e) => setItemValue(e.target.value)}
              placeholder="Write a summary or context you may want to transfer later (avoid pasting live passwords)."
              className="w-full rounded-xl bg-[#070D1A] border border-slate-700 px-3 py-2.5 text-sm text-white placeholder:text-slate-500"
            />
          </div>

          {itemError && <p className="text-xs text-rose-400">{itemError}</p>}

          <div className="flex justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => setAddItemOpen(false)}
              className="min-h-[44px] px-4 rounded-xl bg-slate-800 hover:bg-slate-700 text-sm font-medium text-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingItem}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#070D1A] text-sm font-semibold disabled:opacity-50"
            >
              {savingItem ? 'Encrypting…' : 'Save Item'}
            </button>
          </div>
        </form>
      </ModalSheet>

      <ConfirmDialog
        open={confirmDeleteOpen}
        onClose={() => setConfirmDeleteOpen(false)}
        onConfirm={async () => {
          await onDeleteSite(site.id);
          onBack();
        }}
        title={`Remove ${site.name}?`}
        description="This removes this site record and all of its stored vault items from your encrypted vault. This cannot be undone."
        confirmLabel="Remove Site"
        destructive
      />
    </div>
  );
};
