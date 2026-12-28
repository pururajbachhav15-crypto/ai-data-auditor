export type DataCategory =
  | 'Personal Details'
  | 'Project Info'
  | 'Work/Resume'
  | 'PDFs/Documents'
  | 'Financial/Sensitive'
  | 'Login/Email';

export const DATA_CATEGORIES: DataCategory[] = [
  'Personal Details',
  'Project Info',
  'Work/Resume',
  'PDFs/Documents',
  'Financial/Sensitive',
  'Login/Email',
];

export type PermissionState = 'allowed' | 'restricted' | 'clear_delete';

export type SiteStatus = 'active' | 'needs_clearing' | 'deleted';

export type SiteKind = 'major' | 'website' | 'app';

export type RiskLevel = 'low' | 'medium' | 'high';

export type RecordSource = 'manual' | 'quick_add' | 'bookmark_import' | 'scanner' | 'demo';

export interface DeletionChecklistItem {
  id: string;
  label: string;
  detail?: string;
  done: boolean;
}

export interface AISite {
  id: string;
  name: string;
  url: string;
  domain: string;
  kind: SiteKind;
  dateVisited: string; // YYYY-MM-DD
  lastReviewedAt: string; // ISO date or YYYY-MM-DD
  accountEmail: string;
  dataTypesShared: DataCategory[];
  status: SiteStatus;
  source: RecordSource;
  notes: string;
  checklist: DeletionChecklistItem[];
}

export interface VaultItem {
  id: string;
  siteId: string;
  title: string;
  value: string;
  category: DataCategory;
  permission: PermissionState;
  riskLevel: RiskLevel;
  source: RecordSource;
  createdAt: string;
  updatedAt: string;
}

export interface VaultSettings {
  autoLockMinutes: 0 | 1 | 5 | 15 | 30;
  lockOnTabSwitch: boolean;
  lockOnTabGraceSeconds: 0 | 15 | 30;
  forgottenThresholdDays: number;
  demoDataActive: boolean;
}

export interface VaultMeta {
  createdAt: string;
  updatedAt: string;
  lastBackupAt?: string;
}

export interface DecryptedVault {
  sites: AISite[];
  items: VaultItem[];
  settings: VaultSettings;
  meta: VaultMeta;
}

export interface EncryptedPayload {
  iv: string; // base64, 12 random bytes
  ciphertext: string; // base64, AES-256-GCM ciphertext + 128-bit auth tag
}

export interface VaultEnvelope {
  format: 'ai-data-auditor-vault';
  version: 1;
  kdf: {
    name: 'PBKDF2';
    hash: 'SHA-256';
    salt: string; // base64, >= 16 bytes (we use 32 bytes)
    iterations: number; // >= 310000 (we use 320000)
  };
  cipher: 'AES-256-GCM';
  canary: EncryptedPayload;
  sites: Record<string, EncryptedPayload>;
  records: Record<string, EncryptedPayload>;
  settings: EncryptedPayload;
  meta: EncryptedPayload;
}

export interface BackupEnvelope {
  format: 'ai-data-auditor-backup';
  version: 1;
  exportedAt: string;
  kdf: {
    name: 'PBKDF2';
    hash: 'SHA-256';
    salt: string;
    iterations: number;
  };
  cipher: 'AES-256-GCM';
  payload: EncryptedPayload;
}

export interface MajorAIPreset {
  name: string;
  url: string;
  domain: string;
  kind: SiteKind;
  shortCode: string;
  checklist: { label: string; detail: string }[];
}

export const DEFAULT_CHECKLIST_TEMPLATES: { label: string; detail: string }[] = [
  {
    label: 'Export any useful chat history or notes',
    detail: 'Save a local copy before deleting conversations or accounts.',
  },
  {
    label: 'Disable model training & chat memory',
    detail: 'Open Privacy or Data Controls settings and turn off data sharing.',
  },
  {
    label: 'Delete all individual chats & uploaded files',
    detail: 'Clear conversation history, attachments, and saved prompts.',
  },
  {
    label: 'Revoke Google / Apple / SSO permissions',
    detail: 'Remove third-party sign-in access inside your main account security page.',
  },
  {
    label: 'Request account deletion & save confirmation',
    detail: 'Delete the account completely and verify the confirmation email.',
  },
];

