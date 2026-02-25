const fs = require('fs');
const report = JSON.parse(fs.readFileSync('data/latest-report.json', 'utf8'));

const html = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>Radar Report - ${report.domains[0]}</title>
    <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f5f5f5; padding: 20px; }
        .container { max-width: 1200px; margin: 0 auto; }
        .header { background: linear-gradient(135deg, #667eea 0%, #764ba2 100%); color: white; padding: 40px; border-radius: 12px; margin-bottom: 30px; }
        .header h1 { font-size: 36px; margin-bottom: 10px; }
        .header .subtitle { opacity: 0.9; font-size: 18px; }
        .stats-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 20px; margin-bottom: 30px; }
        .stat-card { background: white; padding: 25px; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); }
        .stat-card .label { color: #666; font-size: 14px; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px; }
        .stat-card .value { font-size: 32px; font-weight: bold; color: #333; }
        .stat-card.primary .value { color: #667eea; }
        .stat-card.success .value { color: #10b981; }
        .stat-card.warning .value { color: #f59e0b; }
        .section { background: white; padding: 30px; border-radius: 12px; box-shadow: 0 2px 8px rgba(0,0,0,0.1); margin-bottom: 30px; }
        .section h2 { font-size: 24px; margin-bottom: 20px; color: #333; border-bottom: 2px solid #667eea; padding-bottom: 10px; }
        .mention { border-left: 4px solid #667eea; padding: 20px; margin-bottom: 20px; background: #f9fafb; border-radius: 8px; }
        .mention .query { font-size: 16px; font-weight: 600; color: #333; margin-bottom: 10px; }
        .mention .meta { display: flex; gap: 15px; flex-wrap: wrap; margin-bottom: 15px; font-size: 14px; }
        .mention .meta span { background: #e5e7eb; padding: 4px 12px; border-radius: 20px; }
        .mention .meta .positive { background: #d1fae5; color: #065f46; }
        .mention .meta .neutral { background: #e5e7eb; color: #374151; }
        .mention .meta .rank1 { background: #fef3c7; color: #92400e; font-weight: bold; }
        .mention .snippet { color: #666; font-size: 14px; line-height: 1.6; }
        .llm-breakdown { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 20px; }
        .llm-card { text-align: center; padding: 20px; background: #f9fafb; border-radius: 8px; }
        .llm-card .count { font-size: 48px; font-weight: bold; color: #667eea; }
        .llm-card .name { color: #666; margin-top: 10px; }
        .llm-card .stars { color: #fbbf24; font-size: 20px; margin-top: 5px; }
        @media print { body { background: white; } .section { box-shadow: none; } }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🎯 Radar Visibility Report</h1>
            <div class="subtitle">Domain: ${report.domains[0]} | Scan Date: ${new Date(report.timestamp).toLocaleString()}</div>
        </div>

        <div class="stats-grid">
            <div class="stat-card primary">
                <div class="label">Visibility Score</div>
                <div class="value">${report.domain_scores[report.domains[0]].visibility_score}/100</div>
            </div>
            <div class="stat-card success">
                <div class="label">Total Mentions</div>
                <div class="value">${report.total_mentions}</div>
            </div>
            <div class="stat-card warning">
                <div class="label">Queries Tested</div>
                <div class="value">${report.queries_run}</div>
            </div>
            <div class="stat-card">
                <div class="label">Presence Rate</div>
                <div class="value">${report.domain_scores[report.domains[0]].presence_rate}%</div>
            </div>
        </div>

        <div class="section">
            <h2>📊 Performance by LLM</h2>
            <div class="llm-breakdown">
                ${Object.entries(report.domain_scores[report.domains[0]].per_llm).map(([llm, count]) => `
                    <div class="llm-card">
                        <div class="count">${count}</div>
                        <div class="name">${llm}</div>
                        <div class="stars">${'⭐'.repeat(Math.min(5, Math.ceil(count/3)))}</div>
                    </div>
                `).join('')}
            </div>
        </div>

        <div class="section">
            <h2>💭 Sentiment Analysis</h2>
            <div style="display: flex; gap: 30px; justify-content: center; margin: 20px 0;">
                <div style="text-align: center;">
                    <div style="font-size: 36px; color: #10b981;">✅ ${report.domain_scores[report.domains[0]].sentiment.positive}</div>
                    <div style="color: #666; margin-top: 5px;">Positive</div>
                </div>
                <div style="text-align: center;">
                    <div style="font-size: 36px; color: #6b7280;">➖ ${report.domain_scores[report.domains[0]].sentiment.neutral}</div>
                    <div style="color: #666; margin-top: 5px;">Neutral</div>
                </div>
                <div style="text-align: center;">
                    <div style="font-size: 36px; color: #ef4444;">❌ ${report.domain_scores[report.domains[0]].sentiment.negative}</div>
                    <div style="color: #666; margin-top: 5px;">Negative</div>
                </div>
            </div>
        </div>

        <div class="section">
            <h2>📝 All Mentions (${report.mentions.length})</h2>
            ${report.mentions.map((m, i) => `
                <div class="mention">
                    <div class="query">[${i+1}/${report.mentions.length}] ${m.query}</div>
                    <div class="meta">
                        <span>${m.llm}</span>
                        <span class="rank1">Rank #${m.rank || 'N/A'}</span>
                        <span class="${m.sentiment}">${m.sentiment}</span>
                        <span>${m.usage_type}</span>
                        <span>${m.funnel_stage}</span>
                    </div>
                    <div class="snippet">${m.snippet.substring(0, 300)}...</div>
                </div>
            `).join('')}
        </div>

        <div style="text-align: center; padding: 40px; color: #999;">
            <p>Generated by Radar v8 | Scan Duration: ${report.scan_duration_seconds}s</p>
        </div>
    </div>
</body>
</html>`;

fs.writeFileSync('data/radar-dashboard.html', html);
console.log('✅ HTML Dashboard created: data/radar-dashboard.html');
