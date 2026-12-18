// 社区模板合并后版本维护（内容仓库 release workflow 调用）：
//   版本递增：同年同月已发布过 → 第三段修订号 +1（如 2026.12 → 2026.12.1），
//   客户端按"同年内更新"静默刷新；跨月/跨年自然滚动为 YYYY.M。
//   隔离标记由 stage-new-templates.mjs 负责，试用期转正由 promote-community.mjs 负责。
import { readFile, writeFile } from 'node:fs/promises';

const file = process.argv[2] || 'content/templates/community.json';
const data = JSON.parse(await readFile(file, 'utf8'));
const now = new Date();
const year = now.getFullYear();
const month = now.getMonth() + 1;

const m = /^(\d{4})\.(\d{1,2})(?:\.(\d{1,3}))?$/.exec(String(data.version || ''));
let version;
if (m && Number(m[1]) === year && Number(m[2]) === month) {
  version = `${year}.${month}.${(Number(m[3] || 0) + 1)}`;
} else {
  version = `${year}.${month}`;
}
data.version = version;
data.generatedAt = now.toISOString();
await writeFile(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
console.log(`版本已更新为 ${version}`);
