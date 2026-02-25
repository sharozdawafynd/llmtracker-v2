import { prisma } from '../prisma';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { config } from '../config';

interface ScanProgress {
  total: number;
  completed: number;
  scanReportId: string;
  workspaceId: string;
  status: 'running' | 'completed' | 'failed';
  startedAt: number;
}

const PROGRESS_DIR = path.join(os.tmpdir(), 'llmtracker-aio');
const OPENAI_API_KEY = config.openaiApiKey;

function ensureProgressDir() {
  if (!fs.existsSync(PROGRESS_DIR)) {
    fs.mkdirSync(PROGRESS_DIR, { recursive: true });
  }
}

function getProgressPath(workspaceId: string): string {
  return path.join(PROGRESS_DIR, `${workspaceId}.json`);
}

export function getAioScanProgress(workspaceId: string): ScanProgress | null {
  try {
    const filePath = getProgressPath(workspaceId);
    if (!fs.existsSync(filePath)) return null;
    const data = fs.readFileSync(filePath, 'utf8');
    const progress: ScanProgress = JSON.parse(data);
    if (Date.now() - progress.startedAt > 10 * 60 * 1000 && progress.status === 'running') {
      progress.status = 'failed';
      saveProgress(workspaceId, progress);
    }
    return progress;
  } catch {
    return null;
  }
}

function saveProgress(workspaceId: string, progress: ScanProgress) {
  ensureProgressDir();
  fs.writeFileSync(getProgressPath(workspaceId), JSON.stringify(progress));
}

const AIO_CONCURRENCY = 3;

async function callOpenAIFast(message: string): Promise<string> {
  try {
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${OPENAI_API_KEY}`,
      },
      body: JSON.stringify({
        model: 'gpt-4o-mini',
        messages: [{ role: 'user', content: message }],
        max_tokens: 2048,
      }),
      signal: AbortSignal.timeout(45000),
    });
    if (!res.ok) return 'ERROR: OpenAI API ' + res.status;
    const data = await res.json();
    return data.choices?.[0]?.message?.content || '';
  } catch (e: any) {
    return 'ERROR: ' + e.message;
  }
}

async function discoverKeywords(domain: string): Promise<string[]> {
  const cleanDomain = domain.toLowerCase().replace(/^www\./, '');
  const prompt = `I need SEO keyword research for the website "${cleanDomain}". Generate 15 short search queries (2-5 words each) that people type into Google related to what this website offers. Focus on:
- Product/service keywords (e.g. "image upscaler", "photo enhancer")
- Comparison keywords (e.g. "best image upscaler")
- How-to keywords (e.g. "how to upscale image")
- Brand keywords (e.g. "${cleanDomain} review")

Return ONLY a JSON array of strings, no markdown, no code fences. Example: ["image upscaler", "upscale photo online", "best AI image enhancer"]`;

  const result = await callOpenAIFast(prompt);
  if (result.startsWith('ERROR:')) {
    console.error('[quick-aio] Keyword discovery failed:', result);
    return [];
  }

  try {
    const cleaned = result.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    const parsed = JSON.parse(cleaned);
    if (Array.isArray(parsed)) {
      return parsed.filter((k: any) => typeof k === 'string' && k.length > 2 && k.length < 100).slice(0, 20);
    }
  } catch (e) {
    console.error('[quick-aio] Failed to parse keywords:', e);
  }
  return [];
}

async function getKeywordsForWorkspace(workspaceId: string, domain: string): Promise<string[]> {
  const completedReports = await prisma.scanReport.findMany({
    where: { workspaceId, status: 'completed' },
    orderBy: { createdAt: 'desc' },
    select: { id: true },
    take: 5,
  });

  if (completedReports.length > 0) {
    const reportIds = completedReports.map((r) => r.id);
    const mentions = await prisma.mention.findMany({
      where: { scanReportId: { in: reportIds } },
      select: { keyword: true },
      distinct: ['keyword'],
    });

    const keywords = mentions
      .map((m) => m.keyword)
      .filter((k) => k.length > 2 && k.length < 100);

    if (keywords.length >= 3) {
      console.log(`[quick-aio] Found ${keywords.length} keywords from ${completedReports.length} completed scans`);
      if (keywords.length < 8) {
        console.log('[quick-aio] Supplementing with discovered keywords...');
        const discovered = await discoverKeywords(domain);
        const allKeywords = new Set([...keywords, ...discovered]);
        return Array.from(allKeywords).slice(0, 20);
      }
      return keywords.slice(0, 20);
    }
  }

  console.log('[quick-aio] Not enough previous keywords, discovering...');
  return discoverKeywords(domain);
}

async function checkSingleAio(
  keyword: string,
  domains: string[]
): Promise<{
  keyword: string;
  hasAiOverview: boolean;
  citedDomains: string[];
  snippet: string | null;
  domainPresence: Record<string, boolean>;
}> {
  const prompt = `Search Google for "${keyword.replace(/"/g, '\\"')}" and check if there is an AI Overview at the top of the results. Return ONLY valid JSON (no markdown, no code fences): {"hasAiOverview": true/false, "citedDomains": ["domain1.com", "domain2.com"], "snippet": "brief 1-sentence summary of what the AI Overview says"}. If there is no AI Overview, return {"hasAiOverview": false, "citedDomains": [], "snippet": ""}. Only include domains that are actually linked/cited in the AI Overview box.`;

  const result = await callOpenAIFast(prompt);

  if (result.startsWith('ERROR:')) {
    return { keyword, hasAiOverview: false, citedDomains: [], snippet: null, domainPresence: {} };
  }

  try {
    const cleaned = result.replace(/```json\n?/g, '').replace(/```\n?/g, '').trim();
    const parsed = JSON.parse(cleaned);
    const citedDomains = (parsed.citedDomains || []).map((d: string) =>
      d.toLowerCase().replace(/^www\./, '').replace(/\/$/, '')
    );

    const domainPresence: Record<string, boolean> = {};
    for (const dom of domains) {
      const domClean = dom.toLowerCase().replace(/^www\./, '');
      domainPresence[dom] = citedDomains.some((cd: string) =>
        cd === domClean || cd.endsWith('.' + domClean) || domClean.endsWith('.' + cd)
      );
    }

    return {
      keyword,
      hasAiOverview: parsed.hasAiOverview === true,
      citedDomains,
      snippet: (parsed.snippet || '').substring(0, 500) || null,
      domainPresence,
    };
  } catch {
    return { keyword, hasAiOverview: false, citedDomains: [], snippet: null, domainPresence: {} };
  }
}

