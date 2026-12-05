#!/usr/bin/env node
// HAA Atelier V6.1 — Ponytail SVG Generator (profile-{dark,light}.svg + 4 clickable pills)

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_PATH = path.join(ROOT, 'profile.config.json');
const SVG_DIR = path.join(ROOT, 'svg');
const OFFLINE = process.argv.includes('--offline');

const SANS = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', system-ui, sans-serif";
const MONO = "ui-monospace, 'SFMono-Regular', 'Cascadia Mono', 'JetBrains Mono', Consolas, monospace";
const MONTHS = ['J', 'F', 'M', 'A', 'M', 'J', 'J', 'A', 'S', 'O', 'N', 'D'];

const PALETTE = {
  dark: {
    t1: '#F0F6FC', tSec: '#9CA3AF', t2: '#8B949E', t3: '#7D8590', tSub: '#6E7681',
    line: '#21262D', em: '#10B981', emBright: '#34D399',
    ramp: ['#161B22', '#0E4429', '#006D32', '#10B981', '#34D399'],
    noteBg: '#161B22', noteBorder: '#30363D', noteText: '#E6EDF3',
    emBg: '#0C1F1A', emBorder: '#10B981', emText: '#34D399',
    pillBg: '#11161D', pillBorder: '#2B323C', pillText: '#E6EDF3',
  },
  light: {
    t1: '#0F172A', tSec: '#475569', t2: '#475569', t3: '#64748B', tSub: '#64748B',
    line: '#D8DEE4', em: '#059669', emBright: '#10B981',
    ramp: ['#EBEDF0', '#9BE9A8', '#40C463', '#10B981', '#047857'],
    noteBg: '#F8FAFC', noteBorder: '#D0D7DE', noteText: '#0F172A',
    emBg: '#ECFDF5', emBorder: '#059669', emText: '#047857',
    pillBg: '#F8FAFC', pillBorder: '#D0D7DE', pillText: '#0F172A',
  },
};