export const MAJOR_AI_PRESETS: MajorAIPreset[] = [
  {
    name: 'ChatGPT',
    url: 'https://chatgpt.com',
    domain: 'chatgpt.com',
    kind: 'major',
    shortCode: 'GP',
    checklist: [
      { label: 'Turn off "Improve the model for everyone"', detail: 'Settings → Data Controls → turn off training toggle.' },
      { label: 'Clear saved Memory entries', detail: 'Settings → Personalization → Manage Memory → Clear.' },
      { label: 'Delete shared links & uploaded files', detail: 'Settings → Data Controls → Shared Links → Delete all.' },
      { label: 'Delete all chats or Archive/Clear history', detail: 'Settings → Data Controls → Delete all chats.' },
      { label: 'Export data / Delete OpenAI account if unused', detail: 'Settings → Data Controls → Export data or Delete account.' },
    ],
  },
  {
    name: 'Gemini',
    url: 'https://gemini.google.com',
    domain: 'gemini.google.com',
    kind: 'major',
    shortCode: 'GM',
    checklist: [
      { label: 'Pause Gemini Apps Activity', detail: 'Activity → Gemini Apps Activity → Turn off.' },
      { label: 'Delete past prompts & uploaded files', detail: 'myactivity.google.com → Gemini Apps Activity → Delete All Time.' },
      { label: 'Review connected Workspace extensions', detail: 'Settings → Extensions → disable Drive, Gmail, or Docs access.' },
      { label: 'Remove saved personal instructions', detail: 'Settings → Saved info → delete sensitive entries.' },
    ],
  },
  {
    name: 'Claude',
    url: 'https://claude.ai',
    domain: 'claude.ai',
    kind: 'major',
    shortCode: 'CL',
    checklist: [
      { label: 'Export conversations & project knowledge', detail: 'Settings → Privacy → Export Data.' },
      { label: 'Delete uploaded project documents & artifacts', detail: 'Open Projects → remove PDFs, resumes, and notes.' },
      { label: 'Clear chat history', detail: 'Delete sensitive conversations individually or in bulk.' },
      { label: 'Revoke OAuth login / Delete account', detail: 'Settings → Account → Delete Account.' },
    ],
  },
  {
    name: 'DeepSeek',
    url: 'https://chat.deepseek.com',
    domain: 'chat.deepseek.com',
    kind: 'major',
    shortCode: 'DS',
    checklist: [
      { label: 'Export needed outputs locally', detail: 'Copy out reference code or notes before deleting.' },
      { label: 'Turn off data improvement opt-in', detail: 'Settings → Data Controls → disable model improvement.' },
      { label: 'Delete all chats & uploaded files', detail: 'Settings → Data Controls → Delete all chats.' },
      { label: 'Delete account & revoke SSO', detail: 'Settings → Account → Delete account, then remove Google sign-in.' },
    ],
  },
  {
    name: 'Copilot',
    url: 'https://copilot.microsoft.com',
    domain: 'copilot.microsoft.com',
    kind: 'major',
    shortCode: 'CP',
    checklist: [
      { label: 'Clear Copilot activity history', detail: 'account.microsoft.com/privacy → Copilot → Clear activity history.' },
      { label: 'Disable personalization & training toggles', detail: 'Settings → Privacy → turn off model training on text/voice.' },
      { label: 'Check linked Microsoft 365 file access', detail: 'Review OneDrive/Outlook permissions granted to Copilot.' },
      { label: 'Revoke third-party connectors', detail: 'Settings → Plugins / Actions → disable unused links.' },
    ],
  },
  {
    name: 'Perplexity',
    url: 'https://www.perplexity.ai',
    domain: 'perplexity.ai',
    kind: 'major',
    shortCode: 'PX',
    checklist: [
      { label: 'Disable AI Data Retention', detail: 'Settings → Account → turn off AI Data Retention.' },
      { label: 'Remove Profile personal context', detail: 'Settings → AI Profile → clear stored details.' },
      { label: 'Delete threads & Space documents', detail: 'Delete Spaces and uploaded PDFs.' },
      { label: 'Delete account if inactive', detail: 'Settings → Account → Delete Account.' },
    ],
  },
];

export function buildChecklistForSite(name: string): DeletionChecklistItem[] {
  const normalized = name.trim().toLowerCase();
  const preset = MAJOR_AI_PRESETS.find((p) => normalized.includes(p.name.toLowerCase()));
  const templates = preset ? preset.checklist : DEFAULT_CHECKLIST_TEMPLATES;
  return templates.map((t, index) => ({
    id: `chk-${Date.now().toString(36)}-${index}`,
    label: t.label,
    detail: t.detail,
    done: false,
  }));
}

export const DEFAULT_SETTINGS: VaultSettings = {
  autoLockMinutes: 5,
  lockOnTabSwitch: true,
  lockOnTabGraceSeconds: 0,
  forgottenThresholdDays: 30,
  demoDataActive: false,
};

export type AppTab = 'dashboard' | 'tracker' | 'transfer' | 'scanner' | 'settings';
