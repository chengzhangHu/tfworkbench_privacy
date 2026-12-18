// 投稿模板校验（PR CI 用，自包含无依赖）：
//   node scripts/validate-community.mjs [path]
// 校验项：format/版本格式/模板必填字段/长度上限/https 链接/id 重复。
// 任一失败 exit 1（PR 检查红灯），全部通过 exit 0。
import { readFile } from 'node:fs/promises';

const file = process.argv[2] || 'content/templates/community.json';
let data;
try {
  data = JSON.parse(await readFile(file, 'utf8'));
} catch (error) {
  console.error(`校验未通过：${file} JSON 解析失败 - ${error.message}`);
  process.exit(1);
}

const errors = [];
if (data.format !== 'ftwb-community') errors.push('format 必须为 "ftwb-community"');
if (!/^(\d{4})\.(\d{1,2})(\.\d{1,3})?$/.test(String(data.version || ''))) {
  errors.push(`version "${data.version}" 不符合 YYYY.M[.rev] 格式`);
}
if (!Array.isArray(data.templates)) {
  errors.push('templates 必须为数组');
} else if (data.templates.length > 200) {
  errors.push('templates 超过 200 条上限');
}
const ids = new Set();
(data.templates || []).forEach((template, index) => {
  const where = `templates[${index}]`;
  if (!template.id || typeof template.id !== 'string' || template.id.length > 80) errors.push(`${where}.id 缺失或超 80 字`);
  if (ids.has(template.id)) errors.push(`${where}.id 重复：${template.id}`);
  ids.add(template.id);
  if (!template.name || typeof template.name !== 'string' || template.name.length > 60) errors.push(`${where}.name 缺失或超 60 字`);
  if (!template.note || typeof template.note !== 'string' || template.note.length > 2000) errors.push(`${where}.note 缺失或超 2000 字`);
  for (const field of ['client', 'product', 'currency', 'status']) {
    if (template[field] !== undefined && String(template[field]).length > 40) errors.push(`${where}.${field} 超 40 字`);
  }
  if (template.url !== undefined && !/^https:\/\/.+/.test(String(template.url))) errors.push(`${where}.url 必须为 https 链接`);
});

const categoryIds = new Set();
(data.categories || []).forEach((category, index) => {
  const where = `categories[${index}]`;
  if (!category.id || typeof category.id !== 'string' || category.id.length > 40) errors.push(`${where}.id 缺失或超 40 字`);
  if (categoryIds.has(category.id)) errors.push(`${where}.id 重复：${category.id}`);
  categoryIds.add(category.id);
  if (!category.name || String(category.name).length > 30) errors.push(`${where}.name 缺失或超 30 字`);
  if (!Array.isArray(category.keywords) || category.keywords.length === 0 || category.keywords.length > 6) {
    errors.push(`${where}.keywords 需要 1-6 个关键字`);
  }
});

if (errors.length > 0) {
  console.error(`校验未通过（${errors.length} 项）：`);
  for (const error of errors) console.error(' -', error);
  process.exit(1);
}
console.log(`校验通过：${(data.templates || []).length} 个模板，version ${data.version}`);
