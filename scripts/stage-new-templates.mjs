// 合并后隔离标记（内容仓库 release workflow 调用）：
//   node scripts/stage-new-templates.mjs <baseSha> <headSha> [file]
// 解析本次合并新增的模板 id，打上试用隔离标签（stage: trial + trialSince），
// 已有 verified/试用中的条目不受影响（Docker 分层：只动新增层）。
import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';

const [baseSha, headSha] = process.argv.slice(2, 4);
const file = process.argv[4] || 'content/templates/community.json';
if (!baseSha || !headSha) {
  console.error('用法: node scripts/stage-new-templates.mjs <baseSha> <headSha> [file]');
  process.exit(1);
}

let diffOutput = '';
try {
  diffOutput = execFileSync('git', ['diff', `${baseSha}..${headSha}`, '--', file], { encoding: 'utf8' });
} catch (error) {
  console.error(`git diff 失败: ${error.message}`);
  process.exit(1);
}

// 新增行中的模板 id（"+    "id": "xxx","）
const addedIds = [...new Set(
  diffOutput.split('\n')
    .filter((line) => line.startsWith('+') && /"id"\s*:/.test(line))
    .map((line) => /"id"\s*:\s*"([^"]+)"/.exec(line)?.[1])
    .filter(Boolean)
)];
if (addedIds.length === 0) {
  console.log('本次合并无新增模板，跳过隔离标记');
  process.exit(0);
}

const data = JSON.parse(await readFile(file, 'utf8'));
const today = new Date().toISOString().slice(0, 10);
let marked = 0;
for (const template of data.templates || []) {
  if (addedIds.includes(template.id) && template.verified !== true && template.stage !== 'trial') {
    template.stage = 'trial';
    template.trialSince = today;
    marked += 1;
  }
}
await writeFile(file, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
console.log(`已标记 ${marked} 个新模板进入试用隔离期（${today} 起）`);
