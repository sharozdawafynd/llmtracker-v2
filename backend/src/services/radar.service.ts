import { exec } from 'child_process';
import fs from 'fs';
import path from 'path';
import { prisma } from '../prisma';
import { config } from '../config';

/**
 * Strip lone UTF-16 surrogates from LLM response text.
 */
function sanitizeStr(str: string | null | undefined): string | null {
  if (str == null) return null;
  let out = '';
  for (let i = 0; i < str.length; i++) {
    const code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        out += str[i] + str[i + 1];
        i++;
      }
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      // lone low surrogate — drop it
    } else {
      out += str[i];
    }
  }
  return out;
}

const STUCK_SCAN_MINUTES = 70;

async function recoverStuckScans() {
  const cutoff = new Date(Date.now() - STUCK_SCAN_MINUTES * 60 * 1000);
  const stuckScans = await prisma.scanReport.updateMany({
    where: {
      status: 'running',
      createdAt: { lt: cutoff },
    },
    data: {
      status: 'failed',
      completedAt: new Date(),
    },
  });
  if (stuckScans.count > 0) {
    console.log(`[radar] Recovered ${stuckScans.count} stuck scan(s)`);
  }
}

// Run recovery on module load
recoverStuckScans().catch(console.error);

const RADAR_DIR = config.radarDir || path.join(process.cwd(), 'radar-worker');
const MAX_CONCURRENT = 5;
const CACHE_HOURS = 24;
let activeScanCount = 0;

interface ScanConfig {
  domains: string[];
  keywords: string[];
  auto_discover: boolean;
  max_keywords: number;
}

async function findCachedScan(domain: string, excludeWorkspaceId?: string) {
  const cacheTime = new Date(Date.now() - CACHE_HOURS * 60 * 60 * 1000);
  const normalizedDomain = domain.toLowerCase().replace(/^www\./, '');

  const workspaces = await prisma.workspace.findMany({
    where: {
      NOT: excludeWorkspaceId ? { id: excludeWorkspaceId } : undefined,
    },
    select: { id: true, domain: true },
  });

  const matchingWorkspaceIds = workspaces
    .filter((w) => w.domain.toLowerCase().replace(/^www\./, '') === normalizedDomain)
    .map((w) => w.id);

  if (matchingWorkspaceIds.length === 0) return null;

  const cachedReport = await prisma.scanReport.findFirst({
    where: {
      workspaceId: { in: matchingWorkspaceIds },
      status: 'completed',
      createdAt: { gte: cacheTime },
    },
    orderBy: { createdAt: 'desc' },
    include: {
      mentions: true,
      prompts: true,
      aiOverviews: true,
    },
  });

  return cachedReport;
}

async function copyCachedResults(cachedReport: any, newWorkspaceId: string): Promise<string> {
  const newReport = await prisma.scanReport.create({
    data: {
      workspaceId: newWorkspaceId,
      status: 'completed',
      visibilityScore: cachedReport.visibilityScore,
      presenceRate: cachedReport.presenceRate,
      shareOfVoice: cachedReport.shareOfVoice,
      avgRank: cachedReport.avgRank,
      totalMentions: cachedReport.totalMentions,
      totalQueries: cachedReport.totalQueries,
      scanDuration: cachedReport.scanDuration,
      reportJson: cachedReport.reportJson,
      completedAt: new Date(),
    },
  });

  if (cachedReport.mentions.length > 0) {
    await prisma.mention.createMany({
      data: cachedReport.mentions.map((m: any) => ({
        scanReportId: newReport.id,
        llm: m.llm,
        keyword: m.keyword,
        query: m.query,
        domain: m.domain,
        snippet: m.snippet,
        position: m.position,
        sentiment: m.sentiment,
        usageType: m.usageType,
        rank: m.rank,
        funnelStage: m.funnelStage,
        sourceDomains: m.sourceDomains,
        found: m.found,
        pages: m.pages,
      })),
    });
  }

  if (cachedReport.prompts.length > 0) {
    await prisma.prompt.createMany({
      data: cachedReport.prompts.map((p: any) => ({
        scanReportId: newReport.id,
        keyword: p.keyword,
        query: p.query,
        funnelStage: p.funnelStage,
        mentionCount: p.mentionCount,
        citationCount: p.citationCount,
        avgPosition: p.avgPosition,
        competitors: p.competitors,
      })),
    });
  }

  if (cachedReport.aiOverviews.length > 0) {
    await prisma.aiOverview.createMany({
      data: cachedReport.aiOverviews.map((aio: any) => ({
        scanReportId: newReport.id,
        keyword: aio.keyword,
        hasAiOverview: aio.hasAiOverview,
        citedDomains: aio.citedDomains,
        snippet: aio.snippet,
        domainPresence: aio.domainPresence,
      })),
    });
  }

  console.log(`[cache] Copied scan results from ${cachedReport.id} to ${newReport.id}`);
  return newReport.id;
}

export async function triggerScan(
  workspaceId: string,
  domain: string,
  keywords: string[],
  competitors: string[],
  forceRefresh: boolean = false
): Promise<string> {
  if (!forceRefresh) {
    const cachedReport = await findCachedScan(domain, workspaceId);
    if (cachedReport) {
      console.log(`[cache] Found cached scan for ${domain}, copying results...`);
      return copyCachedResults(cachedReport, workspaceId);
    }
  }

  if (activeScanCount >= MAX_CONCURRENT) {
    throw new Error('Maximum concurrent scans reached. Please try again later.');
  }

  const report = await prisma.scanReport.create({
    data: {
      workspaceId,
      status: 'running',
    },
  });

  runScan(report.id, domain, keywords, competitors).catch(console.error);

  return report.id;
}