const esc = (v) => String(v ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&apos;');

// shortcut: heuristic Inter/Segoe char widths avoid font-parser deps; switch to opentype if custom font added
function measureTextPx(str, sizePx, bold = false) {
  let units = 0;
  for (const ch of String(str || '')) {
    if ('ilj1.,:;|!I'.includes(ch)) units += 0.31;
    else if ('ftr()-'.includes(ch)) units += 0.39;
    else if (ch === ' ') units += 0.30;
    else if ('mwMW@♪♫—'.includes(ch)) units += 0.84;
    else if (ch >= 'A' && ch <= 'Z') units += 0.66;
    else units += 0.56;
  }
  return Math.ceil(units * sizePx * (bold ? 1.04 : 1.0));
}

async function fetchJson(url, opts = {}, ms = 9000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const r = await fetch(url, { ...opts, headers: { 'User-Agent': 'haa-profile/6.1', ...(opts.headers || {}) }, signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } finally {
    clearTimeout(t);
  }
}

function readExistingFallback() {
  const fb = {
    gh: { contributions: 55, longestStreak: 5, publicRepos: 4, months: [0, 0, 0, 0, 0, 0, 0, 24, 12, 14, 1, 4] },
    cf: { solved: 255, rating: 911, maxRating: 1008, lastId: '2218B', daysAgo: 100, months: [0, 0, 0, 3, 62, 54, 78, 56, 0, 0, 0, 0] },
  };
  try {
    const s = fs.readFileSync(path.join(SVG_DIR, 'profile-dark.svg'), 'utf8');
    const nums = [...s.matchAll(/<g transform="translate\([^)]+\)" fill="[^"]+" shape-rendering="crispEdges" aria-label="([^"]+)"/g)].map((m) => m[1]);
    if (nums.length === 6) {
      fb.gh.contributions = parseInt(nums[0], 10) || fb.gh.contributions;
      fb.gh.longestStreak = parseInt(nums[1], 10) || fb.gh.longestStreak;
      fb.gh.publicRepos = parseInt(nums[2], 10) || fb.gh.publicRepos;
      fb.cf.solved = parseInt(nums[3], 10) || fb.cf.solved;
      fb.cf.rating = parseInt(nums[4], 10) || fb.cf.rating;
      fb.cf.maxRating = parseInt(nums[5], 10) || fb.cf.maxRating;
    }
    const lastMatch = s.match(/last solved ([A-Za-z0-9]+),\s*(\d+)\s*day/);
    if (lastMatch) {
      fb.cf.lastId = lastMatch[1];
      fb.cf.daysAgo = parseInt(lastMatch[2], 10);
    }
  } catch { /* first build */ }
  return fb;
}

const GH_GQL = `query($login:String!,$from:DateTime!,$to:DateTime!){user(login:$login){contributionsCollection(from:$from,to:$to){contributionCalendar{totalContributions weeks{contributionDays{contributionCount date}}}}repositories(privacy:PUBLIC,ownerAffiliations:OWNER){totalCount}}}`;

async function loadTelemetry(ghLogin, cfHandle, year) {
  const data = readExistingFallback();
  if (OFFLINE) return data;

  try {
    const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
    const body = JSON.stringify({ query: GH_GQL, variables: { login: ghLogin, from: `${year}-01-01T00:00:00Z`, to: `${year}-12-31T23:59:59Z` } });
    const parsed = token
      ? await fetchJson('https://api.github.com/graphql', { method: 'POST', headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }, body })
      : JSON.parse(execFileSync('gh', ['api', 'graphql', '--input', '-'], { input: body, encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'], timeout: 8500 }));
    const cal = parsed?.data?.user?.contributionsCollection?.contributionCalendar;
    if (cal) {
      const today = new Date().toISOString().slice(0, 10);
      const days = (cal.weeks || []).flatMap((w) => w.contributionDays || []);
      const months = new Array(12).fill(0);
      let best = 0;
      let run = 0;
      for (const d of days) {
        if (d.date?.startsWith(`${year}-`)) months[Number(d.date.slice(5, 7)) - 1] += Number(d.contributionCount) || 0;
        if (d.date <= today) {
          run = (d.contributionCount || 0) > 0 ? run + 1 : 0;
          if (run > best) best = run;
        }
      }
      data.gh = { contributions: cal.totalContributions ?? data.gh.contributions, longestStreak: best || 1, publicRepos: parsed.data.user.repositories?.totalCount ?? data.gh.publicRepos, months };
    }
  } catch (e) {
    console.warn(`[svg] GitHub fallback: ${e.message}`);
  }

  try {
    const [info, status] = await Promise.all([
      fetchJson(`https://codeforces.com/api/user.info?handles=${encodeURIComponent(cfHandle)}`),
      fetchJson(`https://codeforces.com/api/user.status?handle=${encodeURIComponent(cfHandle)}`),
    ]);
    if (info?.status === 'OK' && status?.status === 'OK') {
      const u = info.result?.[0] || {};
      const ok = (status.result || []).filter((s) => s.verdict === 'OK' && s.problem);
      const solved = new Set(ok.map((s) => `${s.problem.contestId || 'p'}-${s.problem.index || ''}-${s.problem.name || ''}`));
      const months = new Array(12).fill(0);
      for (const s of ok) {
        const d = new Date((s.creationTimeSeconds || 0) * 1000);
        if (d.getUTCFullYear() === year) months[d.getUTCMonth()]++;
      }
      const last = ok[0];
      const now = Math.floor(Date.now() / 1000);
      data.cf = {
        solved: solved.size || data.cf.solved,
        rating: u.rating ?? data.cf.rating,
        maxRating: u.maxRating ?? data.cf.maxRating,
        lastId: last?.problem ? `${last.problem.contestId || ''}${last.problem.index || ''}` : data.cf.lastId,
        daysAgo: last?.creationTimeSeconds ? Math.max(0, Math.floor((now - last.creationTimeSeconds) / 86400)) : data.cf.daysAgo,
        months,
      };
    }
  } catch (e) {
    console.warn(`[svg] Codeforces fallback: ${e.message}`);
  }
  return data;
}

function compileRleGrid(rows, colorMap, px, expectedW = rows[0].length) {
  const active = new Map();
  const byColor = new Map();
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    if (row.length !== expectedW) throw new Error(`Row ${y} width ${row.length} !== ${expectedW}`);
    const runs = new Map();
    for (let x = 0; x < expectedW;) {
      const hex = colorMap[row[x]];
      if (!hex) { x++; continue; }
      let x2 = x + 1;
      while (x2 < expectedW && colorMap[row[x2]] === hex) x2++;
      runs.set(`${x},${x2 - x},${hex}`, { x, w: x2 - x, c: hex });
      x = x2;
    }
    for (const [k, r] of active) {
      if (!runs.has(k)) {
        if (!byColor.has(r.c)) byColor.set(r.c, []);
        byColor.get(r.c).push([r.x, r.y, r.w, r.h]);
        active.delete(k);
      }
    }
    for (const [k, r] of runs) {
      if (active.has(k)) active.get(k).h++;
      else active.set(k, { x: r.x, y, w: r.w, h: 1, c: r.c });
    }
  }
  for (const r of active.values()) {
    if (!byColor.has(r.c)) byColor.set(r.c, []);
    byColor.get(r.c).push([r.x, r.y, r.w, r.h]);
  }
  let out = '';
  for (const [hex, rects] of byColor) {
    out += `<g fill="${hex}">` + rects.map(([x, y, w, h]) => `<rect x="${x * px}" y="${y * px}" width="${w * px}" height="${h * px}"/>`).join('') + '</g>';
  }
  return out;
}

const GLYPHS_5X7 = {
  0: ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  2: ['.###.', '#...#', '....#', '..##.', '.#...', '#....', '#####'],
  3: ['.###.', '#...#', '....#', '..##.', '....#', '#...#', '.###.'],
  4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  6: ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  7: ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  9: ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  d: ['....#', '....#', '.####', '#...#', '#...#', '#...#', '.####'],
};

function renderBitmap(text, x, baselineY, px, color) {
  const chars = String(text).split('');
  const rows = Array.from({ length: 7 }, (_, r) => chars.map((c) => (GLYPHS_5X7[c] || GLYPHS_5X7[0])[r]).join('.'));
  const rects = compileRleGrid(rows, { '#': color }, px).replace(/^<g fill="[^"]+">|<\/g>$/g, '');
  return `<g transform="translate(${x}, ${baselineY - 7 * px})" fill="${color}" shape-rendering="crispEdges" aria-label="${esc(text)}">${rects}</g>`;
}

// 22x20 @ 8px cozy sleeping Tricolor Guinea Pig (`x = 688..864`, grounded 0px flush on hairline)
const GP_SLEEP_1 = [
  '......KKKKKKKKKK......',
  '....KKHHGGWWRRBBKK....',
  '.KKKHHGGGGWWRRBBBBKKK.',
  'KOGGHGGGGGWWRRBBBBBRBK',
  'KOPKGGGGGGWWRRBBBBKPBK',
  'KOPKGGGGGGWWBBBBBBKPBK',
  '.KKKGGGGGWWWWBBBBBKKK.',
  '.KGGGGGGGGWWWWBBBBBBK.',
  '.KGGPKKGWWNNWWBKKPBBK.',
  '.KOGGGGOWKNNKWBRRBBBK.',
  '.KOOGGGGWWKKWWGGGGOOK.',
  '..KSOOOCWWWWWWCOOOSK..',
  '..KOGGWWWWWWWWWWGGOK..',
  '.KOGGWWWWWWWWWWWWGGBK.',
  '.KOGGWWWWWWWWWWWWGBBK.',
  '.KOOGWWWWWWWWWWWWOBBK.',
  '.KOOGCWWWWWWWWWWCOBBK.',
  '..KOOCWWWWCCWWWWCOBK..',
  '..KOOKWWWWKKWWWWKOBK..',
  '...KKKKKKKKKKKKKKKK...',
];

const GP_SLEEP_2 = [
  '......................',
  '......KKKKKKKKKK......',
  '....KKHHGGWWRRBBKK....',
  '.KKKHHGGGGWWRRBBBBKKK.',
  'KOGGHGGGGGWWRRBBBBBRBK',
  'KOPKGGGGGGWWRRBBBBKPBK',
  '.KKKGGGGGWWWWBBBBBKKK.',
  '.KGGGGGGGGWWWWBBBBBBK.',
  '.KGGPKKGWWNNWWBKKPBBK.',
  '.KOGGGGOWKNNKWBRRBBBK.',
  '.KOOGGGGWWCKWWGGGGOOK.',
  '..KSOOOCWWWWWWCOOOSK..',
  '.KOGGGWWWWWWWWWWGGGOK.',
  '.KOGGWWWWWWWWWWWWGGBK.',
  '.KOGGWWWWWWWWWWWWGBBK.',
  '.KOOGWWWWWWWWWWWWOBBK.',
  '.KOOGCWWWWWWWWWWCOBBK.',
  '..KOOCWWWWCCWWWWCOBK..',
  '..KOOKWWWWKKWWWWKOBK..',
  '...KKKKKKKKKKKKKKKK...',
];

const Z_BIG = ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'];
const Z_SML = ['#####', '...#.', '..#..', '.#...', '#####'];

function renderSleepingMascot(pal, isDark, hairlineY) {
  const px = 8;
  const yStart = hairlineY - 20 * px;
  const colors = {
    K: '#231A16', S: '#C2410C', O: '#EA580C', G: '#F59E0B', H: '#FBBF24',
    B: '#92400E', R: '#B45309', W: '#FFFBEB', C: '#FEF3C7',
    P: '#FDA4AF', N: '#FB7185',
  };
  const p = isDark ? 'v6d' : 'v6l';
  const zBigEm = compileRleGrid(Z_BIG, { '#': pal.emBright }, 4).replace(/^<g fill="[^"]+">|<\/g>$/g, '');
  const zSmlSub = compileRleGrid(Z_SML, { '#': pal.t3 }, 4).replace(/^<g fill="[^"]+">|<\/g>$/g, '');
  const zSmlEm = compileRleGrid(Z_SML, { '#': pal.emBright }, 4).replace(/^<g fill="[^"]+">|<\/g>$/g, '');
  const zBigSub = compileRleGrid(Z_BIG, { '#': pal.t3 }, 4).replace(/^<g fill="[^"]+">|<\/g>$/g, '');

  return {
    css: `
      .${p}-a{animation:${p}-ka 4.8s steps(1,end) infinite}
      .${p}-b{opacity:0;animation:${p}-kb 4.8s steps(1,end) infinite}
      .${p}-c{opacity:0;animation:${p}-kc 4.8s steps(1,end) infinite}
      @keyframes ${p}-ka{0%,39.99%{opacity:1}40%,100%{opacity:0}}
      @keyframes ${p}-kb{0%,39.99%{opacity:0}40%,71.99%{opacity:1}72%,100%{opacity:0}}
      @keyframes ${p}-kc{0%,71.99%{opacity:0}72%,100%{opacity:1}}
      @media(prefers-reduced-motion:reduce){.${p}-a{animation:none!important;opacity:1!important}.${p}-b,.${p}-c{animation:none!important;opacity:0!important}}`,
    svg: `  <g id="macro-pixel-guinea-pig" transform="translate(688, ${yStart})" shape-rendering="crispEdges">
    <g class="${p}-a">${compileRleGrid(GP_SLEEP_1, colors, px, 22)}</g>
    <g class="${p}-b">${compileRleGrid(GP_SLEEP_2, colors, px, 22)}</g>
    <g class="${p}-c">${compileRleGrid(GP_SLEEP_1, colors, px, 22)}</g>
  </g>
  <g id="sleep-zzz" shape-rendering="crispEdges">
    <g class="${p}-a"><g transform="translate(644, ${yStart})" fill="${pal.emBright}">${zBigEm}</g><g transform="translate(660, ${yStart + 36})" fill="${pal.t3}">${zSmlSub}</g></g>
    <g class="${p}-b"><g transform="translate(640, ${yStart - 4})" fill="${pal.t3}">${zBigSub}</g><g transform="translate(658, ${yStart + 32})" fill="${pal.emBright}">${zSmlEm}</g></g>
    <g class="${p}-c"><g transform="translate(644, ${yStart - 4})" fill="${pal.emBright}">${zBigEm}</g><g transform="translate(662, ${yStart + 40})" fill="${pal.t3}">${zSmlSub}</g></g>
  </g>`,
  };
}

function renderNoteBubble(rawNote, pal) {
  const clean = String(rawNote || '').trim();
  if (!clean) return '';
  const body = clean.replace(/^[♪♫]\s*/, '');
  const full = `♪ ${body}`;
  const w = Math.max(102, measureTextPx(full, 13, true) + 28);
  const cx = 776; // exact horizontal center of Guinea Pig (`688 + 176/2`)
  const x = Math.min(879 - w, Math.max(480, Math.round(cx - w / 2)));
  const textCenter = x + w / 2;
  return `  <g id="mascot-note">
    <rect x="${x + 0.5}" y="8.5" width="${w - 1}" height="28" rx="14" fill="${pal.noteBg}" stroke="${pal.noteBorder}" stroke-width="1"/>
    <circle cx="772" cy="44" r="4" fill="${pal.noteBg}" stroke="${pal.noteBorder}" stroke-width="1"/>
    <circle cx="777" cy="54" r="2.2" fill="${pal.noteBg}" stroke="${pal.noteBorder}" stroke-width="1"/>
    <text x="${textCenter}" y="27" text-anchor="middle" font-family="${esc(SANS)}" font-size="13" font-weight="500" fill="${pal.noteText}"><tspan fill="${pal.em}" font-weight="700">♪ </tspan><tspan fill="${pal.noteText}">${esc(body)}</tspan></text>
  </g>`;
}

function renderHeatstrip(x0, y0, months, pal, year) {
  const max = Math.max(4, ...months);
  const byFill = new Map();
  months.forEach((v, i) => {
    const r = v / max;
    const lvl = v <= 0 ? 0 : r <= 0.25 ? 1 : r <= 0.52 ? 2 : r <= 0.82 ? 3 : 4;
    const hex = pal.ramp[lvl];
    if (!byFill.has(hex)) byFill.set(hex, []);
    byFill.get(hex).push(x0 + i * 28);
  });
  let out = '<g shape-rendering="crispEdges">';
  for (const [hex, xs] of byFill) {
    out += `<g fill="${hex}">` + xs.map((x) => `<rect x="${x}" y="${y0}" width="24" height="24"/>`).join('') + '</g>';
  }
  out += `</g>\n  <text x="${x0 + 344}" y="${y0 + 17}" font-family="${esc(SANS)}" font-size="13.5" fill="${pal.t3}">${year}</text>`;
  MONTHS.forEach((m, i) => {
    out += `\n  <text x="${x0 + i * 28 + 12}" y="${y0 + 42}" text-anchor="middle" font-family="${esc(SANS)}" font-size="11.5" font-weight="500" fill="${pal.tSub}">${m}</text>`;
  });
  return out;
}

function buildProfileSvg(theme, cfg, data, year) {
  const pal = PALETTE[theme];
  const hasNote = Boolean(String(cfg.note || '').trim());
  const dy = hasNote ? 20 : 0;
  const height = 424 + dy;
  const hairlineY = 204 + dy;

  const role = String(cfg.line || '').trim();
  const edu = String(cfg.education || '').trim();
  const aria = [cfg.name, role, edu].filter(Boolean).join(' — ');

  const bothSubs = Boolean(role && edu);
  const nameY = (bothSubs ? 62 : 66) + dy;
  const quoteY = (bothSubs ? 174 : 166) + dy;
  const subMarkup = bothSubs
    ? `  <text x="0" y="${98 + dy}" font-family="${esc(SANS)}" font-size="18.5" fill="${pal.t2}">${esc(role)}</text>\n  <text x="0" y="${125 + dy}" font-family="${esc(SANS)}" font-size="14.5" fill="${pal.t3}">${esc(edu)}</text>`
    : (role || edu) ? `  <text x="0" y="${105 + dy}" font-family="${esc(SANS)}" font-size="18.5" fill="${pal.t2}">${esc(role || edu)}</text>` : '';

  const mascot = renderSleepingMascot(pal, theme === 'dark', hairlineY);
  const noteBubble = renderNoteBubble(cfg.note, pal);
  const hdrY = 246 + dy;
  const baseY = 326 + dy;
  const lblY = 350 + dy;
  const stripY = 370 + dy;
  const ago = data.cf.daysAgo <= 0 ? 'today' : data.cf.daysAgo === 1 ? '1 day ago' : `${data.cf.daysAgo} days ago`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="880" height="${height}" viewBox="0 0 880 ${height}" fill="none" role="img" aria-label="${esc(aria)}">
  <defs><style>${mascot.css}</style></defs>
  <text x="0" y="${nameY}" font-family="${esc(SANS)}" font-size="52" font-weight="700" letter-spacing="-1.3" fill="${pal.t1}">${esc(cfg.name)}</text>
${subMarkup}
  <text x="0" y="${quoteY}" font-family="${esc(MONO)}" font-size="20" font-weight="700" fill="${pal.em}">//</text>
  <text x="32" y="${quoteY}" font-family="${esc(SANS)}" font-size="19.5" font-weight="600" fill="${pal.t1}">${esc(cfg.quote)}</text>
${noteBubble ? noteBubble + '\n' : ''}${mascot.svg}
  <line x1="0" y1="${hairlineY}" x2="880" y2="${hairlineY}" stroke="${pal.line}" stroke-width="1"/>
  <rect x="0" y="${hdrY - 11}" width="9" height="9" fill="${pal.em}" shape-rendering="crispEdges"/>
  <text x="18" y="${hdrY}" font-family="${esc(SANS)}" font-size="16.5" font-weight="700" fill="${pal.t1}">GitHub</text>
  <rect x="468" y="${hdrY - 11}" width="9" height="9" fill="${pal.em}" shape-rendering="crispEdges"/>
  <text x="486" y="${hdrY}" font-family="${esc(SANS)}" font-size="16.5" font-weight="700" fill="${pal.t1}">Codeforces</text>
  <text x="880" y="${hdrY}" text-anchor="end" font-family="${esc(SANS)}" font-size="13.5" fill="${pal.t3}">last solved ${esc(data.cf.lastId)}, ${ago}</text>
  ${renderBitmap(data.gh.contributions, 0, baseY, 8, pal.t1)}
  ${renderBitmap(`${data.gh.longestStreak}d`, 192, baseY, 4, pal.tSec)}
  ${renderBitmap(data.gh.publicRepos, 308, baseY, 4, pal.tSec)}
  <text x="0" y="${lblY}" font-family="${esc(SANS)}" font-size="14" fill="${pal.t3}">contributions in ${year}</text>
  <text x="192" y="${lblY}" font-family="${esc(SANS)}" font-size="14" fill="${pal.t3}">longest streak</text>
  <text x="308" y="${lblY}" font-family="${esc(SANS)}" font-size="14" fill="${pal.t3}">public repos</text>
  ${renderBitmap(data.cf.solved, 468, baseY, 8, pal.t1)}
  ${renderBitmap(data.cf.rating, 668, baseY, 4, pal.tSec)}
  ${renderBitmap(data.cf.maxRating, 776, baseY, 4, pal.tSec)}
  <text x="468" y="${lblY}" font-family="${esc(SANS)}" font-size="14" fill="${pal.t3}">problems solved</text>
  <text x="668" y="${lblY}" font-family="${esc(SANS)}" font-size="14" fill="${pal.t3}">rating</text>
  <text x="776" y="${lblY}" font-family="${esc(SANS)}" font-size="14" fill="${pal.t3}">max rating</text>
  ${renderHeatstrip(0, stripY, data.gh.months, pal, year)}
  ${renderHeatstrip(468, stripY, data.cf.months, pal, year)}
</svg>
`;
}

const PILL_ICONS = {
  email: ['########', '##....##', '#.#..#.#', '#..##..#', '#......#', '#......#', '########'],
  codeforces: ['...##...', '...##...', '##.##...', '##.##.##', '##.##.##', '##.##.##', '##.##.##'],
  facebook: ['..###..', '..###..', '..###..', '.......', '.#####.', '#######', '#######'],
  discord: ['########', '########', '##.##.##', '########', '########', '..##....', '..#.....'],
};

function buildPillSvg({ id, label, secondary, emerald }, theme) {
  const pal = PALETTE[theme];
  const grid = PILL_ICONS[id];
  const iconW = grid[0].length * 2;
  const labelX = 14 + iconW + 10;
  const labelW = measureTextPx(label, 14, true);
  const secX = labelX + labelW + 8;
  const w = (secondary ? secX + measureTextPx(secondary, 14, false) : labelX + labelW) + 16;
  const bg = emerald ? pal.emBg : pal.pillBg;
  const border = emerald ? pal.emBorder : pal.pillBorder;
  const fg = emerald ? pal.emText : pal.pillText;
  const icon = compileRleGrid(grid, { '#': fg }, 2).replace(/^<g fill="[^"]+">|<\/g>$/g, '');
  const secTag = secondary ? `\n  <text x="${secX}" y="24" font-family="${esc(SANS)}" font-size="14" fill="${pal.t3}">${esc(secondary)}</text>` : '';
  const aria = secondary ? `${label}: ${secondary}` : label;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="38" viewBox="0 0 ${w} 38" fill="none" role="img" aria-label="${esc(aria)}">
  <rect x="0.5" y="0.5" width="${w - 1}" height="37" rx="4.5" fill="${bg}" stroke="${border}" stroke-width="1"/>
  <g transform="translate(14, 12)" fill="${fg}" shape-rendering="crispEdges">${icon}</g>
  <text x="${labelX}" y="24" font-family="${esc(SANS)}" font-size="14" font-weight="600" fill="${fg}">${esc(label)}</text>${secTag}
</svg>
`;
}

function checkXml(name, s) {
  if (!s.startsWith('<svg ') || !s.trimEnd().endsWith('</svg>') || /(NaN|undefined|null|<script|@import)/i.test(s)) {
    throw new Error(`Invalid SVG token in ${name}`);
  }
  const clean = s.replace(/<!--[\s\S]*?-->/g, '');
  if (clean.replace(/&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, '').includes('&')) throw new Error(`Unescaped & in ${name}`);
  const st = [];
  for (const m of clean.matchAll(/<\/?([a-zA-Z][a-zA-Z0-9:-]*)\b[^>]*?(\/?)>/g)) {
    if (m[0].startsWith('</')) { if (st.pop() !== m[1]) throw new Error(`Tag mismatch in ${name}: ${m[1]}`); }
    else if (m[2] !== '/') st.push(m[1]);
  }
  if (st.length) throw new Error(`Unclosed tags in ${name}: ${st.join(',')}`);
}

async function main() {
  const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
  const cfg = raw.identity ? { ...raw.identity, ...raw.handles, ...raw.links, ...raw } : raw;
  const year = Number(cfg.scopeYear) || new Date().getUTCFullYear();
  const data = await loadTelemetry(cfg.github || 'hhaa1211', cfg.codeforces || 'hhaa1211', year);

  const pills = [
    { id: 'email', label: cfg.email || 'nguyenkimhoangha123@gmail.com', emerald: true },
    { id: 'codeforces', label: 'Codeforces' },
    { id: 'facebook', label: 'Facebook' },
    { id: 'discord', label: 'Discord', secondary: cfg.discord || 'h_haa' },
  ];

  const out = new Map([
    ['profile-dark.svg', buildProfileSvg('dark', cfg, data, year)],
    ['profile-light.svg', buildProfileSvg('light', cfg, data, year)],
  ]);
  for (const p of pills) {
    out.set(`pill-${p.id}-dark.svg`, buildPillSvg(p, 'dark'));
    out.set(`pill-${p.id}-light.svg`, buildPillSvg(p, 'light'));
  }

  fs.mkdirSync(SVG_DIR, { recursive: true });
  for (const f of fs.readdirSync(SVG_DIR)) {
    if (f.endsWith('.svg') && !out.has(f)) fs.unlinkSync(path.join(SVG_DIR, f));
  }
  for (const [name, svg] of out) {
    checkXml(name, svg);
    fs.writeFileSync(path.join(SVG_DIR, name), svg, 'utf8');
    console.log(`[svg] ${name} (${Buffer.byteLength(svg, 'utf8')}B)`);
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
