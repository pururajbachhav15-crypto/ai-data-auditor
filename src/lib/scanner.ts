import type { DataCategory, PermissionState, RiskLevel } from '../types/vault';

export interface ScanFinding {
  id: string;
  ruleName: string;
  kind: 'email' | 'phone' | 'url' | 'api_key' | 'financial' | 'gov_id' | 'keyword';
  rawMatch: string;
  maskedMatch: string;
  suggestedCategory: DataCategory;
  riskLevel: RiskLevel;
  suggestedPermission: PermissionState;
  reason: string;
}

function maskValue(value: string, visibleStart = 3, visibleEnd = 2): string {
  const trimmed = value.trim();
  if (trimmed.length <= visibleStart + visibleEnd + 2) {
    return `${trimmed.slice(0, 1)}${'•'.repeat(Math.max(3, trimmed.length - 1))}`;
  }
  return `${trimmed.slice(0, visibleStart)}${'•'.repeat(Math.min(12, trimmed.length - visibleStart - visibleEnd))}${trimmed.slice(-visibleEnd)}`;
}

function passesLuhn(digitsOnly: string): boolean {
  if (digitsOnly.length < 13 || digitsOnly.length > 19) return false;
  let sum = 0;
  let alternate = false;
  for (let i = digitsOnly.length - 1; i >= 0; i--) {
    let n = parseInt(digitsOnly[i], 10);
    if (Number.isNaN(n)) return false;
    if (alternate) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alternate = !alternate;
  }
  return sum % 10 === 0;
}

const KEY_PATTERNS: { name: string; regex: RegExp; reason: string }[] = [
  {
    name: 'OpenAI-style Secret Key',
    regex: /\bsk-[a-zA-Z0-9_-]{18,}\b/g,
    reason: 'Matches an API secret token format.',
  },
  {
    name: 'Google Cloud / API Key',
    regex: /\bAIza[0-9A-Za-z_-]{20,45}\b/g,
    reason: 'Matches a Google API key prefix.',
  },
  {
    name: 'GitHub Access Token',
    regex: /\b(?:ghp|gho|ghu|ghs|github_pat)_[A-Za-z0-9_]{18,}\b/g,
    reason: 'Matches a GitHub personal or OAuth token.',
  },
  {
    name: 'AWS Access Key ID',
    regex: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
    reason: 'Matches an AWS access key identifier.',
  },
  {
    name: 'Slack Token',
    regex: /\bxox[baprs]-[0-9A-Za-z-]{16,}\b/g,
    reason: 'Matches a Slack workspace token format.',
  },
  {
    name: 'JWT Bearer Token',
    regex: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{8,}\b/g,
    reason: 'Matches a signed JSON Web Token.',
  },
  {
    name: 'Private Key Block',
    regex: /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----/g,
    reason: 'Contains a cryptographic private key header.',
  },
];

