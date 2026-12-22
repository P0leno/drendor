import fs from 'node:fs';
import path from 'node:path';

const ROOT = '/Users/sn_legends/Documents/rent prj';
const WORK = path.join(ROOT, 'tmp/custom-icons/drendor-bot-icons');
const OUT = path.join(ROOT, 'brand/drendor-bot-icons');

fs.mkdirSync(WORK, { recursive: true });
fs.mkdirSync(OUT, { recursive: true });

// Shared Ruby Glass defs for 64x64 bot icons
function rubyDefs(id) {
  return `
  <defs>
    <linearGradient id="${id}-ruby" x1="12%" y1="8%" x2="88%" y2="92%">
      <stop offset="0%" stop-color="#ff859d"/>
      <stop offset="28%" stop-color="#ff385c"/>
      <stop offset="68%" stop-color="#e11d48"/>
      <stop offset="100%" stop-color="#881337"/>
    </linearGradient>
    <linearGradient id="${id}-ruby-soft" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ff6b86" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="#e11d48" stop-opacity="0.12"/>
    </linearGradient>
    <linearGradient id="${id}-spec" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.88"/>
      <stop offset="55%" stop-color="#ffe4e6" stop-opacity="0.32"/>
      <stop offset="100%" stop-color="#ffffff" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="${id}-rim" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#fda4af" stop-opacity="0.9"/>
      <stop offset="100%" stop-color="#9f1239" stop-opacity="0.5"/>
    </linearGradient>
  </defs>`;
}

function wrap(id, body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">${rubyDefs(id)}\n  ${body.trim()}\n</svg>\n`;
}

