import { extractDomain, sanitizeHttpUrl } from './healthScore';

export interface ParsedBookmarkEntry {
  id: string;
  title: string;
  url: string;
  domain: string;
  dateVisited: string;
  isLikelyAI: boolean;
  matchReason: string;
}

const KNOWN_AI_DOMAINS: string[] = [
  'chatgpt.com',
  'chat.openai.com',
  'openai.com',
  'platform.openai.com',
  'gemini.google.com',
  'aistudio.google.com',
  'bard.google.com',
  'notebooklm.google.com',
  'claude.ai',
  'anthropic.com',
  'deepseek.com',
  'chat.deepseek.com',
  'copilot.microsoft.com',
  'perplexity.ai',
  'poe.com',
  'huggingface.co',
  'midjourney.com',
  'leonardo.ai',
  'runwayml.com',
  'suno.com',
  'udio.com',
  'elevenlabs.io',
  'character.ai',
  'groq.com',
  'chat.mistral.ai',
  'mistral.ai',
  'cohere.com',
  'gamma.app',
  'phind.com',
  'you.com',
  'cursor.com',
  'v0.dev',
  'replit.com',
  'bolt.new',
  'lovable.dev',
  'jasper.ai',
  'copy.ai',
  'writesonic.com',
  'quillbot.com',
  'grammarly.com',
  'otter.ai',
  'fireflies.ai',
  'krea.ai',
  'ideogram.ai',
  'pika.art',
  'luma.ai',
  'lumalabs.ai',
  'heygen.com',
  'synthesia.io',
  'descript.com',
  'tome.app',
  'consensus.app',
  'elicit.com',
  'scite.ai',
  'chatpdf.com',
  'humata.ai',
  'pdf.ai',
  'grok.com',
  'x.ai',
  'meta.ai',
  'qwen.ai',
  'kimi.ai',
  'manus.im',
  'openrouter.ai',
  'together.ai',
  'replicate.com',
  'blackbox.ai',
  'codeium.com',
  'windsurf.ai',
  'tabnine.com',
];

const AI_KEYWORD_REGEX =
  /\b(ai|gpt|llm|chatbot|copilot|assistant|summarizer|prompt|transcrib|pdf-?ai|write-?sonic|midjourney|claude|gemini|deepseek|perplexity|openai|anthropic)\b/i;

function classifyAI(domain: string, title: string, url: string): { isAI: boolean; reason: string } {
  const lowerDomain = domain.toLowerCase();
  const matchedDomain = KNOWN_AI_DOMAINS.find(
    (known) => lowerDomain === known || lowerDomain.endsWith(`.${known}`)
  );
  if (matchedDomain) {
    return { isAI: true, reason: 'Known AI service' };
  }
  if (lowerDomain.endsWith('.ai')) {
    return { isAI: true, reason: '.ai domain' };
  }
  if (/^ai\.|-ai\.|ai-/.test(lowerDomain)) {
    return { isAI: true, reason: 'AI domain pattern' };
  }
  if (AI_KEYWORD_REGEX.test(title) || AI_KEYWORD_REGEX.test(url)) {
    return { isAI: true, reason: 'AI keyword match' };
  }
  return { isAI: false, reason: 'General link' };
}

function titleFromDomain(domain: string): string {
  const part = domain.split('.')[0] || domain;
  return part.charAt(0).toUpperCase() + part.slice(1);
}

function epochToDate(raw: string | null | undefined): string {
  if (!raw) return new Date().toISOString().slice(0, 10);
  const num = Number(raw);
  if (!Number.isNaN(num) && num > 1_000_000_000) {
    const ms = num > 10_000_000_000 ? num : num * 1000;
    const d = new Date(ms);
    if (!Number.isNaN(d.getTime())) {
      return d.toISOString().slice(0, 10);
    }
  }
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

function parseCSVLine(line: string): string[] {
  const cols: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cols.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  cols.push(current.trim());
  return cols;
}

export function parseBookmarkOrHistoryFile(content: string, filename = ''): ParsedBookmarkEntry[] {
  const results: ParsedBookmarkEntry[] = [];
  const seenDomains = new Set<string>();
  const lowerName = filename.toLowerCase();

  const addEntry = (rawUrl: string, rawTitle: string, rawDate?: string | null) => {
    const safeUrl = sanitizeHttpUrl(rawUrl);
    if (!safeUrl) return;
    const domain = extractDomain(safeUrl);
    if (!domain || domain === 'unknown' || seenDomains.has(domain)) return;
    seenDomains.add(domain);

    const title = rawTitle.trim().slice(0, 80) || titleFromDomain(domain);
    const { isAI, reason } = classifyAI(domain, title, safeUrl);

    results.push({
      id: `imp-${results.length + 1}-${domain}`,
      title,
      url: safeUrl,
      domain,
      dateVisited: epochToDate(rawDate),
      isLikelyAI: isAI,
      matchReason: reason,
    });
  };

  // Safe HTML parsing via DOMParser (does not execute scripts or attach to document)
  const looksLikeHtml =
    lowerName.endsWith('.html') ||
    lowerName.endsWith('.htm') ||
    /<a\s+[^>]*href=/i.test(content);

  if (looksLikeHtml && typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(content, 'text/html');
    const anchors = doc.querySelectorAll('a[href]');
    anchors.forEach((a) => {
      const href = a.getAttribute('href') || '';
      const text = a.textContent || '';
      const addDate = a.getAttribute('add_date') || a.getAttribute('last_visit');
      addEntry(href, text, addDate);
    });
  } else if (lowerName.endsWith('.csv') || content.includes(',')) {
    const lines = content.split(/\r?\n/).filter((l) => l.trim().length > 0);
    lines.forEach((line) => {
      const cols = parseCSVLine(line);
      const urlColIndex = cols.findIndex((c) => /^https?:\/\//i.test(c));
      if (urlColIndex >= 0) {
        const url = cols[urlColIndex];
        const title = cols.find((c, idx) => idx !== urlColIndex && c.length > 0 && !/^\d{4}-\d{2}-\d{2}/.test(c)) || '';
        const dateCol = cols.find((c, idx) => idx !== urlColIndex && /^\d{4}-\d{2}-\d{2}/.test(c)) || null;
        addEntry(url, title, dateCol);
      }
    });
  } else {
    // Plain-text fallback: extract every http/https URL
    const lines = content.split(/\r?\n/);
    lines.forEach((line) => {
      const match = line.match(/https?:\/\/[^\s,;"'<>)]+/i);
      if (match) {
        const url = match[0];
        const rest = line.replace(url, '').replace(/[-|:,]+/g, ' ').trim();
        addEntry(url, rest);
      }
    });
  }

  // Sort likely AI sites first
  return results.sort((a, b) => Number(b.isLikelyAI) - Number(a.isLikelyAI) || a.title.localeCompare(b.title));
}
