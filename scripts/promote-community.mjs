// 试用期自动转正（内容仓库定时 workflow 调用）：
//   node scripts/promote-community.mjs [file] [days]
// 试用满 days 天（默认 14）的模板自动转正：verified: true，移除隔离字段；
// 未到期的试用模板保持隔离；无变化 exit 0。转正后由 workflow 调 bump-community-version.mjs 递增修订号。
import { readFile, writeFile } from 'node:fs/promises';

const file = process.argv[2] || 'content/templates/community.json';
const days = Number(process.argv[3] || 14);
const data = JSON.parse(await readFile(file, 'utf8'));
const now = Date.now();
const threshold = days * 86400000;
let promoted = 0;
let remaining = 0;
for (const template of data.templates || []) {
  if (template.stage === 'trial') {
    const since = Date.parse(`${template.trialSince || ''}T00:00:00Z`);
    if (Number.isFinite(since) && now - since >= threshold) {
      template.verified = true;
      delete template.stage;
      delete template.trialSince;
      promoted += 1;
    } else {
      remaining += 1;
    }
  }
}
if (promoted === 0) {
  console.log(`无到期试用模板（${remaining} 个仍在试用隔离期）`);
  process.exit(0);
}
await writeFile(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
console.log(`已转正 ${promoted} 个试用模板，${remaining} 个仍在隔离期`);