const SENSITIVE_KEYWORDS: {
  label: string;
  regex: RegExp;
  category: DataCategory;
  risk: RiskLevel;
  reason: string;
}[] = [
  {
    label: 'Password / Passcode Reference',
    regex: /\b(?:password|passcode|pin\s*code|recovery\s*code|seed\s*phrase|2fa\s*code)\b/gi,
    category: 'Login/Email',
    risk: 'high',
    reason: 'Mentions credentials or recovery secrets.',
  },
  {
    label: 'Banking / Account Detail',
    regex: /\b(?:bank\s*account|routing\s*number|account\s*number|iban|swift\s*code|ifsc|cvv|billing\s*address)\b/gi,
    category: 'Financial/Sensitive',
    risk: 'high',
    reason: 'References financial or banking identifiers.',
  },
  {
    label: 'Tax / Identity Document',
    regex: /\b(?:passport|driver'?s?\s*license|tax\s*return|ssn|social\s*security|aadhaar|pan\s*card|national\s*id)\b/gi,
    category: 'Financial/Sensitive',
    risk: 'high',
    reason: 'References government identification or tax records.',
  },
  {
    label: 'Salary / Compensation Info',
    regex: /\b(?:salary|compensation|pay\s*stub|net\s*worth|invoice|credit\s*score)\b/gi,
    category: 'Financial/Sensitive',
    risk: 'medium',
    reason: 'References personal financial or compensation data.',
  },
  {
    label: 'Resume / Confidential Work',
    regex: /\b(?:resume|curriculum\s*vitae|\bcv\b|nda|confidential|proprietary|employment\s*contract)\b/gi,
    category: 'Work/Resume',
    risk: 'medium',
    reason: 'Mentions career documents or confidential work material.',
  },
  {
    label: 'Medical / Health Record',
    regex: /\b(?:diagnosis|prescription|medical\s*record|blood\s*test|health\s*insurance|patient\s*id)\b/gi,
    category: 'Personal Details',
    risk: 'high',
    reason: 'Mentions sensitive personal health information.',
  },
];

export function scanTextLocally(input: string): ScanFinding[] {
  if (!input.trim()) return [];
  const findings: ScanFinding[] = [];
  const seen = new Set<string>();

  const pushUnique = (finding: Omit<ScanFinding, 'id'>) => {
    const dedupeKey = `${finding.kind}:${finding.rawMatch.toLowerCase()}`;
    if (seen.has(dedupeKey)) return;
    seen.add(dedupeKey);
    findings.push({
      ...finding,
      id: `scan-${findings.length + 1}-${Math.abs(hashString(dedupeKey)).toString(36)}`,
    });
  };

  // 1. API Keys & Secrets
  for (const rule of KEY_PATTERNS) {
    const matches = input.match(rule.regex);
    if (matches) {
      for (const m of matches) {
        pushUnique({
          ruleName: rule.name,
          kind: 'api_key',
          rawMatch: m,
          maskedMatch: maskValue(m, 5, 4),
          suggestedCategory: 'Financial/Sensitive',
          riskLevel: 'high',
          suggestedPermission: 'clear_delete',
          reason: rule.reason,
        });
      }
    }
  }

  // 2. Email addresses
  const emails = input.match(/\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g);
  if (emails) {
    for (const email of emails) {
      const [local, domain] = email.split('@');
      pushUnique({
        ruleName: 'Email Address',
        kind: 'email',
        rawMatch: email,
        maskedMatch: `${local.slice(0, 2)}${'•'.repeat(Math.max(2, local.length - 2))}@${domain}`,
        suggestedCategory: 'Login/Email',
        riskLevel: 'medium',
        suggestedPermission: 'restricted',
        reason: 'Identifiable contact or login email address.',
      });
    }
  }

  // 3. Payment Card candidates (Luhn checked)
  const cardCandidates = input.match(/(?:\d[ -]*?){13,19}/g);
  if (cardCandidates) {
    for (const raw of cardCandidates) {
      const digits = raw.replace(/\D/g, '');
      if (digits.length >= 13 && digits.length <= 19 && passesLuhn(digits)) {
        pushUnique({
          ruleName: 'Payment Card Number',
          kind: 'financial',
          rawMatch: raw.trim(),
          maskedMatch: `•••• •••• •••• ${digits.slice(-4)}`,
          suggestedCategory: 'Financial/Sensitive',
          riskLevel: 'high',
          suggestedPermission: 'clear_delete',
          reason: 'Passes payment card checksum validation (Luhn).',
        });
      }
    }
  }

  // 4. Government ID patterns (SSN, Aadhaar 12-digit grouped, PAN)
  const ssnMatches = input.match(/\b(?!000|666|9\d{2})\d{3}-(?!00)\d{2}-(?!0000)\d{4}\b/g);
  if (ssnMatches) {
    for (const m of ssnMatches) {
      pushUnique({
        ruleName: 'SSN-Format ID Number',
        kind: 'gov_id',
        rawMatch: m,
        maskedMatch: `•••-••-${m.slice(-4)}`,
        suggestedCategory: 'Financial/Sensitive',
        riskLevel: 'high',
        suggestedPermission: 'clear_delete',
        reason: 'Matches XXX-XX-XXXX national ID format.',
      });
    }
  }

  const panMatches = input.match(/\b[A-Z]{5}[0-9]{4}[A-Z]\b/g);
  if (panMatches) {
    for (const m of panMatches) {
      pushUnique({
        ruleName: 'Tax ID / PAN-Format',
        kind: 'gov_id',
        rawMatch: m,
        maskedMatch: `${m.slice(0, 2)}••••••${m.slice(-2)}`,
        suggestedCategory: 'Financial/Sensitive',
        riskLevel: 'high',
        suggestedPermission: 'clear_delete',
        reason: 'Matches alphanumeric tax identification format.',
      });
    }
  }

  const grouped12Matches = input.match(/\b\d{4}\s\d{4}\s\d{4}\b/g);
  if (grouped12Matches) {
    for (const m of grouped12Matches) {
      pushUnique({
        ruleName: '12-Digit ID Pattern',
        kind: 'gov_id',
        rawMatch: m,
        maskedMatch: `•••• •••• ${m.slice(-4)}`,
        suggestedCategory: 'Financial/Sensitive',
        riskLevel: 'high',
        suggestedPermission: 'clear_delete',
        reason: 'Matches a 12-digit grouped national identifier.',
      });
    }
  }

  // 5. Phone numbers
  const phoneMatches = input.match(/(?<!\w)(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)|\d{2,4})[\s.-]\d{3,4}[\s.-]\d{3,4}(?!\w)/g);
  if (phoneMatches) {
    for (const raw of phoneMatches) {
      const digits = raw.replace(/\D/g, '');
      if (digits.length >= 9 && digits.length <= 15) {
        pushUnique({
          ruleName: 'Phone Number',
          kind: 'phone',
          rawMatch: raw.trim(),
          maskedMatch: maskValue(raw.trim(), 3, 3),
          suggestedCategory: 'Personal Details',
          riskLevel: 'medium',
          suggestedPermission: 'restricted',
          reason: 'Contains a personal phone number.',
        });
      }
    }
  }

  // 6. URLs
  const urlMatches = input.match(/https?:\/\/[^\s<>"')]+/gi);
  if (urlMatches) {
    for (const raw of urlMatches) {
      const cleaned = raw.replace(/[.,;:!?)]+$/, '');
      pushUnique({
        ruleName: 'Web Link / URL',
        kind: 'url',
        rawMatch: cleaned,
        maskedMatch: cleaned.length > 42 ? `${cleaned.slice(0, 34)}…${cleaned.slice(-6)}` : cleaned,
        suggestedCategory: 'Project Info',
        riskLevel: 'low',
        suggestedPermission: 'allowed',
        reason: 'External link shared inside a prompt (check for private tokens or docs).',
      });
    }
  }

  // 7. Sensitive Keywords
  for (const kw of SENSITIVE_KEYWORDS) {
    const match = input.match(kw.regex);
    if (match && match.length > 0) {
      const firstHit = match[0];
      pushUnique({
        ruleName: kw.label,
        kind: 'keyword',
        rawMatch: firstHit,
        maskedMatch: firstHit,
        suggestedCategory: kw.category,
        riskLevel: kw.risk,
        suggestedPermission: kw.risk === 'high' ? 'clear_delete' : 'restricted',
        reason: kw.reason,
      });
    }
  }

  // Sort high -> medium -> low
  const rank: Record<RiskLevel, number> = { high: 0, medium: 1, low: 2 };
  return findings.sort((a, b) => rank[a.riskLevel] - rank[b.riskLevel]);
}

function hashString(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  return hash;
}

export const SAMPLE_SCAN_PROMPT = `Hi, please review my draft resume and API integration note before my interview.
Contact: maya.patel@example.com | Phone: +1 (415) 555-0194
Draft repo: https://docs.example.com/private-architecture-spec
Test key (sample): sk-example_1234567890abcdefghijklmnop
Note: My salary expectation and NDA contract summary are attached as a PDF.`;
