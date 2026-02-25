import { config } from '../config';
import { rateLimit } from '../middleware/rate-limit';

const cache = new Map<string, { competitors: string[]; ts: number }>();
const CACHE_TTL = 30 * 60 * 1000;

function extractCompetitors(text: string): string[] | null {
  const match = text.match(/\[[\s\S]*?\]/);
  if (!match) return null;
  try {
    const arr = JSON.parse(match[0]);
    if (!Array.isArray(arr) || !arr.length) return null;
    const cleaned = arr
      .map((d: any) =>
        String(d)
          .toLowerCase()
          .replace(/^https?:\/\//, '')
          .replace(/^www\./, '')
          .replace(/\/.*$/, '')
          .trim(),
      )
      .filter((d: string) => d.includes('.'));
    return cleaned.length ? cleaned : null;
  } catch {
    return null;
  }
}

async function fetchSiteContext(domain: string): Promise<string> {
  try {
    const res = await fetch(`https://${domain}`, {
      signal: AbortSignal.timeout(5000),
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; LLMTracker/1.0)' },
    });
    const html = await res.text();

    const title = html.match(/<title[^>]*>([^<]+)<\/title>/i)?.[1]?.trim() || '';
    const metaDesc = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']{20,})["']/i)?.[1]?.trim()
      || html.match(/<meta[^>]+content=["']([^"']{20,})["'][^>]+name=["']description["']/i)?.[1]?.trim() || '';
    const ogDesc = html.match(/<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']{20,})["']/i)?.[1]?.trim()
      || html.match(/<meta[^>]+content=["']([^"']{20,})["'][^>]+property=["']og:description["']/i)?.[1]?.trim() || '';

    const headings = [...html.matchAll(/<h[123][^>]*>([^<]{10,})<\/h[123]>/gi)]
      .map(m => m[1].replace(/<[^>]+>/g, '').trim())
      .filter(h => h.length > 10 && h.length < 150)
      .slice(0, 5)
      .join('; ');

    const bodyText = html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .substring(0, 600);

    const parts = [title, ogDesc || metaDesc, headings, bodyText].filter(Boolean);
    return parts.join(' — ').substring(0, 800);
  } catch {
    return '';
  }
}

async function suggestViaOpenAI(clean: string, siteContext?: string): Promise<string[] | null> {
  if (!config.openaiApiKey) return null;

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${config.openaiApiKey}`,
    },
    body: JSON.stringify({
      model: 'gpt-4o-mini',
      messages: [
        {
          role: 'system',
          content: 'You are a business analyst expert. When given a domain name, you first think about what that business actually does, then identify its most relevant direct competitors.',
        },
        {
          role: 'user',
          content: siteContext
            ? `"${clean}" is a website: ${siteContext}\n\nBased on what this business does, list exactly 5 direct competitor website domains. Return ONLY a JSON array: ["a.com","b.com","c.com","d.com","e.com"]`
            : `What does "${clean}" do as a business? Based on that, list exactly 5 direct competitor website domains. Return ONLY a JSON array: ["a.com","b.com","c.com","d.com","e.com"]`,
        },
      ],
      max_tokens: 300,
      temperature: 0.3,
    }),
    signal: AbortSignal.timeout(10000),
  });

  if (!res.ok) {
    console.error('[suggest] OpenAI error:', res.status);
    return null;
  }

  const data = await res.json();
  const text: string = data?.choices?.[0]?.message?.content || '';
  return extractCompetitors(text);
}

async function suggestViaGemini(clean: string): Promise<string[] | null> {
  if (!config.geminiApiKey) return null;

  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${config.geminiApiKey}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: `List exactly 5 direct competitor website domains for "${clean}". Return ONLY a JSON array of domains, nothing else: ["a.com","b.com","c.com","d.com","e.com"]` }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 200 },
      }),
      signal: AbortSignal.timeout(8000),
    },
  );

  if (!res.ok) {
    console.error('[suggest] Gemini error:', res.status);
    return null;
  }

  const data = await res.json();
  const text: string = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  return extractCompetitors(text);
}

export async function suggestCompetitors(domain: string, ip: string): Promise<{ competitors?: string[]; cached?: boolean; error?: string }> {
  if (!rateLimit(ip, 10, 60 * 1000)) {
    return { error: 'Too many requests. Please wait.' };
  }

  const clean = domain
    .replace(/^https?:\/\//, '')
    .replace(/\/$/, '')
    .replace(/[^a-zA-Z0-9.-]/g, '');

  const cached = cache.get(clean);
  if (cached && Date.now() - cached.ts < CACHE_TTL) {
    return { competitors: cached.competitors, cached: true };
  }

  let competitors: string[] | null = null;

  const siteContext = await fetchSiteContext(clean);
  if (siteContext) console.log('[suggest] site context:', siteContext.substring(0, 100));

  try {
    competitors = await suggestViaOpenAI(clean, siteContext);
    if (competitors) {
      console.log('[suggest] found', competitors.length, 'competitors via OpenAI');
    }
  } catch (e: any) {
    console.error('[suggest] OpenAI failed:', e.message);
  }

  if (!competitors) {
    console.log('[suggest] OpenAI unavailable, falling back to Gemini...');
    try {
      competitors = await suggestViaGemini(clean);
      if (competitors) {
        console.log('[suggest] found', competitors.length, 'competitors via Gemini');
      }
    } catch (e: any) {
      console.error('[suggest] Gemini failed:', e.message);
    }
  }

  if (competitors && competitors.length > 0) {
    cache.set(clean, { competitors, ts: Date.now() });
    return { competitors };
  }

  return { error: 'Could not find competitors. Please try again.' };
}