const ICONS = [
  {
    name: '01-start',
    title: 'Старт / Запуск',
    body: (id) => `
      <path d="M36 8 C46 10 54 18 56 28 C52 38 42 46 30 48 L16 34 C18 22 26 12 36 8 Z" fill="url(#${id}-ruby)" stroke="url(#${id}-rim)" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M22 40 L12 42 L18 32 Z" fill="url(#${id}-ruby)"/>
      <path d="M24 42 L22 52 L32 46 Z" fill="url(#${id}-ruby)"/>
      <circle cx="38" cy="26" r="5.5" fill="#f5f2ef" fill-opacity="0.92"/>
      <path d="M36 11 C44 13 50 19 52 27 C47 20 42 15 36 11 Z" fill="url(#${id}-spec)"/>
      <path d="M18 46 L11 53" stroke="#ff6b86" stroke-width="3" stroke-linecap="round"/>`,
  },
  {
    name: '02-menu',
    title: 'Меню / Каталог',
    body: (id) => `
      <rect x="10" y="10" width="19" height="19" rx="6" fill="url(#${id}-ruby)" stroke="url(#${id}-rim)" stroke-width="1.5"/>
      <rect x="35" y="10" width="19" height="19" rx="6" fill="url(#${id}-ruby-soft)" stroke="#ff385c" stroke-width="2"/>
      <rect x="10" y="35" width="19" height="19" rx="6" fill="url(#${id}-ruby-soft)" stroke="#ff385c" stroke-width="2"/>
      <rect x="35" y="35" width="19" height="19" rx="6" fill="url(#${id}-ruby)" stroke="url(#${id}-rim)" stroke-width="1.5"/>
      <path d="M13 14 H26" stroke="url(#${id}-spec)" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M38 39 H51" stroke="url(#${id}-spec)" stroke-width="2.2" stroke-linecap="round"/>`,
  },
  {
    name: '03-profile',
    title: 'Профиль',
    body: (id) => `
      <circle cx="32" cy="21" r="10.5" fill="url(#${id}-ruby)" stroke="url(#${id}-rim)" stroke-width="1.5"/>
      <path d="M13 52 C13 40.5 21.5 34 32 34 C42.5 34 51 40.5 51 52 C51 54.2 49.2 56 47 56 H17 C14.8 56 13 54.2 13 52 Z" fill="url(#${id}-ruby)" stroke="url(#${id}-rim)" stroke-width="1.5"/>
      <path d="M25 16 C28 13 33 13 37 16" fill="none" stroke="url(#${id}-spec)" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M19 44 C22 39 27 37 32 37 C37 37 42 39 45 44" fill="none" stroke="url(#${id}-spec)" stroke-width="2.2" stroke-linecap="round"/>`,
  },
  {
    name: '04-stars',
    title: 'Звёзды / Оплата',
    body: (id) => `
      <path d="M32 8 L39.2 22.6 L55.4 25 L43.7 36.4 L46.5 52.5 L32 44.9 L17.5 52.5 L20.3 36.4 L8.6 25 L24.8 22.6 Z" fill="url(#${id}-ruby)" stroke="url(#${id}-rim)" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M32 13 L37 23 L48 25 L36 27 L32 13 Z" fill="url(#${id}-spec)"/>`,
  },
  {
    name: '05-shop',
    title: 'Магазин / Витрина',
    body: (id) => `
      <path d="M22 22 V18 C22 12.5 26.5 8 32 8 C37.5 8 42 12.5 42 18 V22" fill="none" stroke="#ff6b86" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M13 22 H51 L54 50 C54.3 53.2 51.8 56 48.6 56 H15.4 C12.2 56 9.7 53.2 10 50 Z" fill="url(#${id}-ruby)" stroke="url(#${id}-rim)" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M17 26 H47" stroke="url(#${id}-spec)" stroke-width="2.4" stroke-linecap="round"/>
      <circle cx="25" cy="31" r="2.2" fill="#f5f2ef"/>
      <circle cx="39" cy="31" r="2.2" fill="#f5f2ef"/>`,
  },
  {
    name: '06-anon',
    title: 'Анонимные вопросы',
    body: (id) => `
      <path d="M10 18 C10 13.6 13.6 10 18 10 H46 C50.4 10 54 13.6 54 18 V38 C54 42.4 50.4 46 46 46 H26 L15 54 V46 H18 C13.6 46 10 42.4 10 38 Z" fill="url(#${id}-ruby)" stroke="url(#${id}-rim)" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M15 14 H49" stroke="url(#${id}-spec)" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M27.5 23 C27.5 20.5 29.5 18.8 32 18.8 C34.5 18.8 36.5 20.4 36.5 22.8 C36.5 24.8 35 25.8 33.4 26.8 C32.2 27.6 32 28.4 32 30" fill="none" stroke="#f5f2ef" stroke-width="3" stroke-linecap="round"/>
      <circle cx="32" cy="35.5" r="2" fill="#f5f2ef"/>`,
  },
  {
    name: '07-support',
    title: 'Поддержка / Чат',
    body: (id) => `
      <path d="M14 33 V30 C14 20 22 12 32 12 C42 12 50 20 50 30 V33" fill="none" stroke="#ff6b86" stroke-width="3.8" stroke-linecap="round"/>
      <rect x="10" y="30" width="10" height="17" rx="5" fill="url(#${id}-ruby)" stroke="url(#${id}-rim)" stroke-width="1.5"/>
      <rect x="44" y="30" width="10" height="17" rx="5" fill="url(#${id}-ruby)" stroke="url(#${id}-rim)" stroke-width="1.5"/>
      <path d="M49 47 C49 51.5 44 54 37 54 H32" fill="none" stroke="#ff6b86" stroke-width="3" stroke-linecap="round"/>
      <circle cx="31" cy="54" r="3" fill="#f5f2ef"/>`,
  },
  {
    name: '08-ai',
    title: 'ИИ / Генерация',
    body: (id) => `
      <path d="M30 8 C32.5 22.5 37.5 27.5 52 30 C37.5 32.5 32.5 37.5 30 52 C27.5 37.5 22.5 32.5 8 30 C22.5 27.5 27.5 22.5 30 8 Z" fill="url(#${id}-ruby)" stroke="url(#${id}-rim)" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M30 13 C31.5 21 34 24 41 26 C34 25 31 22 30 13 Z" fill="url(#${id}-spec)"/>
      <path d="M50 10 C51 14 52 15 56 16 C52 17 51 18 50 22 C49 18 48 17 44 16 C48 15 49 14 50 10 Z" fill="#f5f2ef"/>`,
  },
  {
    name: '09-settings',
    title: 'Настройки',
    body: (id) => `
      <path d="M27.6 10 H36.4 L37.8 15.6 C39.4 16.1 40.9 16.9 42.3 17.9 L47.5 15.4 L52 23.2 L47.6 26.9 C47.9 28.5 47.9 30.2 47.6 31.8 L52 35.5 L47.5 43.3 L42.3 40.8 C40.9 41.8 39.4 42.6 37.8 43.1 L36.4 48.7 H27.6 L26.2 43.1 C24.6 42.6 23.1 41.8 21.7 40.8 L16.5 43.3 L12 35.5 L16.4 31.8 C16.1 30.2 16.1 28.5 16.4 26.9 L12 23.2 L16.5 15.4 L21.7 17.9 C23.1 16.9 24.6 16.1 26.2 15.6 Z" fill="url(#${id}-ruby)" stroke="url(#${id}-rim)" stroke-width="1.5" stroke-linejoin="round"/>
      <circle cx="32" cy="29.4" r="7.5" fill="#080708" stroke="#fda4af" stroke-width="1.8"/>`,
  },
  {
    name: '10-bell',
    title: 'Уведомления',
    body: (id) => `
      <path d="M32 10 C22.6 10 16 17.2 16 26.5 V37 L11 44 H53 L48 37 V26.5 C48 17.2 41.4 10 32 10 Z" fill="url(#${id}-ruby)" stroke="url(#${id}-rim)" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M26 48 C27 51.5 29.3 53.5 32 53.5 C34.7 53.5 37 51.5 38 48" fill="none" stroke="#ff6b86" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M22 22 C24 16.5 28 14 32 14" fill="none" stroke="url(#${id}-spec)" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="46" cy="15" r="5" fill="#f5f2ef"/>`,
  },
  {
    name: '11-miniapp',
    title: 'Mini App / Ссылка',
    body: (id) => `
      <rect x="10" y="12" width="44" height="40" rx="10" fill="url(#${id}-ruby-soft)" stroke="#ff385c" stroke-width="2.5"/>
      <path d="M10 23 H54" stroke="#ff385c" stroke-width="2"/>
      <circle cx="17" cy="17.5" r="1.8" fill="#f5f2ef"/>
      <circle cx="23" cy="17.5" r="1.8" fill="#ff6b86"/>
      <path d="M27 42 L39 30 M39 30 H30 M39 30 V39" fill="none" stroke="#f5f2ef" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>`,
  },
  {
    name: '12-lock',
    title: 'Доступ / Деанон',
    body: (id) => `
      <path d="M21 26 V20 C21 13.9 25.9 9 32 9 C38.1 9 43 13.9 43 20 V26" fill="none" stroke="#ff6b86" stroke-width="3.8" stroke-linecap="round"/>
      <rect x="14" y="25" width="36" height="28" rx="8" fill="url(#${id}-ruby)" stroke="url(#${id}-rim)" stroke-width="1.5"/>
      <path d="M19 29 H45" stroke="url(#${id}-spec)" stroke-width="2.2" stroke-linecap="round"/>
      <circle cx="32" cy="37" r="3.5" fill="#f5f2ef"/>
      <path d="M32 40 V46" stroke="#f5f2ef" stroke-width="3" stroke-linecap="round"/>`,
  },
];

