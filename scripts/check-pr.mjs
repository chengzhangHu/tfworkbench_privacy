// PR 自动合并规则检查（validate workflow 调用）：
//   node scripts/check-pr.mjs <baseRef> <headSha> [file]
// 规则（全部满足才允许自动合并）：
//   1. 新增模板 ≤ 10 个/PR（防止一次合并冲垮市场内容层）
//   2. 不删除任何已有模板（分层安全：已有 id 不准动）
// 失败 exit 1 → PR 无法自动合并，需维护者人工处理。
import { execFileSync } from 'node:child_process';

const [baseRef, headSha] = process.argv.slice(2, 4);
const file = process.argv[4] || 'content/templates/community.json';
if (!baseRef || !headSha) {
  console.error('用法: node scripts/check-pr.mjs <baseRef> <headSha> [file]');
  process.exit(1);
}

let diffOutput = '';
try {
  diffOutput = execFileSync('git', ['diff', `${baseRef}...${headSha}`, '--', file], { encoding: 'utf8' });
} catch (error) {
  console.error(`git diff 失败: ${error.message}`);
  process.exit(1);
}

const addedIds = [...new Set(
  diffOutput.split('\n')
    .filter((line) => line.startsWith('+') && /"id"\s*:/.test(line))
    .map((line) => /"id"\s*:\s*"([^"]+)"/.exec(line)?.[1])
    .filter(Boolean)
)];
const removedIds = [...new Set(
  diffOutput.split('\n')
    .filter((line) => line.startsWith('-') && /"id"\s*:/.test(line))
    .map((line) => /"id"\s*:\s*"([^"]+)"/.exec(line)?.[1])
    .filter(Boolean)
)];

const errors = [];
if (addedIds.length > 10) errors.push(`新增模板 ${addedIds.length} 个，超过单次 PR 上限 10 个（请拆分提交）`);
if (removedIds.length > 0) errors.push(`检测到删除已有模板 ${removedIds.length} 个（${removedIds.slice(0, 5).join(', ')}${removedIds.length > 5 ? ' …' : ''}），下线请开 issue 走人工流程`);

if (errors.length > 0) {
  console.error('不满足自动合并规则：');
  for (const error of errors) console.error(' -', error);
  process.exit(1);
}
console.log(`自动合并规则通过：新增 ${addedIds.length} 个模板，无删除`);
