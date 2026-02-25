import { prisma } from '../prisma';

export async function getActiveWorkspace(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { activeWorkspaceId: true },
  });

  if (user?.activeWorkspaceId) {
    const workspace = await prisma.workspace.findFirst({
      where: { id: user.activeWorkspaceId, userId },
      include: { integrations: true, competitors: true },
    });
    if (workspace) return workspace;
  }

  // Fallback to first workspace
  return prisma.workspace.findFirst({
    where: { userId },
    include: { integrations: true, competitors: true },
    orderBy: { createdAt: 'asc' },
  });
}

export async function getWorkspaceForUser(userId: string) {
  return prisma.workspace.findFirst({
    where: { userId },
    include: { competitors: true },
    orderBy: { createdAt: 'desc' },
  });
}

export async function getVisibilityData(workspaceId: string) {
  const reports = await prisma.scanReport.findMany({
    where: { workspaceId, status: 'completed' },
    orderBy: { createdAt: 'desc' },
    take: 30,
    select: {
      id: true,
      visibilityScore: true,
      presenceRate: true,
      shareOfVoice: true,
      avgRank: true,
      totalMentions: true,
      totalQueries: true,
      reportJson: true,
      createdAt: true,
    },
  });

  return reports;
}

export async function getMentionsData(reportId: string, domain?: string) {
  const where: any = { scanReportId: reportId };
  if (domain) where.domain = domain;

  return prisma.mention.findMany({
    where,
    orderBy: { createdAt: 'desc' },
  });
}

export async function getPromptsData(reportId: string) {
  return prisma.prompt.findMany({
    where: { scanReportId: reportId },
    orderBy: { mentionCount: 'desc' },
  });
}

export function parseReportJson(reportJson: string | null) {
  if (!reportJson) return null;
  try {
    return JSON.parse(reportJson);
  } catch {
    return null;
  }
}

export function calculateTrend(reports: { visibilityScore: number | null; createdAt: Date }[]) {
  return reports
    .filter((r) => r.visibilityScore !== null)
    .map((r) => ({
      date: r.createdAt.toISOString().split('T')[0],
      score: r.visibilityScore!,
    }))
    .reverse();
}

export function extractCompetitorRankings(reportJson: any, primaryDomain: string) {
  if (!reportJson?.domain_scores) return [];

  return Object.entries(reportJson.domain_scores)
    .map(([domain, scores]: [string, any]) => ({
      domain,
      isPrimary: domain === primaryDomain,
      visibilityScore: scores.visibility_score ?? 0,
      presenceRate: scores.presence_rate ?? 0,
      shareOfVoice: scores.share_of_voice ?? 0,
      totalMentions: scores.total_mentions ?? 0,
      avgRank: scores.average_rank ?? 0,
      sentiment: scores.sentiment ?? { positive: 0, neutral: 0, negative: 0 },
      perLlm: scores.per_llm ?? {},
    }))
    .sort((a, b) => b.visibilityScore - a.visibilityScore);
}

export function extractSourceDomains(reportJson: any, domain: string) {
  if (!reportJson?.source_domains?.[domain]) return [];
  const sources = reportJson.source_domains[domain];
  if (typeof sources !== 'object') return [];

  return Object.entries(sources)
    .map(([source, count]: [string, any]) => ({
      source,
      count: typeof count === 'number' ? count : 0,
    }))
    .sort((a, b) => b.count - a.count);
}