for (const ic of ICONS) {
  const svg = wrap(ic.name, ic.body(ic.name));
  fs.writeFileSync(path.join(OUT, `${ic.name}.svg`), svg, 'utf8');
}

// Render visual preview sheet (dark + light)
const cardsDark = ICONS.map((ic) => {
  const svg = fs.readFileSync(path.join(OUT, `${ic.name}.svg`), 'utf8');
  return `<div class="card"><div class="stage">${svg}</div><div class="t">${ic.title}</div><div class="n">${ic.name}.svg</div></div>`;
}).join('\n');

const html = `<!doctype html>
<html lang="ru"><head><meta charset="utf-8"><style>
  * { box-sizing:border-box; margin:0; padding:0; }
  body { background:#080708; color:#f5f2ef; font-family:-apple-system,BlinkMacSystemFont,"Onest",sans-serif; padding:40px; width:1280px; }
  h1 { font-size:26px; font-weight:700; margin-bottom:6px; }
  .sub { color:#9b9498; font-size:14px; margin-bottom:28px; }
  .grid { display:grid; grid-template-columns:repeat(4,1fr); gap:18px; }
  .card { background:#121012; border:1px solid #262226; border-radius:20px; padding:22px; display:flex; flex-direction:column; align-items:center; gap:10px; }
  .stage { width:84px; height:84px; display:flex; align-items:center; justify-content:center; }
  .stage svg { width:64px; height:64px; }
  .t { font-size:14px; font-weight:600; }
  .n { font-size:11px; color:#9b9498; }
</style></head><body>
  <h1>drendor — Пробный SVG-пак иконок для бота (Ruby Glass Style)</h1>
  <div class="sub">12 иконок · 64×64 SVG · Signal Crimson #e11d48 / #ff385c + глянцевые блики</div>
  <div class="grid">${cardsDark}</div>
</body></html>`;

fs.writeFileSync(path.join(WORK, 'preview.html'), html, 'utf8');
console.log(`Generated ${ICONS.length} ruby bot icons in ${OUT}`);
