// 社区模板合并后版本维护（内容仓库 release/promote workflow 调用）：
//   1. 版本递增：同年同月已发布过 → 第三段修订号 +1（如 2026.12 → 2026.12.1），
//      客户端按"同年内更新"静默刷新；跨月/跨年自然滚动为 YYYY.M（大版本弹框确认）。
//   2. 渲染静态目录页 content/index.html（零依赖、无外链）：给人看的模板目录，
//      与 community.json 同源同批更新，避免"数据是 JSON、人类没页面可看"。
//   隔离标记由 stage-new-templates.mjs 负责，试用期转正由 promote-community.mjs 负责。
//   --render-only：仅重渲染目录页，不递增版本（本地预览用）。
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const file = process.argv[2] || 'content/templates/community.json';
const renderOnly = process.argv.includes('--render-only');
const data = JSON.parse(await readFile(file, 'utf8'));
const now = new Date();
const year = now.getFullYear();
const month = now.getMonth() + 1;

const m = /^(\d{4})\.(\d{1,2})(?:\.(\d{1,3}))?$/.exec(String(data.version || ''));
let version;
if (!renderOnly) {
  if (m && Number(m[1]) === year && Number(m[2]) === month) {
    version = `${year}.${month}.${(Number(m[3] || 0) + 1)}`;
  } else {
    version = `${year}.${month}`;
  }
  data.version = version;
  data.generatedAt = now.toISOString();
}
await writeFile(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
console.log(`版本：${data.version}${renderOnly ? '（仅重渲染目录页）' : '（已递增）'}`);

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));
}

function badge(template) {
  if (template.stage === 'trial') return '<span class="b trial">试用</span>';
  if (template.verified === true) return '<span class="b ok">已审核</span>';
  return '<span class="b">社区</span>';
}

function renderCatalog(data) {
  const rows = (data.templates || []).map((template, index) => `
      <tr>
        <td class="num">${index + 1}</td>
        <td>${esc(template.name)}</td>
        <td>${badge(template)}</td>
        <td>${esc(template.status || '')}</td>
        <td class="note">${esc(template.note || '')}</td>
        <td>${esc(template.updatedAt || '')}</td>
      </tr>`).join('');
  const trialCount = (data.templates || []).filter((template) => template.stage === 'trial').length;
  const okCount = (data.templates || []).filter((template) => template.verified === true).length;
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>FT Workbench 模板市场目录 · ${esc(data.version)}</title>
<style>
  :root { --ink:#14213D; --accent:#00A6A6; --line:#DDE5EE; --bg:#F4F7FB; }
  body { margin:0; padding:32px 16px; background:var(--bg); color:var(--ink);
         font:14px/1.6 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif; }
  main { max-width:960px; margin:0 auto; }
  h1 { font-size:20px; margin:0 0 4px; }
  .meta { color:#5B6B7F; margin-bottom:18px; }
  .meta b { color:var(--accent); }
  table { width:100%; border-collapse:collapse; background:#fff; border-radius:10px;
          overflow:hidden; box-shadow:0 1px 4px rgba(20,33,61,.08); }
  th, td { padding:9px 12px; border-bottom:1px solid var(--line); text-align:left; vertical-align:top; }
  th { background:var(--ink); color:#fff; font-weight:500; white-space:nowrap; }
  tr:last-child td { border-bottom:0; }
  .num { color:#8B99A9; width:2em; }
  .note { color:#4A5A6E; font-size:12px; max-width:420px; }
  .b { display:inline-block; padding:1px 8px; border-radius:999px; background:#E7EDF4;
       color:#5B6B7F; font-size:12px; white-space:nowrap; }
  .b.trial { background:#FFF3DC; color:#B07A00; }
  .b.ok { background:#DFF5F2; color:#007E7E; }
  .stats { margin-top:14px; color:#5B6B7F; font-size:12px; }
  footer { margin-top:24px; color:#8B99A9; font-size:12px; }
  footer a { color:var(--accent); }
</style>
</head>
<body>
<main>
  <h1>FT Workbench 模板市场目录</h1>
  <p class="meta">版本 <b>${esc(data.version)}</b> · 更新于 ${esc((data.generatedAt || '').slice(0, 10))} · 共 ${(data.templates || []).length} 个模板（试用 ${trialCount} · 已审核 ${okCount}）</p>
  <table>
    <thead><tr><th>#</th><th>模板</th><th>状态标签</th><th>跟进状态</th><th>内容说明</th><th>更新日期</th></tr></thead>
    <tbody>${rows}
    </tbody>
  </table>
  <p class="stats">试用模板隔离观察 14 天后自动转正为「已审核」；此目录由版本维护流程自动生成，与 community.json 同源同步。</p>
  <footer>FT Workbench 贸台 · <a href="https://github.com/chengzhangHu/tfworkbench_privacy">内容仓库</a>（PR 投稿 → 自动校验 → 试用隔离 → 自动转正）</footer>
</main>
</body>
</html>
`;
}

const catalogPath = join(dirname(file), 'index.html');
await writeFile(catalogPath, renderCatalog(data), 'utf8');
console.log(`目录页已生成：${catalogPath}`);
