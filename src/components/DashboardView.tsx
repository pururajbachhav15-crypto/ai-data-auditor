import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Info,
  Plus,
  ScanSearch,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { AISite, AppTab, VaultItem } from '../types/vault';
import {
  calculatePrivacyHealth,
  formatRelativeDays,
  getShortCode,
  isSiteForgotten,
} from '../lib/healthScore';

interface DashboardViewProps {
  sites: AISite[];
  items: VaultItem[];
  forgottenThresholdDays: number;
  onOpenSite: (siteId: string) => void;
  onMarkReviewed: (siteId: string) => void;
  onMarkForDeletion: (siteId: string) => void;
  onNavigateTab: (tab: AppTab) => void;
  onOpenQuickAdd: () => void;
}

const STATUS_LABEL: Record<AISite['status'], string> = {
  active: 'Active',
  needs_clearing: 'Needs clearing',
  deleted: 'Deleted',
};

const STATUS_TEXT_COLOR: Record<AISite['status'], string> = {
  active: 'text-emerald-400',
  needs_clearing: 'text-amber-400',
  deleted: 'text-slate-500',
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  sites,
  items,
  forgottenThresholdDays,
  onOpenSite,
  onMarkReviewed,
  onMarkForDeletion,
  onNavigateTab,
  onOpenQuickAdd,
}) => {
  const [showScoreDetails, setShowScoreDetails] = useState(false);

  const health = calculatePrivacyHealth(sites, items, forgottenThresholdDays);
  const forgottenSites = sites.filter((s) => isSiteForgotten(s, forgottenThresholdDays));
  const activeSitesCount = sites.filter((s) => s.status !== 'deleted').length;
  const liveHighRiskCount = items.filter((i) => {
    const parent = sites.find((s) => s.id === i.siteId);
    return i.riskLevel === 'high' && (!parent || parent.status !== 'deleted');
  }).length;

  // Sort cards: needs_clearing first, forgotten second, then by item count desc
  const sortedSites = [...sites].sort((a, b) => {
    if (a.status === 'deleted' && b.status !== 'deleted') return 1;
    if (b.status === 'deleted' && a.status !== 'deleted') return -1;
    if (a.status === 'needs_clearing' && b.status !== 'needs_clearing') return -1;
    if (b.status === 'needs_clearing' && a.status !== 'needs_clearing') return 1;
    const af = isSiteForgotten(a, forgottenThresholdDays);
    const bf = isSiteForgotten(b, forgottenThresholdDays);
    if (af && !bf) return -1;
    if (bf && !af) return 1;
    const ac = items.filter((i) => i.siteId === a.id).length;
    const bc = items.filter((i) => i.siteId === b.id).length;
    return bc - ac;
  });

  // SVG Ring Math
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (health.score / 100) * circumference;
  const ringColor =
    health.score >= 85
      ? '#10b981'
      : health.score >= 65
        ? '#34d399'
        : health.score >= 45
          ? '#fbbf24'
          : '#f43f5e';

  return (
    <div className="space-y-6 pb-4">
      {/* Top Intro + Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-bold tracking-tight text-white">Audit Overview</h2>
          <p className="text-sm text-slate-400">
            Track major AI tools and one-off sites you shared data with.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigateTab('scanner')}
            className="min-h-[44px] px-4 rounded-xl bg-[#111C32] hover:bg-[#172644] border border-slate-700/70 text-sm font-medium text-slate-100 inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <ScanSearch className="w-4 h-4 text-emerald-400" />
            Quick Scan
          </button>
          <button
            type="button"
            onClick={onOpenQuickAdd}
            className="min-h-[44px] px-4 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#070D1A] text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" strokeWidth={2.5} />
            Log AI Site
          </button>
        </div>
      </div>

      {/* Primary KPI + Privacy Health Score */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Privacy Health Card */}
        <div className="lg:col-span-5 rounded-2xl bg-[#0D1526] border border-slate-800 p-5 flex flex-col justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="relative w-20 h-20 shrink-0">
              <svg className="w-20 h-20 -rotate-90" viewBox="0 0 80 80" aria-hidden="true">
                <circle
                  cx="40"
                  cy="40"
                  r={radius}
                  fill="none"
                  stroke="#1E293B"
                  strokeWidth="7"
                />
                <circle
                  cx="40"
                  cy="40"
                  r={radius}
                  fill="none"
                  stroke={ringColor}
                  strokeWidth="7"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-all duration-500"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-xl font-bold text-white tabular-nums leading-none">
                  {health.score}
                </span>
                <span className="text-[10px] text-slate-400 mt-0.5 tabular-nums">/100</span>
              </div>
            </div>
            <div className="min-w-0 space-y-1">
              <p className="text-xs font-medium text-slate-400">Privacy Health Score</p>
              <p className="text-lg font-bold text-white">{health.label}</p>
              <p className="text-xs text-slate-400 leading-relaxed">{health.summary}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowScoreDetails((prev) => !prev)}
            className="text-xs font-medium text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1 self-start min-h-[32px]"
          >
            <Info className="w-3.5 h-3.5" />
            {showScoreDetails ? 'Hide score breakdown' : 'How this score is calculated'}
          </button>

          {showScoreDetails && (
            <div className="pt-3 border-t border-slate-800/80 grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-slate-400 block">Forgotten sites</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  {health.forgottenCount}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">High-risk still Allowed</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  {health.highRiskUnprotected}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Items flagged Clear/Delete</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  {health.pendingClearItems}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block">Clearing checklist progress</span>
                <span className="font-mono font-semibold text-white tabular-nums">
                  {health.checklistCompletionPct}%
                </span>
              </div>
            </div>
          )}
        </div>

        {/* 3 Numeric KPI Cards */}
        <div className="lg:col-span-7 grid grid-cols-3 gap-3 sm:gap-4">
          <div className="rounded-2xl bg-[#0D1526] border border-slate-800 p-4 flex flex-col justify-between">
            <span className="text-xs text-slate-400 leading-snug">AI apps & sites</span>
            <div className="mt-3">
              <p className="text-2xl sm:text-3xl font-bold text-white tabular-nums leading-none">
                {activeSitesCount}
              </p>
              <p className="text-[11px] text-slate-500 mt-1.5 tabular-nums">
                {sites.length} total logged
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-[#0D1526] border border-slate-800 p-4 flex flex-col justify-between">
            <span className="text-xs text-slate-400 leading-snug">Details stored</span>
            <div className="mt-3">
              <p className="text-2xl sm:text-3xl font-bold text-white tabular-nums leading-none">
                {items.length}
              </p>
              <p className="text-[11px] text-slate-500 mt-1.5 tabular-nums">
                {items.filter((i) => i.permission === 'allowed').length} allowed
              </p>
            </div>
          </div>

          <div className="rounded-2xl bg-[#0D1526] border border-slate-800 p-4 flex flex-col justify-between">
            <span className="text-xs text-slate-400 leading-snug">High-risk items</span>
            <div className="mt-3">
              <p
                className={`text-2xl sm:text-3xl font-bold tabular-nums leading-none ${
                  liveHighRiskCount > 0 ? 'text-rose-400' : 'text-emerald-400'
                }`}
              >
                {liveHighRiskCount}
              </p>
              <p className="text-[11px] text-slate-500 mt-1.5 tabular-nums">
                {health.pendingClearItems} to clear
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Forgotten AI Sites Alert Card */}
      {forgottenSites.length > 0 ? (
        <section className="rounded-2xl bg-[#1A1610] border border-amber-500/35 p-4 sm:p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="w-9 h-9 rounded-xl bg-amber-500/15 flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5 text-amber-400" />
              </div>
              <div className="space-y-0.5">
                <h3 className="text-sm sm:text-base font-semibold text-amber-100">
                  Forgotten AI Sites ({forgottenSites.length})
                </h3>
                <p className="text-xs text-amber-200/75 leading-relaxed">
                  Unreviewed for {forgottenThresholdDays}+ days. Confirm they are still safe or mark
                  them for deletion.
                </p>
              </div>
            </div>
          </div>

          <div className="divide-y divide-amber-500/15">
            {forgottenSites.slice(0, 4).map((site) => {
              const count = items.filter((i) => i.siteId === site.id).length;
              return (
                <div
                  key={site.id}
                  className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <button
                    type="button"
                    onClick={() => onOpenSite(site.id)}
                    className="text-left min-w-0 flex-1 group"
                  >
                    <p className="text-sm font-semibold text-white group-hover:text-emerald-300 transition-colors truncate">
                      {site.name}
                    </p>
                    <p className="text-xs text-amber-200/70 mt-0.5 tabular-nums truncate">
                      {site.domain} · {formatRelativeDays(site.lastReviewedAt || site.dateVisited)}{' '}
                      · {count} {count === 1 ? 'item' : 'items'}
                    </p>
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onMarkReviewed(site.id)}
                      className="min-h-[40px] px-3.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Review
                    </button>
                    {site.status !== 'needs_clearing' && (
                      <button
                        type="button"
                        onClick={() => onMarkForDeletion(site.id)}
                        className="min-h-[40px] px-3.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Mark for Deletion
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : sites.length > 0 ? (
        <div className="rounded-2xl bg-[#0D1526] border border-emerald-500/25 px-4 py-3.5 flex items-center gap-3">
          <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
          <p className="text-xs sm:text-sm text-slate-200">
            All tracked AI sites have been reviewed within the last {forgottenThresholdDays} days.
          </p>
        </div>
      ) : null}

      {/* Tracked AI Tools Grid */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-white">Your AI Apps & Sites</h3>
          <button
            type="button"
            onClick={() => onNavigateTab('tracker')}
            className="text-xs font-medium text-emerald-400 hover:text-emerald-300 inline-flex items-center gap-1 min-h-[36px]"
          >
            Manage all
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        {sortedSites.length === 0 ? (
          <div className="rounded-2xl bg-[#0D1526] border border-slate-800 p-8 text-center space-y-3">
            <p className="text-sm font-medium text-slate-200">No AI tools logged yet</p>
            <p className="text-xs text-slate-400 max-w-sm mx-auto leading-relaxed">
              Add ChatGPT, Gemini, Claude, DeepSeek, Copilot, or any one-off AI website you visited
              to start auditing what you shared.
            </p>
            <button
              type="button"
              onClick={onOpenQuickAdd}
              className="min-h-[44px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-[#070D1A] text-sm font-semibold inline-flex items-center gap-2"
            >
              <Plus className="w-4 h-4" />
              Add First AI Tool
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {sortedSites.map((site) => {
              const siteItems = items.filter((i) => i.siteId === site.id);
              const highRisk = siteItems.filter((i) => i.riskLevel === 'high').length;
              const clearPending = siteItems.filter((i) => i.permission === 'clear_delete').length;
              const forgotten = isSiteForgotten(site, forgottenThresholdDays);

              return (
                <button
                  key={site.id}
                  type="button"
                  onClick={() => onOpenSite(site.id)}
                  className="text-left rounded-2xl bg-[#0D1526] hover:bg-[#111C32] border border-slate-800 hover:border-slate-700 p-4 transition-colors flex flex-col justify-between gap-4 min-h-[128px]"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className={`w-10 h-10 rounded-xl flex items-center justify-center text-xs font-bold font-mono shrink-0 ${
                          site.status === 'deleted'
                            ? 'bg-slate-800/70 text-slate-500'
                            : site.status === 'needs_clearing'
                              ? 'bg-amber-500/15 text-amber-300'
                              : 'bg-emerald-500/15 text-emerald-300'
                        }`}
                      >
                        {getShortCode(site.name)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-white truncate">{site.name}</p>
                        <p className="text-xs text-slate-400 truncate">{site.domain}</p>
                      </div>
                    </div>
                    <span
                      className={`text-[11px] font-medium shrink-0 ${
                        forgotten && site.status === 'active'
                          ? 'text-amber-400'
                          : STATUS_TEXT_COLOR[site.status]
                      }`}
                    >
                      {forgotten && site.status === 'active'
                        ? 'Forgotten'
                        : STATUS_LABEL[site.status]}
                    </span>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-800/80 text-xs text-slate-400 tabular-nums">
                    <span>
                      {siteItems.length} {siteItems.length === 1 ? 'item' : 'items'}
                      {highRisk > 0 && (
                        <span className="text-rose-400"> · {highRisk} high-risk</span>
                      )}
                      {clearPending > 0 && highRisk === 0 && (
                        <span className="text-amber-400"> · {clearPending} to clear</span>
                      )}
                    </span>
                    <span className="shrink-0">
                      {formatRelativeDays(site.lastReviewedAt || site.dateVisited)}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Transparent Local-Only Tracking Notice */}
      <div className="rounded-2xl bg-[#0A1120] border border-slate-800/80 px-4 py-3.5 flex items-start gap-3">
        <AlertTriangle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
        <p className="text-xs text-slate-400 leading-relaxed">
          <span className="text-slate-200 font-medium">Privacy transparency:</span> Browsers block
          apps from silently reading your history. AI Data Auditor tracks sites strictly through
          your Quick-Add logs, pasted prompt audits, and optional bookmark or history file imports.
          Everything stays encrypted on this device.
        </p>
      </div>
    </div>
  );
};
