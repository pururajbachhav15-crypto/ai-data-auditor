import type { AISite, DataCategory, RiskLevel, VaultItem } from '../types/vault';

export function sanitizeHttpUrl(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return '';
    }
    return parsed.toString();
  } catch {
    return '';
  }
}

export function extractDomain(input: string): string {
  const safeUrl = sanitizeHttpUrl(input);
  if (!safeUrl) {
    return input.trim().toLowerCase().replace(/[^a-z0-9.-]/g, '').slice(0, 64) || 'unknown';
  }
  try {
    const hostname = new URL(safeUrl).hostname.toLowerCase();
    return hostname.replace(/^www\./, '');
  } catch {
    return 'unknown';
  }
}

export function daysSinceDate(dateStr: string): number {
  if (!dateStr) return 0;
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return 0;
  const diffMs = Date.now() - parsed.getTime();
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

export function formatRelativeDays(dateStr: string): string {
  const days = daysSinceDate(dateStr);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${days}d ago (${months}mo)`;
  const years = Math.floor(days / 365);
  return `${years}y ago`;
}

export function isSiteForgotten(site: AISite, thresholdDays = 30): boolean {
  if (site.status === 'deleted') return false;
  const refDate = site.lastReviewedAt || site.dateVisited;
  return daysSinceDate(refDate) >= thresholdDays;
}

export interface PrivacyHealthBreakdown {
  score: number;
  label: 'Strong' | 'Good' | 'Fair' | 'Needs Attention';
  forgottenCount: number;
  highRiskUnprotected: number;
  needsClearingCount: number;
  pendingClearItems: number;
  checklistCompletionPct: number;
  summary: string;
}

export function calculatePrivacyHealth(
  sites: AISite[],
  items: VaultItem[],
  forgottenThresholdDays = 30
): PrivacyHealthBreakdown {
  const activeSites = sites.filter((s) => s.status !== 'deleted');
  if (activeSites.length === 0 && items.length === 0) {
    return {
      score: 100,
      label: 'Strong',
      forgottenCount: 0,
      highRiskUnprotected: 0,
      needsClearingCount: 0,
      pendingClearItems: 0,
      checklistCompletionPct: 100,
      summary: 'No unreviewed AI sites or exposed sensitive details recorded yet.',
    };
  }

  const forgottenCount = activeSites.filter((s) => isSiteForgotten(s, forgottenThresholdDays)).length;
  const needsClearingCount = activeSites.filter((s) => s.status === 'needs_clearing').length;

  const siteMap = new Map(sites.map((s) => [s.id, s]));
  const liveItems = items.filter((item) => {
    const site = siteMap.get(item.siteId);
    return !site || site.status !== 'deleted';
  });

  const highRiskUnprotected = liveItems.filter(
    (i) => i.riskLevel === 'high' && i.permission === 'allowed'
  ).length;
  const pendingClearItems = liveItems.filter((i) => i.permission === 'clear_delete').length;

  const clearingSites = activeSites.filter((s) => s.status === 'needs_clearing');
  let checklistTotal = 0;
  let checklistDone = 0;
  for (const s of clearingSites) {
    checklistTotal += s.checklist.length;
    checklistDone += s.checklist.filter((c) => c.done).length;
  }
  const checklistCompletionPct =
    checklistTotal > 0 ? Math.round((checklistDone / checklistTotal) * 100) : 100;

  let score = 100;
  // Penalize forgotten sites (up to 32 pts)
  score -= Math.min(32, forgottenCount * 11);
  // Penalize high-risk items still left as Allowed (up to 35 pts)
  score -= Math.min(35, highRiskUnprotected * 15);
  // Penalize pending clear/delete items (up to 20 pts)
  score -= Math.min(20, pendingClearItems * 4);
  // Penalize sites marked needs clearing with unfinished checklists (up to 15 pts)
  const unfinishedClearing = clearingSites.filter((s) => s.checklist.some((c) => !c.done)).length;
  score -= Math.min(15, unfinishedClearing * 6);

  score = Math.max(0, Math.min(100, Math.round(score)));

  let label: PrivacyHealthBreakdown['label'] = 'Strong';
  let summary = 'Most sensitive items are restricted and sites are actively reviewed.';
  if (score < 45) {
    label = 'Needs Attention';
    summary = 'Review forgotten sites and restrict or clear flagged sensitive items.';
  } else if (score < 70) {
    label = 'Fair';
    summary = 'A few AI sites or high-risk details still need cleanup or review.';
  } else if (score < 88) {
    label = 'Good';
    summary = 'Strong baseline privacy. Complete remaining checklist items to raise your score.';
  }

  return {
    score,
    label,
    forgottenCount,
    highRiskUnprotected,
    needsClearingCount,
    pendingClearItems,
    checklistCompletionPct,
    summary,
  };
}

export function getShortCode(name: string): string {
  const cleaned = name.trim().replace(/[^a-zA-Z0-9\s]/g, '');
  if (!cleaned) return 'AI';
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function inferRiskForCategory(category: DataCategory): RiskLevel {
  switch (category) {
    case 'Financial/Sensitive':
      return 'high';
    case 'Login/Email':
    case 'PDFs/Documents':
    case 'Work/Resume':
      return 'medium';
    default:
      return 'low';
  }
}

export function createId(prefix = 'id'): string {
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    const buf = new Uint8Array(6);
    window.crypto.getRandomValues(buf);
    const hex = Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${prefix}-${Date.now().toString(36)}-${hex}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}