export async function runQuickAio(workspaceId: string, providedKeywords?: string[]): Promise<void> {
  const existing = getAioScanProgress(workspaceId);
  if (existing && existing.status === 'running') {
    return;
  }

  const workspace = await prisma.workspace.findUnique({
    where: { id: workspaceId },
    include: { competitors: true },
  });

  if (!workspace) {
    throw new Error('Workspace not found');
  }

  const domain = workspace.domain;
  const allDomains = [domain, ...workspace.competitors.map((c) => c.domain)];

  let keywords: string[];
  if (providedKeywords && providedKeywords.length > 0) {
    keywords = providedKeywords;
    console.log(`[quick-aio] Using ${keywords.length} provided keywords (from GSC)`);
  } else {
    console.log(`[quick-aio] Getting keywords for workspace ${workspaceId} (domain: ${domain})...`);
    keywords = await getKeywordsForWorkspace(workspaceId, domain);
  }

  if (keywords.length === 0) {
    throw new Error('No keywords found');
  }

  console.log(`[quick-aio] Found ${keywords.length} keywords: ${keywords.slice(0, 5).join(', ')}${keywords.length > 5 ? '...' : ''}`);

  const scanReport = await prisma.scanReport.create({
    data: {
      workspaceId,
      status: 'running',
      totalQueries: keywords.length,
    },
  });

  const progressData: ScanProgress = {
    total: keywords.length,
    completed: 0,
    scanReportId: scanReport.id,
    workspaceId,
    status: 'running',
    startedAt: Date.now(),
  };
  saveProgress(workspaceId, progressData);

  console.log(`[quick-aio] Starting AIO scan for ${domain} with ${keywords.length} keywords`);

  try {
    for (let i = 0; i < keywords.length; i += AIO_CONCURRENCY) {
      const batch = keywords.slice(i, i + AIO_CONCURRENCY);
      console.log(`[quick-aio] Processing batch ${Math.floor(i / AIO_CONCURRENCY) + 1}: ${batch.join(', ')}`);

      const results = await Promise.allSettled(
        batch.map((kw) => checkSingleAio(kw, allDomains))
      );

      for (const result of results) {
        if (result.status === 'fulfilled') {
          const r = result.value;
          console.log(`[quick-aio] Result for "${r.keyword}": hasAIO=${r.hasAiOverview}, cited=${r.citedDomains.join(',')}`);
          await prisma.aiOverview.create({
            data: {
              scanReportId: scanReport.id,
              keyword: r.keyword,
              hasAiOverview: r.hasAiOverview,
              citedDomains: JSON.stringify(r.citedDomains),
              snippet: r.snippet,
              domainPresence: JSON.stringify(r.domainPresence),
            },
          });
        } else {
          console.error(`[quick-aio] Failed result:`, result.reason);
        }

        const currentProgress = getAioScanProgress(workspaceId);
        if (currentProgress) {
          currentProgress.completed++;
          saveProgress(workspaceId, currentProgress);
        }
      }
    }

    await prisma.scanReport.update({
      where: { id: scanReport.id },
      data: { status: 'completed', completedAt: new Date() },
    });

    const finalProgress = getAioScanProgress(workspaceId);
    if (finalProgress) {
      finalProgress.status = 'completed';
      saveProgress(workspaceId, finalProgress);
    }

    console.log(`[quick-aio] Completed AIO scan for ${domain}`);
  } catch (error) {
    console.error('[quick-aio] Scan failed:', error);

    await prisma.scanReport.update({
      where: { id: scanReport.id },
      data: { status: 'failed', completedAt: new Date() },
    });

    const failProgress = getAioScanProgress(workspaceId);
    if (failProgress) {
      failProgress.status = 'failed';
      saveProgress(workspaceId, failProgress);
    }
  }
}
