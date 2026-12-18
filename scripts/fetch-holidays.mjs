// 自包含脚本：抓取各地公开假日 API，生成扩展使用的 holidays.json（ftwb-holidays 格式）。
// 无项目内依赖，可整体复制到内容仓库（tfworkbench_privacy）由 GitHub Actions 定时运行：
//   中国大陆  timor.tech  https://timor.tech/api/holiday/year/{year}   （含调休安排）
//   英/美等   Nager.Date https://date.nager.at/api/v3/PublicHolidays/{year}/{CC}
// 抓取失败时保留已有数据（不降级、不清空），成功时按地区覆盖合并。
// 用法: node fetch-holidays.mjs [holidays.json 路径] [年份]（默认当前与下一年）
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const targetPath = process.argv[2] || new URL('../docs/content/holidays/holidays.json', import.meta.url).pathname;
const nowYear = new Date().getFullYear();
const YEARS = [nowYear, nowYear + 1];

const REGIONS = [
  { tz: 'Asia/Shanghai', provider: 'timor', years: YEARS },
  { tz: 'Europe/London', provider: 'nager', cc: 'GB', sub: 'GB-ENG', years: YEARS },
  { tz: 'America/Los_Angeles', provider: 'nager', cc: 'US', sub: 'US-CA', years: YEARS }
];

// Nager 返回英文假日名 → 扩展词典的中文规范名（未命中的保留原名，英文界面仍可读）。
// 匹配时做归一化（小写、去引号差异），避免大小写/弯引号导致漏配。
const NAME_MAP = Object.freeze({
  "New Year's Day": '元旦',
  'Good Friday': '耶稣受难日',
  'Easter Monday': '复活节星期一',
  'Christmas Eve': '圣诞节',
  'Christmas Day': '圣诞节',
  'Boxing Day': '节礼日',
  "St. Stephen's Day": '节礼日',
  'Independence Day': '独立日',
  'Labor Day': '劳动节',
  'Labour Day': '劳动节',
  'Thanksgiving Day': '感恩节',
  "Washington's Birthday": '总统日',
  'Presidents Day': '总统日',
  'Memorial Day': '阵亡将士纪念日',
  'Veterans Day': '退伍军人日',
  'Columbus Day': '哥伦布日',
  'Martin Luther King, Jr. Day': '马丁·路德·金纪念日',
  'Lincoln\'s Birthday': '林肯诞辰日',
  'Juneteenth National Independence Day': '六月节',
  'Indigenous Peoples\' Day': '哥伦布日',
  'Early May Bank Holiday': '五月初公假',
  'Spring Bank Holiday': '春季公假',
  'Summer Bank Holiday': '夏季公假'
});
const normalizeName = (name) => String(name).toLowerCase().replace(/['’]/g, '').replace(/\s+/g, ' ').trim();
const NAME_LOOKUP = new Map(Object.entries(NAME_MAP).map(([k, v]) => [normalizeName(k), v]));
const mapName = (name) => NAME_MAP[name] || NAME_LOOKUP.get(normalizeName(name)) || name;

async function fetchJson(url, timeoutMs = 15000) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'ftworkbench-content-bot/1.0' },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) throw new Error(`http_${response.status}`);
  return response.json();
}

// Nager（英/美等）：保留全国性假日 + 目标地区（如英格兰/加州）的假日，剔除其他州/地区
async function fetchNager(cc, sub, year) {
  const list = await fetchJson(`https://date.nager.at/api/v3/PublicHolidays/${year}/${cc}`);
  return (Array.isArray(list) ? list : [])
    .filter((item) => item && item.date)
    .filter((item) => item.global === true || !Array.isArray(item.counties) || item.counties.includes(sub))
    .map((item) => ({ date: item.date, name: mapName(item.localName || item.name || '') }))
    .filter((item) => item.name);
}

// timor.tech（中国大陆）：holiday 表含调休上班日（holiday=false），只取法定休息日。
// 名称清洗规则：去掉"初X/第X天"等日程后缀；纯"初X"条目继承前一个节日名（如春节连休中的初一~初六）；
// "除夕"并入春节，保证整个连休段聚为一个区间。
async function fetchTimor(year) {
  const json = await fetchJson(`https://timor.tech/api/holiday/year/${year}`);
  const table = json?.holiday && typeof json.holiday === 'object' ? json.holiday : {};
  const days = Object.entries(table)
    .filter(([, item]) => item?.holiday === true && item?.date)
    .sort((a, b) => (a[1].date < b[1].date ? -1 : 1));
  const out = [];
  let lastFestival = '';
  for (const [, item] of days) {
    const base = String(item.name || '').replace(/初[一二三四五六七八九十]|第.天|\s+/g, '').trim();
    const name = base === '除夕' ? '春节' : (base || lastFestival);
    if (!name) continue;
    if (base) lastFestival = name;
    out.push({ date: item.date, name });
  }
  return out;
}

// 连续同名日期合并为区间（如元旦 1/1-1/3），散点保持单日
export function consolidate(list) {
  const sorted = [...(list || [])].sort((a, b) => (a.date < b.date ? -1 : 1));
  const out = [];
  let current = null;
  const nextDay = (date) => {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1);
    return d.toISOString().slice(0, 10);
  };
  for (const item of sorted) {
    if (current && current.name === item.name && nextDay(current.end) === item.date) {
      current.end = item.date;
      continue;
    }
    if (current && current.name === item.name && current.end === item.date) continue; // 同日重复条目
    current = { name: item.name, start: item.date, end: item.date };
    out.push(current);
  }
  return out.map((entry, index) => ({
    id: `auto-${entry.start}-${String(entry.name).slice(0, 12)}`,
    name: entry.name,
    start: entry.start,
    end: entry.end
  }));
}

// 地区级合并：抓取成功的地区覆盖旧值，其余保留
export function mergeRegions(existing = {}, fetched = {}) {
  return { ...existing, ...fetched };
}

async function main() {
  let existing = {};
  try {
    const raw = JSON.parse(await readFile(targetPath, 'utf8'));
    if (raw?.format === 'ftwb-holidays' && raw.regions) existing = raw.regions;
  } catch {
    /* 首次生成 */
  }

  const fetched = {};
  const failures = [];
  for (const region of REGIONS) {
    const days = [];
    try {
      for (const year of region.years) {
        const part = region.provider === 'nager'
          ? await fetchNager(region.cc, region.sub, year)
          : await fetchTimor(year);
        days.push(...part);
      }
      const holidays = consolidate(days);
      if (holidays.length > 0) fetched[region.tz] = holidays;
    } catch (error) {
      failures.push(`${region.tz}: ${error?.message || error}`);
    }
  }

  const regions = mergeRegions(existing, fetched);
  const payload = {
    format: 'ftwb-holidays',
    version: `${nowYear}.${new Date().getMonth() + 1}`,
    generatedAt: new Date().toISOString(),
    regions
  };
  await writeFile(targetPath, JSON.stringify(payload, null, 2), 'utf8');

  const total = Object.values(regions).reduce((sum, list) => sum + list.length, 0);
  console.log(`已写入 ${targetPath}（${Object.keys(regions).length} 个地区 / ${total} 条假日）`);
  if (failures.length > 0) {
    console.warn('以下地区抓取失败，保留旧数据：');
    for (const line of failures) console.warn(`  - ${line}`);
    if (Object.keys(fetched).length === 0 && failures.length === REGIONS.length) process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main();
}