async function runScan(
  reportId: string,
  domain: string,
  keywords: string[],
  competitors: string[]
) {
  activeScanCount++;

  const scanDir = `/tmp/llmtracker-scan-${reportId}`;
  const scanDataDir = path.join(scanDir, 'data');
  const scanHistoryDir = path.join(scanDataDir, 'history');

  try {
    fs.mkdirSync(scanHistoryDir, { recursive: true });
    fs.copyFileSync(
      path.join(RADAR_DIR, 'scan.js'),
      path.join(scanDir, 'scan.js')
    );

    const scanConfig: ScanConfig = {
      domains: [domain, ...competitors],
      keywords: keywords.length > 0 ? keywords : [],
      auto_discover: keywords.length === 0,
      max_keywords: 5,
    };

    fs.writeFileSync(
      path.join(scanDataDir, 'config.json'),
      JSON.stringify(scanConfig, null, 2)
    );

    await new Promise<void>((resolve, reject) => {
      const logPath = path.join(scanDir, 'output.log');
      const scanScript = path.join(scanDir, 'scan.js');
      const prefix = process.platform === 'linux' ? 'setsid ' : '';
      exec(
        `${prefix}node ${scanScript} > ${logPath} 2>&1`,
        {
          cwd: scanDir,
          env: { ...process.env },
          timeout: 60 * 60 * 1000,
          maxBuffer: 50 * 1024 * 1024,
        },
        (error) => {
          if (error) reject(error);
          else resolve();
        }
      );
    });

    const reportPath = path.join(scanDataDir, 'latest-report.json');
    const reportJson = fs.readFileSync(reportPath, 'utf8');
    const data = JSON.parse(reportJson);

    const domainScore = data.domain_scores?.[domain] || {};

    await prisma.scanReport.update({
      where: { id: reportId },
      data: {
        status: 'completed',
        visibilityScore: domainScore.visibility_score ?? null,
        presenceRate: domainScore.presence_rate ?? null,
        shareOfVoice: domainScore.share_of_voice ?? null,
        avgRank: domainScore.average_rank ?? null,
        totalMentions: domainScore.total_mentions ?? 0,
        totalQueries: data.queries_run ?? 0,
        scanDuration: data.scan_duration_seconds ?? null,
        reportJson,
        completedAt: new Date(),
      },
    });

    const mentions = data.mentions || [];
    if (mentions.length > 0) {
      await prisma.mention.createMany({
        data: mentions.map((m: any) => ({
          scanReportId: reportId,
          llm: m.llm,
          keyword: sanitizeStr(m.keyword),
          query: sanitizeStr(m.query),
          domain: m.domain,
          snippet: sanitizeStr(m.snippet)?.substring(0, 2000),
          position: m.position,
          sentiment: m.sentiment,
          usageType: m.usage_type,
          rank: m.rank,
          funnelStage: m.funnel_stage,
          sourceDomains: JSON.stringify(m.source_domains || []),
          found: m.found !== false,
          pages: JSON.stringify(m.pages || []),
        })),
      });
    }

    const aiOverviews = data.ai_overviews || [];
    if (aiOverviews.length > 0) {
      await prisma.aiOverview.createMany({
        data: aiOverviews.map((aio: any) => ({
          scanReportId: reportId,
          keyword: aio.keyword,
          hasAiOverview: aio.hasAiOverview === true,
          citedDomains: JSON.stringify(aio.citedDomains || []),
          snippet: sanitizeStr(aio.snippet)?.substring(0, 500) || null,
          domainPresence: JSON.stringify(aio.domainPresence || {}),
        })),
      });
    }

    const queryMap = new Map<string, any>();
    for (const m of mentions) {
      const key = m.query;
      if (!queryMap.has(key)) {
        queryMap.set(key, {
          keyword: m.keyword,
          query: m.query,
          funnelStage: m.funnel_stage,
          mentionCount: 0,
          citationCount: 0,
          positions: [] as number[],
          competitors: new Set<string>(),
        });
      }
      const entry = queryMap.get(key)!;
      if (m.found) entry.mentionCount++;
      if (m.usage_type === 'cited') entry.citationCount++;
      if (m.rank) entry.positions.push(m.rank);
      if (m.domain !== domain) entry.competitors.add(m.domain);
    }

    const promptData = [...queryMap.values()].map((v: any) => ({
      scanReportId: reportId,
      keyword: v.keyword,
      query: v.query,
      funnelStage: v.funnelStage,
      mentionCount: v.mentionCount,
      citationCount: v.citationCount,
      avgPosition:
        v.positions.length > 0
          ? v.positions.reduce((a: number, b: number) => a + b, 0) /
            v.positions.length
          : null,
      competitors: JSON.stringify([...v.competitors]),
    }));
    if (promptData.length > 0) {
      await prisma.prompt.createMany({ data: promptData });
    }
  } catch (error) {
    await prisma.scanReport.update({
      where: { id: reportId },
      data: {
        status: 'failed',
        completedAt: new Date(),
      },
    });
    console.error('Scan failed:', error);
  } finally {
    activeScanCount--;
    try {
      fs.rmSync(scanDir, { recursive: true, force: true });
    } catch {}
  }
}

export async function getLatestReport(workspaceId: string) {
  return prisma.scanReport.findFirst({
    where: { workspaceId, status: 'completed' },
    orderBy: { createdAt: 'desc' },
    include: {
      mentions: true,
      prompts: true,
      aiOverviews: true,
    },
  });
}

export async function getScanHistory(workspaceId: string) {
  return prisma.scanReport.findMany({
    where: { workspaceId },
    orderBy: { createdAt: 'desc' },
    take: 20,
    select: {
      id: true,
      status: true,
      visibilityScore: true,
      totalMentions: true,
      createdAt: true,
      completedAt: true,
    },
  });
}
