import { MiniAppBuilderItem, MiniAppStylePrefs, MiniAppTemplateId } from '../../api/types';
import type { KubaiIconName } from '../KubaiIcon';

export type BuiltinMiniAppArchetype =
  | 'shop'
  | 'vpn'
  | 'food'
  | 'booking'
  | 'course'
  | 'club'
  | 'donate'
  | 'tickets'
  | 'bio'
  | 'wheel'
  | 'case'
  | 'referral';

export interface MiniAppArchetypeMeta {
  id: BuiltinMiniAppArchetype;
  label: string;
  badge: string;
  shortDesc: string;
  defaultTitle: string;
  defaultCta: string;
  icon: KubaiIconName;
}

export const MINIAPP_ARCHETYPES: MiniAppArchetypeMeta[] = [
  {
    id: 'shop',
    label: 'Магазин',
    badge: 'E-commerce',
    shortDesc: 'Каталог 2×2, поиск, фильтры, корзина и оплата Stars / CryptoBot / СБП.',
    defaultTitle: 'Nordic Store',
    defaultCta: 'Оформить заказ',
    icon: 'mod-payment',
  },
  {
    id: 'vpn',
    label: 'VPN-панель',
    badge: 'SaaS',
    shortDesc: 'Шкала трафика, локации серверов с пингом, копирование VLESS-ключа и продление.',
    defaultTitle: 'Pulse VPN',
    defaultCta: 'Продлить доступ',
    icon: 'ui-shield',
  },
  {
    id: 'case',
    label: 'Кейсы',
    badge: 'Луутбокс',
    shortDesc: 'Рулетка-лента с редкостями (Rare / Epic / Mythic), конфетти при дропе и инвентарь.',
    defaultTitle: 'Drop Vault',
    defaultCta: 'Открыть кейс',
    icon: 'mod-delivery',
  },
  {
    id: 'referral',
    label: 'Тапалка',
    badge: 'Реф-хаб',
    shortDesc: 'Интерактивная сфера с +1 эффектами, квесты на баллы, реф-ссылка и лидерборд.',
    defaultTitle: 'Pulse Tap',
    defaultCta: 'Забрать награду',
    icon: 'mod-tag_crm',
  },
  {
    id: 'food',
    label: 'Доставка еды',
    badge: 'HoReCa',
    shortDesc: 'Меню с весом и категориями, добавки к блюду, время доставки и корзина.',
    defaultTitle: 'Kuro Kitchen',
    defaultCta: 'Заказать доставку',
    icon: 'mod-delivery',
  },
  {
    id: 'booking',
    label: 'Запись',
    badge: 'Сервис',
    shortDesc: 'Календарь дат на неделю, список услуг с длительностью и выбор свободного слота.',
    defaultTitle: 'Forma Studio',
    defaultCta: 'Подтвердить запись',
    icon: 'mod-db_action',
  },
  {
    id: 'course',
    label: 'Онлайн-курс',
    badge: 'EdTech',
    shortDesc: 'Прогресс прохождения, список уроков с отметками и встроенный ридер конспектов.',
    defaultTitle: 'Design Academy',
    defaultCta: 'Открыть доступ',
    icon: 'ui-modules',
  },
  {
    id: 'club',
    label: 'VIP-клуб',
    badge: 'Комьюнити',
    shortDesc: 'Карта резидента, уровни подписки, привилегии и вход в закрытый Telegram-канал.',
    defaultTitle: 'Founders Club',
    defaultCta: 'Вступить в клуб',
    icon: 'ui-crown',
  },
  {
    id: 'donate',
    label: 'Донаты',
    badge: 'Авторы',
    shortDesc: 'Прогресс цели сбора, быстрые суммы поддержки и лента сообщений донатеров.',
    defaultTitle: 'Studio Support',
    defaultCta: 'Поддержать проект',
    icon: 'pay-stars',
  },
  {
    id: 'tickets',
    label: 'Билеты',
    badge: 'События',
    shortDesc: 'Афиша мероприятия, выбор категории билета и цифровой QR-пропуск внутри.',
    defaultTitle: 'Loft Sessions',
    defaultCta: 'Купить билет',
    icon: 'ui-channel',
  },
  {
    id: 'bio',
    label: 'Визитка',
    badge: 'Бренд',
    shortDesc: 'Bento-метрики, кейсы, быстрые ссылки и форма заявки в Telegram.',
    defaultTitle: 'Alexey Studio',
    defaultCta: 'Отправить заявку',
    icon: 'ui-users',
  },
  {
    id: 'wheel',
    label: 'Рулетка',
    badge: 'Геймификация',
    shortDesc: 'Колесо призов, ежедневная серия входов 7 дней и задания на баллы.',
    defaultTitle: 'Bonus Drop',
    defaultCta: 'Крутить колесо',
    icon: 'mod-random',
  },
];

export const BUILTIN_ARCHETYPE_IDS = new Set<string>(MINIAPP_ARCHETYPES.map((a) => a.id));

export const MINIAPP_ACCENT_SWATCHES: Array<{ label: string; hex: string }> = [
  { label: 'Crimson', hex: '#c80e32' },
  { label: 'Telegram Blue', hex: '#008df2' },
  { label: 'Emerald', hex: '#10b981' },
  { label: 'Amber', hex: '#d97706' },
  { label: 'Violet', hex: '#7c3aed' },
];

export function getArchetypeMeta(mode: MiniAppTemplateId): MiniAppArchetypeMeta {
  return MINIAPP_ARCHETYPES.find((a) => a.id === mode) || MINIAPP_ARCHETYPES[0];
}

export function getDefaultItemsForArchetype(mode: MiniAppTemplateId): MiniAppBuilderItem[] {
  switch (mode) {
    case 'vpn':
      return [
        { id: 'v1', name: 'Нидерланды · AMS-04', tag: '14 ms', price: 290, stars: 149, desc: 'VLESS Reality · 10 Гбит/с · без лимита устройств.' },
        { id: 'v2', name: 'Германия · FRA-02', tag: '19 ms', price: 290, stars: 149, desc: 'Минимальный пинг для игр, звонков и работы с AI.' },
        { id: 'v3', name: 'Финляндия · HEL-01', tag: '24 ms', price: 690, stars: 349, desc: 'Северный маршрут · тариф 3 месяца со скидкой 20%.' },
        { id: 'v4', name: 'США · NYC-08', tag: '72 ms', price: 1990, stars: 990, desc: 'Доступ к американским сервисам · годовой безлимит.' },
      ];
    case 'case':
      return [
        { id: 'cs1', name: 'Telegram Premium · 1 год', tag: 'Mythic', price: 2990, stars: 1490, desc: 'Легендарный дроп с шансом 4% — мгновенная отправка подарком.' },
        { id: 'cs2', name: '500 Telegram Stars', tag: 'Epic', price: 950, stars: 500, desc: 'Редкий баланс Stars прямо на ваш аккаунт в Telegram.' },
        { id: 'cs3', name: 'VPN Pro · 90 дней', tag: 'Rare', price: 690, stars: 349, desc: 'Быстрый VLESS Reality ключ на 3 месяца без лимита.' },
        { id: 'cs4', name: 'Промокод −25% на заказ', tag: 'Common', price: 150, stars: 79, desc: 'Гарантированный бонус, который можно сразу применить в боте.' },
      ];
    case 'referral':
      return [
        { id: 'rf1', name: 'Подписка на Telegram-канал', tag: '+500 б.', price: 0, stars: 500, desc: 'Подпишитесь на основной канал и заберите награду в 1 тап.' },
        { id: 'rf2', name: 'Пригласить 3 друзей', tag: '+1 500 б.', price: 0, stars: 1500, desc: 'За каждого друга по реф-ссылке начисляется +500 баллов.' },
        { id: 'rf3', name: 'Ежедневный чек-ин', tag: '+250 б.', price: 0, stars: 250, desc: 'Заходите каждый день, чтобы умножить серию до ×3.' },
        { id: 'rf4', name: 'Обменять 2 000 б. на VIP', tag: 'Награда', price: 0, stars: 2000, desc: 'Мгновенная активация VIP-доступа или скидки в боте.' },
      ];
    case 'food':
      return [
        { id: 'f1', name: 'Рамен Тонкоцу с уткой', tag: '460 г', price: 690, stars: 349, desc: 'Насыщенный бульон 14 часов, домашняя лапша, яйцо адзитама.' },
        { id: 'f2', name: 'Ролл Лосось Татаки', tag: '240 г', price: 740, stars: 379, desc: 'Обожжённый лосось, крем-сыр, авокадо, соус юдзу.' },
        { id: 'f3', name: 'Поке с тунцом и манго', tag: '380 г', price: 620, stars: 319, desc: 'Рис для суши, свежий тунец, эдамаме, спелое манго.' },
        { id: 'f4', name: 'Матча-тоник со льдом', tag: '350 мл', price: 340, stars: 179, desc: 'Церемониальная матча из Удзи и крафтовый тоник.' },
      ];
    case 'booking':
      return [
        { id: 'b1', name: 'Стрижка и укладка', tag: '60 мин', price: 1800, stars: 900, desc: 'Индивидуальный подбор формы, мытьё и укладка.' },
        { id: 'b2', name: 'Оформление бороды', tag: '40 мин', price: 1100, stars: 550, desc: 'Чёткий контур, уход и горячее полотенце.' },
        { id: 'b3', name: 'Комплекс Всё включено', tag: '90 мин', price: 2600, stars: 1300, desc: 'Стрижка, борода и уход со скидкой 10%.' },
        { id: 'b4', name: 'Консультация мастера', tag: '30 мин', price: 900, stars: 450, desc: 'Персональный разбор стиля и рекомендации.' },
      ];
    case 'course':
      return [
        { id: 'c1', name: '01. Архитектура Telegram-продуктов', tag: 'Пройден', price: 0, stars: 0, desc: '18 мин · Сценарии ботов, Mini Apps и удержание пользователей.' },
        { id: 'c2', name: '02. Дизайн экранов и Liquid Glass', tag: 'Пройден', price: 0, stars: 0, desc: '24 мин · Сетки iOS, контраст OLED и быстрые переходы.' },
        { id: 'c3', name: '03. Подключение Stars и CryptoBot', tag: 'Открыт', price: 0, stars: 0, desc: '31 мин · Боевая приёмка платежей, вебхуки и автовыдача.' },
        { id: 'c4', name: '04. Автоматизация продаж и CRM', tag: 'PRO', price: 2990, stars: 1490, desc: '42 мин · Полный доступ к 12 урокам, шаблонам и разбору.' },
      ];
    case 'club':
      return [
        { id: 'cl1', name: 'Резидент · 1 месяц', tag: 'Популярный', price: 1490, stars: 749, desc: 'Закрытый канал, еженедельные разборы и база шаблонов.' },
        { id: 'cl2', name: 'Резидент · 3 месяца', tag: '−20%', price: 3590, stars: 1790, desc: 'Все материалы клуба + участие в закрытых нетворк-сессиях.' },
        { id: 'cl3', name: 'Founders Pass · год', tag: 'Максимум', price: 11900, stars: 5900, desc: 'Личный чат с основателем, приоритетная поддержка и аудит.' },
        { id: 'cl4', name: 'Гостевой пропуск · 7 дней', tag: 'Тест', price: 290, stars: 149, desc: 'Ознакомительный доступ к чату и последним выпускам.' },
      ];
    case 'donate':
      return [
        { id: 'd1', name: 'Чашка кофе автору', tag: 'Базовый', price: 150, stars: 79, desc: 'Ваш ник появится в ленте благодарностей канала.' },
        { id: 'd2', name: 'Поддержка выпуска', tag: 'Частый выбор', price: 500, stars: 249, desc: 'Сообщение закрепится на стене + ранний доступ к видео.' },
        { id: 'd3', name: 'Спонсор недели', tag: 'Топ', price: 1500, stars: 749, desc: 'Упоминание в описании выпуска и роль в закрытом чате.' },
        { id: 'd4', name: 'Генеральный партнёр', tag: 'VIP', price: 5000, stars: 2490, desc: 'Персональный разбор вашего проекта и ссылка в канале.' },
      ];
    case 'tickets':
      return [
        { id: 't1', name: 'Танцпол · Early Bird', tag: 'Осталось 18', price: 1900, stars: 950, desc: 'Вход с 19:30, основная сцена, моментальный QR-билет.' },
        { id: 't2', name: 'VIP-балкон + Бар', tag: 'Комфорт', price: 4200, stars: 2100, desc: 'Отдельный вход без очереди, посадочное место и welcome-дринк.' },
        { id: 't3', name: 'Backstage + Meet & Greet', tag: 'Лимит 10', price: 8900, stars: 4450, desc: 'Доступ за кулисы, фото с артистами и фирменный мерч.' },
        { id: 't4', name: 'Парный билет (2 гостя)', tag: '−15%', price: 3200, stars: 1600, desc: 'Два прохода на танцпол по единому QR-коду.' },
      ];
    case 'bio':
      return [
        { id: 'l1', name: 'Основной Telegram-канал', tag: '14.2K', price: 0, stars: 0, desc: 'Кейсы, дизайн-разборы и закрытые анонсы каждую неделю.' },
        { id: 'l2', name: 'Задать анонимный вопрос', tag: 'Анонимка', price: 0, stars: 0, desc: 'Сообщение приходит мгновенно, автор остаётся скрыт.' },
        { id: 'l3', name: 'Личный разбор проекта', tag: '60 мин', price: 2900, stars: 1490, desc: 'Аудит продукта, воронки в Telegram и план роста.' },
        { id: 'l4', name: 'Заказать разработку', tag: 'Под ключ', price: 9900, stars: 4950, desc: 'Проектирование бота, Mini App и платёжной логики.' },
      ];
    case 'wheel':
      return [
        { id: 'w1', name: 'Скидка 30% на заказ', tag: 'Шанс 35%', price: 0, stars: 0, desc: 'Промокод DROP30 действует на любую позицию каталога.' },
        { id: 'w2', name: 'VIP-доступ на 7 дней', tag: 'Шанс 25%', price: 0, stars: 0, desc: 'Полный доступ без ограничений на неделю.' },
        { id: 'w3', name: '+250 бонусных баллов', tag: 'Шанс 25%', price: 0, stars: 0, desc: 'Мгновенное зачисление на внутренний баланс клиента.' },
        { id: 'w4', name: 'Секретный приз', tag: 'Шанс 15%', price: 0, stars: 0, desc: 'Индивидуальный подарок от владельца бота.' },
      ];
    default:
      return [
        { id: 'p1', name: 'VPN-ключ · 30 дней', tag: 'Хит', price: 290, stars: 149, desc: 'Высокая скорость VLESS, iOS / Android / macOS, мгновенная выдача.' },
        { id: 'p2', name: 'VIP Подписка · 90 дней', tag: 'Выгодно', price: 690, stars: 349, desc: 'Доступ в закрытый канал и приоритетная поддержка.' },
        { id: 'p3', name: 'Пакет ИИ-ассистента', tag: 'Новое', price: 490, stars: 249, desc: '1 000 запросов к языковой модели без ограничений по сроку.' },
        { id: 'p4', name: 'Годовой доступ Pro', tag: 'Максимум', price: 1990, stars: 990, desc: 'Все обновления, бонусы и персональный статус.' },
      ];
  }
}

export function getDefaultSubtitleForArchetype(mode: MiniAppTemplateId): string {
  switch (mode) {
    case 'vpn':
      return 'Защищённое подключение VLESS Reality за 10 секунд на всех устройствах.';
    case 'case':
      return 'Открывайте кейсы за Stars — каждый дроп попадает в инвентарь и выдаётся ботом.';
    case 'referral':
      return 'Тапайте сферу, выполняйте задания канала и обменивайте баллы на VIP и призы.';
    case 'food':
      return 'Доставка за 25–35 минут по городу · бесплатно от 1 000 ₽.';
    case 'booking':
      return 'Выберите день, услугу и удобное время — напоминание придёт в Telegram.';
    case 'course':
      return 'Практический курс по Telegram-продуктам: видео, конспекты и проверка заданий.';
    case 'club':
      return 'Закрытое сообщество создателей и предпринимателей в Telegram.';
    case 'donate':
      return 'Поддержите новые выпуски — 100% идёт на развитие канала и студии.';
    case 'tickets':
      return '28 декабря · 20:00 · Loft Hall · моментальная выдача QR-билета.';
    case 'bio':
      return 'Проекты, быстрые ссылки и личное сообщение без посредников.';
    case 'wheel':
      return 'Забирайте ежедневный бонус и крутите колесо за гарантированные призы.';
    default:
      return 'Цифровая витрина с мгновенной выдачей. Stars, CryptoBot и СБП.';
  }
}

export function buildAppleMiniAppHtml(opts: {
  title: string;
  subtitle: string;
  ctaLabel: string;
  mode: MiniAppTemplateId;
  style: MiniAppStylePrefs;
  items: MiniAppBuilderItem[];
}): string {
  const safeTitle = (opts.title || 'Drendor Mini App').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const fx = opts.style.fx || 'aurora';
  const cardStyle = opts.style.cardStyle || 'glass';
  const radiusMode = opts.style.radius || 'soft';
  const fontMode = opts.style.font || 'sans';
  const radCard = radiusMode === 'sharp' ? '10px' : radiusMode === 'pill' ? '28px' : '22px';
  const radBtn = radiusMode === 'sharp' ? '8px' : radiusMode === 'pill' ? '999px' : '14px';
  const fontLink =
    fontMode === 'display'
      ? '<link href="https://fonts.googleapis.com/css2?family=Unbounded:wght@500;700&family=Onest:wght@400;600;700&display=swap" rel="stylesheet"/>'
      : fontMode === 'mono'
        ? '<link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;600;700&display=swap" rel="stylesheet"/>'
        : '';
  const bodyFontCss =
    fontMode === 'mono'
      ? '"JetBrains Mono", ui-monospace, monospace'
      : '-apple-system,BlinkMacSystemFont,"SF Pro Text","Onest",system-ui,sans-serif';
  const headFontCss =
    fontMode === 'display'
      ? '"Unbounded","Onest",sans-serif'
      : bodyFontCss;
  const safeCustomCss = (opts.style.customCss || '').replace(/<\/style/gi, '');
  const cfg = {
    theme: opts.style.theme,
    accent: opts.style.accent || '#c80e32',
    dock: opts.style.dock,
    fx,
    cardStyle,
    subtitle: opts.subtitle,
    cta_label: opts.ctaLabel,
    items: opts.items,
  };
  const cfgJson = JSON.stringify(cfg).replace(/<\/script/gi, '<\\/script');
  const safeMode = BUILTIN_ARCHETYPE_IDS.has(opts.mode) ? opts.mode : 'shop';

  return `<!DOCTYPE html>
<html lang="ru"${opts.style.theme === 'light' ? ' data-tma-theme="light"' : ''} data-tma-fx="${fx}" data-tma-cards="${cardStyle}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover"/>
<title>${safeTitle}</title>
<script async src="https://telegram.org/js/telegram-web-app.js"></script>
${fontLink}
<style>
@property --gx{syntax:'<percentage>';initial-value:100%;inherits:true;}
@property --gy{syntax:'<percentage>';initial-value:50%;inherits:true;}
@keyframes brOrbit{0%{--gx:100%;--gy:50%}25%{--gx:100%;--gy:100%}50%{--gx:0%;--gy:100%}75%{--gx:0%;--gy:0%}100%{--gx:100%;--gy:50%}}
@keyframes auroraDrift{0%,100%{transform:translate3d(0,0,0) scale(1)}50%{transform:translate3d(-6%,4%,0) scale(1.12)}}
@keyframes sheenSweep{0%{transform:translateX(-140%) skewX(-18deg)}55%,100%{transform:translateX(260%) skewX(-18deg)}}
@keyframes floatUp{0%{opacity:1;transform:translate(-50%,0) scale(1)}100%{opacity:0;transform:translate(-50%,-56px) scale(1.25)}}
@keyframes pulseGlow{0%,100%{box-shadow:0 0 0 0 rgba(200,14,50,0.45),0 16px 40px rgba(0,0,0,0.45)}50%{box-shadow:0 0 0 14px rgba(200,14,50,0),0 20px 50px rgba(200,14,50,0.34)}}
@keyframes viewIn{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:translateY(0)}}
:root{
  --bg:#080c12;--tile:#151d24;--raised:#1d2730;--surface:#26323d;
  --surface-background:#171F26;--surface-background-rgb:23,31,38;
  --shadow-S:0px 1px 2px 0px rgba(13,22,31,0.72);--shadow-M:0px 8px 32px 0px #0D161F;
  --glass-rim:linear-gradient(126deg,#fff 13.07%,rgba(255,255,255,.2) 25%,rgba(255,255,255,.2) 75%,#fff 87.38%);
  --glass-blend:overlay;
  --ink:rgba(250,252,255,0.93);--muted:rgba(250,252,255,0.66);--faint:#5c6b78;
  --border:rgba(250,252,255,0.1);--border-strong:rgba(250,252,255,0.18);
  --dock-pill:rgba(255,255,255,0.14);
  --cta:#f5f5f7;--cta-ink:#111111;--accent:${opts.style.accent || '#c80e32'};--green:#30d158;--gold:#f59e0b;--epic:#a855f7;--rare:#008df2;
  --tg-theme-bg-color:var(--bg) !important;
  --tg-theme-secondary-bg-color:var(--bg) !important;
  --tg-theme-text-color:var(--ink) !important;
}
[data-tma-theme="light"]{
  --bg:#edf1f5;--tile:#ffffff;--raised:#e8eef4;--surface:#dce4ed;
  --surface-background:#ffffff;--surface-background-rgb:255,255,255;
  --shadow-S:0px 1px 2px 0px rgba(13,22,31,0.09);--shadow-M:0px 8px 28px 0px rgba(13,22,31,0.09);
  --glass-rim:linear-gradient(126deg,#ffffff 13.07%,rgba(13,22,31,0.16) 26%,rgba(13,22,31,0.12) 74%,#ffffff 87.38%);
  --glass-blend:normal;
  --ink:#14191f;--muted:rgba(20,25,31,0.66);--faint:#8e99a6;
  --border:rgba(13,22,31,0.09);--border-strong:rgba(13,22,31,0.15);
  --dock-pill:rgba(13,22,31,0.08);
  --cta:#14191f;--cta-ink:#ffffff;--green:#1f7a36;
}
*{box-sizing:border-box;-webkit-tap-highlight-color:transparent;}
html,body{margin:0;padding:0;min-height:100dvh;background:var(--bg);color:var(--ink);font-family:${bodyFontCss};-webkit-font-smoothing:antialiased;overflow-x:hidden;}
h1,h2,.brand{font-family:${headFontCss};}
.hero,.tile,.row-card,.btile{border-radius:${radCard};}
.btn,.cta-btn,.buy-btn{border-radius:${radBtn};}
${safeCustomCss}
body{padding:0 16px calc(108px + env(safe-area-inset-bottom,0px));position:relative;}
button,input{font-family:inherit;touch-action:manipulation;}

/* Atmospheric Living Background Layer (Aurora / Grain / Clean) */
.fx-bg{position:fixed;inset:-18%;z-index:0;pointer-events:none;transition:opacity .3s ease;}
[data-tma-fx="aurora"] .fx-bg{background:radial-gradient(52% 44% at 16% 12%,color-mix(in srgb,var(--accent) 34%,transparent) 0%,transparent 70%),radial-gradient(50% 42% at 88% 22%,rgba(0,141,242,0.22) 0%,transparent 72%),radial-gradient(46% 42% at 50% 88%,color-mix(in srgb,var(--accent) 22%,transparent) 0%,transparent 74%);animation:auroraDrift 16s ease-in-out infinite;}
[data-tma-fx="snow"] .fx-bg{background:radial-gradient(60% 44% at 50% 0%,rgba(148,197,255,0.20) 0%,transparent 72%),radial-gradient(45% 40% at 84% 78%,color-mix(in srgb,var(--accent) 18%,transparent) 0%,transparent 70%);}
[data-tma-fx="grain"] .fx-bg{background:radial-gradient(58% 46% at 82% 14%,color-mix(in srgb,var(--accent) 26%,transparent) 0%,transparent 68%),radial-gradient(50% 46% at 18% 82%,rgba(124,58,237,0.18) 0%,transparent 72%);}
[data-tma-fx="grain"] .fx-bg::after{content:"";position:absolute;inset:0;opacity:.08;background-image:radial-gradient(rgba(255,255,255,0.9) 0.7px,transparent 0.7px);background-size:6px 6px;}
[data-tma-fx="clean"] .fx-bg{opacity:0;}
canvas#fxCanvas,canvas#confettiCanvas{position:fixed;inset:0;width:100%;height:100%;pointer-events:none;}
canvas#fxCanvas{z-index:1;}
canvas#confettiCanvas{z-index:120;}

/* Scroll-Activated 8-Step Top Blur Header (oled-tma-design) */
.tma-topblur{position:sticky;top:0;z-index:35;margin:0 -16px 10px;padding:12px 16px 10px;transition:background .22s ease,backdrop-filter .22s ease,border-color .22s ease;border-bottom:0.5px solid transparent;}
.tma-topblur.scrolled{background:rgba(var(--surface-background-rgb),0.74);-webkit-backdrop-filter:blur(22px) saturate(180%);backdrop-filter:blur(22px) saturate(180%);border-bottom-color:var(--border);}
.head{display:flex;align-items:center;justify-content:space-between;gap:10px;position:relative;z-index:2;}
.brand-btn{border:0;background:transparent;color:var(--ink);padding:0;display:inline-flex;align-items:center;gap:7px;cursor:pointer;min-width:0;}
.brand-dot{width:9px;height:9px;border-radius:50%;background:var(--accent);box-shadow:0 0 12px var(--accent);flex-shrink:0;}
.brand{font-size:19px;font-weight:750;letter-spacing:-0.03em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
main{position:relative;z-index:2;}

/* Refractive Liquid Glass Surfaces + Card Variations (glass / bento / paper) */
.glass-box{position:relative;box-shadow:var(--shadow-M),var(--shadow-S);border:0;-webkit-backdrop-filter:blur(22px) saturate(180%);backdrop-filter:blur(22px) saturate(180%);background:linear-gradient(90deg,var(--surface-background) 0%,rgba(var(--surface-background-rgb),.94) 17%,rgba(var(--surface-background-rgb),.78) 50%,rgba(var(--surface-background-rgb),.94) 83%,var(--surface-background) 100%);}
.glass-box::before{content:"";position:absolute;inset:0;width:100%;height:100%;border:1px solid transparent;border-radius:inherit;pointer-events:none;background:var(--glass-rim) border-box;mix-blend-mode:var(--glass-blend);-webkit-mask:linear-gradient(#fff 0,#fff 0) padding-box,linear-gradient(#fff 0,#fff 0);mask:linear-gradient(#fff 0,#fff 0) padding-box exclude,linear-gradient(#fff 0,#fff 0);-webkit-mask-composite:destination-out;mask-composite:exclude;}
[data-tma-cards="bento"] .tile,[data-tma-cards="bento"] .row-card,[data-tma-cards="bento"] .btile{background:var(--tile);border:1px solid var(--border-strong);box-shadow:none;-webkit-backdrop-filter:none;backdrop-filter:none;}
[data-tma-cards="bento"] .tile::before,[data-tma-cards="bento"] .row-card::before,[data-tma-cards="bento"] .btile::before{display:none;}
[data-tma-cards="bento"] .tile::after{content:"";position:absolute;top:0;left:18px;right:18px;height:2px;border-radius:99px;background:linear-gradient(90deg,transparent,var(--accent),transparent);opacity:.7;}
[data-tma-cards="paper"] .hero,[data-tma-cards="paper"] .tile,[data-tma-cards="paper"] .row-card{background:linear-gradient(145deg,rgba(var(--surface-background-rgb),0.96),rgba(var(--surface-background-rgb),0.82));background-image:repeating-linear-gradient(45deg,rgba(255,255,255,0.025) 0 2px,transparent 2px 8px);}

.head-pill{height:30px;padding:0 12px;border-radius:999px;color:var(--ink);font-size:12px;font-weight:650;font-variant-numeric:tabular-nums;display:inline-flex;align-items:center;gap:6px;flex-shrink:0;cursor:pointer;transition:transform .12s ease;}
.head-pill:active{transform:scale(0.94);}
.hero{position:relative;overflow:hidden;border-radius:24px;padding:18px;margin-bottom:12px;}
.hero::after{content:"";position:absolute;inset-block:0;left:0;width:42%;pointer-events:none;background:linear-gradient(90deg,transparent,rgba(255,255,255,0.11),transparent);animation:sheenSweep 7.5s ease-in-out infinite;}
.hero-pass{background:linear-gradient(135deg,#1b222c 0%,#10151c 56%,color-mix(in srgb,var(--accent) 44%,#10151c) 100%) !important;color:#f5f5f7;}
.kicker{font-size:10px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:var(--muted);margin-bottom:5px;}
.hero-pass .kicker,.hero-pass p{color:rgba(245,245,247,0.76);}
.hero h1{margin:0 0 5px;font-size:21px;font-weight:750;letter-spacing:-0.03em;line-height:1.15;}
.hero p{margin:0;font-size:13px;color:var(--muted);line-height:1.45;}
.bar-track{height:7px;border-radius:999px;background:var(--raised);overflow:hidden;margin-top:12px;}
.bar-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,var(--accent),color-mix(in srgb,var(--accent) 60%,#fff));transition:width .35s cubic-bezier(.32,.72,0,1);}
.bar-meta{display:flex;justify-content:space-between;font-size:11.5px;color:var(--muted);margin-top:6px;font-variant-numeric:tabular-nums;}
.search-wrap{position:relative;margin-top:12px;}
.search-wrap svg{position:absolute;left:11px;top:50%;transform:translateY(-50%);color:var(--muted);pointer-events:none;}
.search{width:100%;height:38px;padding:0 12px 0 34px;border-radius:12px;border:1px solid var(--border-strong);background:rgba(var(--surface-background-rgb),0.55);color:var(--ink);font-size:13.5px;outline:none;}
.chips{display:flex;gap:6px;overflow-x:auto;padding-bottom:10px;scrollbar-width:none;}
.chips::-webkit-scrollbar{display:none;}
.chip{height:30px;padding:0 12px;border-radius:999px;border:1px solid var(--border-strong);background:rgba(var(--surface-background-rgb),0.72);color:var(--muted);font-size:12px;font-weight:600;white-space:nowrap;cursor:pointer;flex-shrink:0;transition:all .15s ease;}
.chip.active{background:var(--accent);color:#fff;border-color:transparent;box-shadow:0 4px 14px color-mix(in srgb,var(--accent) 40%,transparent);}
.days{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin-bottom:12px;}
.day-btn{padding:8px 4px;border-radius:14px;border:1px solid var(--border);background:rgba(var(--surface-background-rgb),0.75);color:var(--ink);display:flex;flex-direction:column;align-items:center;gap:2px;cursor:pointer;font-variant-numeric:tabular-nums;transition:transform .12s ease;}
.day-btn:active{transform:scale(0.95);}
.day-btn span{font-size:10.5px;color:var(--muted);}
.day-btn strong{font-size:14px;font-weight:700;}
.day-btn.active{background:var(--accent);border-color:transparent;color:#ffffff;}
.day-btn.active span{color:rgba(255,255,255,0.85);}
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;}
.tile{border-radius:21px;padding:13px;color:var(--ink);text-align:left;cursor:pointer;display:flex;flex-direction:column;justify-content:space-between;min-height:146px;transition:transform .16s cubic-bezier(.32,.72,0,1);overflow:hidden;}
.tile:active{transform:scale(0.96);}
.tile-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:12px;gap:4px;}
.icon-box{width:34px;height:34px;border-radius:11px;background:rgba(var(--surface-background-rgb),0.7);border:0.5px solid var(--border-strong);display:grid;place-items:center;color:var(--ink);flex-shrink:0;}
.tag{font-size:10.5px;font-weight:650;padding:3px 8px;border-radius:999px;background:rgba(255,255,255,0.08);color:var(--muted);white-space:nowrap;}
[data-tma-theme="light"] .tag{background:rgba(13,22,31,0.07);}
.tag-green{background:rgba(48,209,88,0.16) !important;color:var(--green) !important;}
.tag-mythic{background:rgba(245,158,11,0.18) !important;color:#fbbf24 !important;}
.tag-epic{background:rgba(168,85,247,0.18) !important;color:#c084fc !important;}
.tag-rare{background:rgba(0,141,242,0.18) !important;color:#38bdf8 !important;}
.stock-bar{height:3px;border-radius:99px;background:rgba(255,255,255,0.08);overflow:hidden;margin-top:8px;}
.stock-bar i{display:block;height:100%;background:linear-gradient(90deg,var(--gold),var(--accent));border-radius:99px;}
.t-name{font-size:13.5px;font-weight:650;letter-spacing:-0.015em;line-height:1.25;margin-bottom:4px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;}
.t-price{font-size:15px;font-weight:750;letter-spacing:-0.02em;font-variant-numeric:tabular-nums;}
.t-unit{font-size:11px;font-weight:500;color:var(--muted);}
.list{display:flex;flex-direction:column;gap:8px;}
.row-card{border-radius:18px;padding:13px 14px;display:flex;align-items:center;justify-content:space-between;gap:10px;color:var(--ink);text-align:left;cursor:pointer;width:100%;transition:transform .14s ease;}
.row-card:active{transform:scale(0.98);}
.ping-dot{width:7px;height:7px;border-radius:50%;background:var(--green);box-shadow:0 0 8px var(--green);display:inline-block;margin-right:5px;}
.slots{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin:10px 0 14px;}
.slot{height:38px;border-radius:11px;border:1px solid var(--border);background:rgba(var(--surface-background-rgb),0.7);color:var(--ink);font-size:13px;font-weight:600;font-variant-numeric:tabular-nums;cursor:pointer;}
.slot.active{background:var(--accent);color:#fff;border-color:transparent;}
.streak{display:grid;grid-template-columns:repeat(7,1fr);gap:5px;margin:10px 0 12px;}
.st-day{padding:7px 2px;border-radius:10px;background:var(--raised);font-size:10px;font-weight:700;color:var(--muted);text-align:center;}
.st-day.done{background:var(--accent);color:#ffffff;}
.wheel-stage{display:flex;flex-direction:column;align-items:center;padding:20px 14px;border-radius:24px;text-align:center;}
.wheel-ring{width:176px;height:176px;border-radius:50%;border:2px solid var(--border-strong);background:conic-gradient(from 0deg,var(--raised) 0 60deg,var(--tile) 60deg 120deg,var(--raised) 120deg 180deg,var(--tile) 180deg 240deg,var(--raised) 240deg 300deg,var(--tile) 300deg 360deg);display:grid;place-items:center;margin:12px 0 14px;transition:transform 2.6s cubic-bezier(.16,1,.24,1);box-shadow:0 12px 32px rgba(0,0,0,0.3);}
.wheel-core{width:58px;height:58px;border-radius:50%;background:var(--bg);border:1.5px solid var(--accent);display:grid;place-items:center;font-size:10.5px;font-weight:750;}
.wheel-ptr{width:10px;height:10px;border-radius:50%;background:var(--accent);box-shadow:0 0 10px var(--accent);margin-bottom:-6px;z-index:2;}

/* Case / Lootbox Reel */
.reel-box{position:relative;width:100%;overflow:hidden;border-radius:18px;padding:12px 0;background:rgba(0,0,0,0.28);border:1px solid var(--border-strong);margin:12px 0 14px;}
[data-tma-theme="light"] .reel-box{background:rgba(13,22,31,0.06);}
.reel-needle{position:absolute;top:0;bottom:0;left:50%;width:2px;background:var(--accent);box-shadow:0 0 12px var(--accent);z-index:4;transform:translateX(-50%);}
.reel-track{display:flex;gap:8px;padding-left:50%;transform:translateX(-170px);transition:transform 3.1s cubic-bezier(.12,.84,.18,1);will-change:transform;}
.reel-card{width:108px;flex-shrink:0;border-radius:14px;padding:10px 8px;background:var(--tile);border:1px solid var(--border-strong);text-align:center;display:flex;flex-direction:column;gap:5px;align-items:center;}
.reel-card.r-mythic{border-color:#fbbf24;box-shadow:inset 0 0 20px rgba(245,158,11,0.22);}
.reel-card.r-epic{border-color:#c084fc;box-shadow:inset 0 0 20px rgba(168,85,247,0.22);}
.reel-card.r-rare{border-color:#38bdf8;box-shadow:inset 0 0 18px rgba(0,141,242,0.2);}

/* Tapper Orb */
.tap-wrap{position:relative;display:flex;flex-direction:column;align-items:center;padding:18px 14px;border-radius:24px;text-align:center;margin-bottom:12px;}
.tap-orb{width:154px;height:154px;border-radius:50%;border:2px solid rgba(255,255,255,0.26);background:radial-gradient(circle at 32% 28%,#ff6b8b 0%,var(--accent) 46%,#4c0519 100%);color:#fff;font-size:26px;font-weight:800;letter-spacing:-0.03em;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;margin:12px 0;animation:pulseGlow 2.4s ease-in-out infinite;transition:transform 85ms ease-out;position:relative;overflow:hidden;}
.tap-orb:active{transform:scale(0.91);}
.tap-pop{position:fixed;font-size:18px;font-weight:800;color:#fff;text-shadow:0 2px 10px var(--accent);pointer-events:none;z-index:130;animation:floatUp .65s ease-out forwards;}

.bento{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-bottom:10px;}
.btile{border-radius:20px;padding:14px;}
.bval{font-size:20px;font-weight:750;letter-spacing:-0.03em;font-variant-numeric:tabular-nums;}
.blbl{font-size:11.5px;color:var(--muted);margin-top:2px;}
.qr-pass{border-radius:22px;padding:18px;text-align:center;margin-bottom:10px;}
.qr-grid{width:116px;height:116px;margin:10px auto;padding:10px;background:#ffffff;border-radius:14px;display:grid;grid-template-columns:repeat(7,1fr);gap:2px;}
.qr-grid i{display:block;border-radius:1.5px;background:#111111;}
.qr-grid i.w{background:transparent;}
.view{display:none;}
.view.active{display:block;animation:viewIn .24s cubic-bezier(.32,.72,0,1);}

/* Floating 3+1 & Minimal Liquid Glass Dock */
.dock-wrap{position:fixed;inset-inline:0;bottom:0;z-index:40;display:flex;justify-content:center;padding:8px 16px calc(env(safe-area-inset-bottom,0px) + 12px);pointer-events:none;}
.dock-row{pointer-events:auto;display:flex;align-items:center;gap:8px;width:100%;max-width:348px;}
.dock-pill,.dock-profile,.head-pill{position:relative;box-shadow:var(--shadow-M),var(--shadow-S);border:0;-webkit-backdrop-filter:blur(24px) saturate(185%);backdrop-filter:blur(24px) saturate(185%);background:linear-gradient(90deg,var(--surface-background) 0%,rgba(var(--surface-background-rgb),.95) 16.77%,rgba(var(--surface-background-rgb),.8) 33.54%,rgba(var(--surface-background-rgb),.7) 50.31%,rgba(var(--surface-background-rgb),.8) 67.08%,rgba(var(--surface-background-rgb),.9) 83.85%,var(--surface-background) 100.62%);}
.dock-pill::before,.dock-profile::before,.head-pill::before{content:"";position:absolute;inset:0;width:100%;height:100%;border:1px solid transparent;border-radius:999px;pointer-events:none;background:var(--glass-rim) border-box;mix-blend-mode:var(--glass-blend);-webkit-mask:linear-gradient(#fff 0,#fff 0) padding-box,linear-gradient(#fff 0,#fff 0);mask:linear-gradient(#fff 0,#fff 0) padding-box exclude,linear-gradient(#fff 0,#fff 0);-webkit-mask-composite:destination-out;mask-composite:exclude;}
.dock-pill{flex:1;display:grid;grid-template-columns:repeat(3,1fr);padding:4px;border-radius:999px;}
.dbtn{height:44px;border:0;border-radius:999px;background:transparent;color:var(--muted);font-size:11px;font-weight:600;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;cursor:pointer;transition:transform .12s ease,background .18s ease,color .16s ease;}
.dbtn:active{transform:scale(0.92);}
.dbtn.active{background:var(--dock-pill);color:var(--ink);}
.dock-profile{width:52px;height:52px;flex-shrink:0;border-radius:50%;color:var(--muted);display:grid;place-items:center;cursor:pointer;transition:transform .12s ease;}
.dock-profile:active{transform:scale(0.92);}
.dock-profile.active{color:var(--ink);}

/* Liquid Glass Bottom Sheet + Orbiting Specular CTA */
.sheet-bg{position:fixed;inset:0;z-index:80;background:rgba(0,0,0,0.58);-webkit-backdrop-filter:blur(12px);backdrop-filter:blur(12px);opacity:0;pointer-events:none;transition:opacity .24s ease;display:flex;align-items:flex-end;justify-content:center;}
.sheet-bg.open{opacity:1;pointer-events:auto;}
.sheet{width:100%;max-width:440px;border-radius:28px 28px 0 0;padding:10px 18px calc(24px + env(safe-area-inset-bottom,0px));transform:translateY(100%);transition:transform .38s cubic-bezier(.32,.72,0,1);}
.sheet-bg.open .sheet{transform:translateY(0);}
.handle{width:36px;height:4px;border-radius:99px;background:var(--border-strong);margin:0 auto 14px;}
.quote{position:relative;overflow:hidden;border-radius:12px;background:rgba(var(--surface-background-rgb),0.55);border:0.5px solid var(--border);padding:10px 12px 10px 14px;font-size:12.5px;color:var(--muted);line-height:1.45;margin-bottom:14px;}
.quote::before{content:"";position:absolute;inset-block:0;left:0;width:3px;background:var(--accent);}
.stepper{display:inline-flex;align-items:center;gap:10px;height:44px;padding:0 12px;border-radius:14px;background:rgba(var(--surface-background-rgb),0.75);border:1px solid var(--border-strong);}
.stepper button{border:0;background:transparent;color:var(--ink);font-size:17px;font-weight:600;width:22px;cursor:pointer;}
.cta{position:relative;width:100%;height:44px;border:1px solid transparent;border-radius:15px;background:var(--cta);color:var(--cta-ink);font-size:14.5px;font-weight:650;letter-spacing:-0.015em;cursor:pointer;transition:transform .12s ease;}
.cta:active{transform:scale(0.97);}
.cta-accent{background:linear-gradient(90deg,color-mix(in srgb,var(--accent) 88%,#000) 0%,var(--accent) 50%,color-mix(in srgb,var(--accent) 88%,#000) 100%);color:#ffffff;box-shadow:inset 0 1px 0 rgba(255,255,255,0.28),0 10px 26px color-mix(in srgb,var(--accent) 42%,transparent);--gx:100%;--gy:50%;}
.cta-accent::before{content:"";position:absolute;top:-1px;left:-1px;width:calc(100% + 2px);height:calc(100% + 2px);border-radius:inherit;padding:1px;pointer-events:none;mix-blend-mode:overlay;background:radial-gradient(ellipse at var(--gx) var(--gy),rgba(255,255,255,0.48) 0%,rgba(255,255,255,0.16) 12%,transparent 42%);-webkit-mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);-webkit-mask-composite:xor;mask-composite:exclude;animation:brOrbit 4800ms linear infinite;}
.toast{position:fixed;top:12px;left:14px;right:14px;z-index:110;padding:10px 14px;border-radius:15px;color:var(--ink);font-size:12.5px;font-weight:650;text-align:center;opacity:0;transform:translateY(-12px);pointer-events:none;transition:all .24s cubic-bezier(.32,.72,0,1);}
.toast.show{opacity:1;transform:translateY(0);}
</style>
</head>
<body>
<div class="fx-bg" aria-hidden="true"></div>
<canvas id="fxCanvas" aria-hidden="true"></canvas>
<canvas id="confettiCanvas" aria-hidden="true"></canvas>
<div id="toast" class="toast glass-box"></div>
<div class="tma-topblur" id="topBlur">
  <header class="head">
    <button class="brand-btn" onclick="tapBrand(event)" title="Нажмите для сюрприза">
      <span class="brand-dot"></span>
      <span class="brand">${safeTitle}</span>
    </button>
    <button class="head-pill" id="headBadge" onclick="setTab('second')">Онлайн</button>
  </header>
</div>
<main>
  <section class="view active" id="v-main"></section>
  <section class="view" id="v-second"></section>
  <section class="view" id="v-info"></section>
  <section class="view" id="v-profile"></section>
</main>
<div class="dock-wrap"><div class="dock-row" id="dockRow"></div></div>
<div class="sheet-bg" id="sheetBg" onclick="if(event.target===this)closeSheet()"><div class="sheet glass-box" id="sheetBody"></div></div>
<script>
const MODE = ${JSON.stringify(safeMode)};
const TITLE = ${JSON.stringify(opts.title || 'Drendor Mini App')};
const CFG = ${cfgJson};
const SUB = CFG.subtitle || '';
const ITEMS = Array.isArray(CFG.items) ? CFG.items : [];
let activeTab = 'main', activeCat = 'Все', query = '', cart = [], sheetQty = 1;
let selectedDay = 'Пн 21', selectedSlot = '18:00', selectedMod = 'Стандарт', wheelDeg = 0, wonPrize = '';
let doneLessons = new Set(['c1','c2']), donateTotal = 68400, donateGoal = 100000, donatePick = 500;
let caseSpinning = false, caseWon = null, inventory = [];
let tapCoins = 1240, tapEnergy = 92, tapQuestDone = new Set(), promoClaimed = false;

function haptic(type){
  try {
    const hf = window.Telegram && window.Telegram.WebApp && window.Telegram.WebApp.HapticFeedback;
    if (!hf) return;
    if (type === 'success') hf.notificationOccurred('success');
    else hf.impactOccurred(type || 'light');
  } catch(_) {}
}
function esc(s){ return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function showToast(m){ const e=document.getElementById('toast'); e.textContent=m; e.classList.add('show'); clearTimeout(window.__tt); window.__tt=setTimeout(()=>e.classList.remove('show'),2100); }
function copyText(txt, msg){
  try { navigator.clipboard && navigator.clipboard.writeText(txt); } catch(_) {}
  haptic('success');
  showToast(msg || 'Скопировано');
}

/* Scroll-Activated Top Blur */
window.addEventListener('scroll', () => {
  const tb = document.getElementById('topBlur');
  if (tb) tb.classList.toggle('scrolled', window.scrollY > 2);
}, { passive: true });

/* Physics Brand Confetti Engine */
const cfCanvas = document.getElementById('confettiCanvas');
const cfCtx = cfCanvas ? cfCanvas.getContext('2d') : null;
let cfParts = [], cfRaf = 0;
function burstConfetti(cx, cy, count){
  if (!cfCanvas || !cfCtx) return;
  cfCanvas.width = window.innerWidth;
  cfCanvas.height = window.innerHeight;
  const cols = [CFG.accent || '#c80e32', '#ffffff', '#008df2', '#30d158', '#fbbf24'];
  const ox = cx || window.innerWidth / 2;
  const oy = cy || window.innerHeight * 0.32;
  for (let i = 0; i < (count || 42); i++) {
    const ang = (Math.PI * 2 * i) / (count || 42) + (Math.random() - 0.5) * 0.5;
    const spd = 2.8 + Math.random() * 6.4;
    cfParts.push({
      x: ox, y: oy, vx: Math.cos(ang)*spd, vy: Math.sin(ang)*spd - 3.2,
      s: 4 + Math.random()*5, c: cols[i % cols.length],
      r: Math.random()*360, vr: (Math.random()-0.5)*14, life: 1
    });
  }
  if (!cfRaf) tickConfetti();
}
function tickConfetti(){
  cfCtx.clearRect(0, 0, cfCanvas.width, cfCanvas.height);
  cfParts = cfParts.filter(p => p.life > 0.02);
  for (const p of cfParts) {
    p.x += p.vx; p.y += p.vy; p.vy += 0.19; p.vx *= 0.985; p.r += p.vr; p.life -= 0.016;
    cfCtx.save(); cfCtx.globalAlpha = Math.max(0, p.life);
    cfCtx.translate(p.x, p.y); cfCtx.rotate(p.r * Math.PI / 180);
    cfCtx.fillStyle = p.c; cfCtx.fillRect(-p.s/2, -p.s/2, p.s, p.s * 0.6);
    cfCtx.restore();
  }
  if (cfParts.length > 0) cfRaf = requestAnimationFrame(tickConfetti);
  else { cfRaf = 0; cfCtx.clearRect(0, 0, cfCanvas.width, cfCanvas.height); }
}
function tapBrand(ev){ haptic('medium'); burstConfetti(ev.clientX, ev.clientY, 34); showToast(TITLE + ' · Liquid Glass'); }

/* Optional Depth-Layered Snow Canvas (fx === 'snow') */
(function initSnow(){
  if (CFG.fx !== 'snow') return;
  const cv = document.getElementById('fxCanvas');
  if (!cv) return;
  const ctx = cv.getContext('2d');
  let w = cv.width = window.innerWidth, h = cv.height = window.innerHeight;
  window.addEventListener('resize', () => { w = cv.width = window.innerWidth; h = cv.height = window.innerHeight; });
  const flakes = Array.from({length: 52}, () => {
    const z = Math.pow(Math.random(), 1.15);
    return { x: Math.random()*w, y: Math.random()*h, z, r: 1 + z*2.6, vy: 0.45 + z*1.3, ph: Math.random()*6.28 };
  });
  function frame(){
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = CFG.theme === 'light' ? 'rgba(0,141,242,0.28)' : 'rgba(255,255,255,0.68)';
    for (const f of flakes) {
      f.y += f.vy; f.ph += 0.015; f.x += Math.sin(f.ph) * (0.35 + f.z * 0.5);
      if (f.y > h + 8) { f.y = -8; f.x = Math.random()*w; }
      ctx.globalAlpha = 0.25 + f.z * 0.65;
      ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, Math.PI*2); ctx.fill();
    }
    requestAnimationFrame(frame);
  }
  frame();
})();

const ICONS = {
  grid:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="2"/><rect x="14" y="3" width="7" height="7" rx="2"/><rect x="3" y="14" width="7" height="7" rx="2"/><rect x="14" y="14" width="7" height="7" rx="2"/></svg>',
  bag:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 8h12l-1 12H7L6 8Z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/></svg>',
  info:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 16v-4M12 8h.01"/></svg>',
  user:'<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>',
  box:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9L12 3Z"/></svg>',
  clock:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  shield:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3l7 3v6c0 4.5-3 7.8-7 9-4-1.2-7-4.5-7-9V6l7-3Z"/></svg>',
  play:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><polygon points="6 4 20 12 6 20 6 4"/></svg>',
  check:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M5 13l4 4L19 7"/></svg>',
  ticket:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4V8Z"/></svg>',
  arrow:'<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M9 6l6 6-6 6"/></svg>',
  search:'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
  spark:'<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3Z"/></svg>'
};
function labelsForMode(){
  const map = {
    shop:['Витрина','Заказ'], vpn:['Серверы','Ключ'], case:['Кейс','Инвентарь'], referral:['Тапать','Топ'],
    food:['Меню','Корзина'], booking:['Услуги','Записи'], course:['Уроки','Доступ'], club:['Клуб','Карта'],
    donate:['Сбор','Стена'], tickets:['Афиша','Билеты'], bio:['Ссылки','Заявка'], wheel:['Колесо','Призы']
  };
  return map[MODE] || ['Витрина','Заказ'];
}
function rarityCls(tag){
  const t = String(tag||'').toLowerCase();
  if (t.includes('myth')) return 'r-mythic';
  if (t.includes('epic')) return 'r-epic';
  if (t.includes('rare')) return 'r-rare';
  return '';
}
function rarityTagCls(tag){
  const t = String(tag||'').toLowerCase();
  if (t.includes('myth')) return 'tag-mythic';
  if (t.includes('epic')) return 'tag-epic';
  if (t.includes('rare')) return 'tag-rare';
  return '';
}
function renderDock(){
  const [mLbl, sLbl] = labelsForMode();
  const row = document.getElementById('dockRow');
  if (CFG.dock === 'minimal') {
    row.innerHTML = '<nav class="dock-pill"><button class="dbtn '+(activeTab==='main'?'active':'')+'" onclick="setTab(\\'main\\')">'+ICONS.grid+'<span>'+mLbl+'</span></button><button class="dbtn '+(activeTab==='second'?'active':'')+'" onclick="setTab(\\'second\\')">'+ICONS.bag+'<span>'+sLbl+'</span></button><button class="dbtn '+(activeTab==='profile'?'active':'')+'" onclick="setTab(\\'profile\\')">'+ICONS.user+'<span>Профиль</span></button></nav>';
  } else {
    row.innerHTML = '<nav class="dock-pill"><button class="dbtn '+(activeTab==='main'?'active':'')+'" onclick="setTab(\\'main\\')">'+ICONS.grid+'<span>'+mLbl+'</span></button><button class="dbtn '+(activeTab==='second'?'active':'')+'" onclick="setTab(\\'second\\')">'+ICONS.bag+'<span>'+sLbl+'</span></button><button class="dbtn '+(activeTab==='info'?'active':'')+'" onclick="setTab(\\'info\\')">'+ICONS.info+'<span>О нас</span></button></nav><button class="dock-profile '+(activeTab==='profile'?'active':'')+'" onclick="setTab(\\'profile\\')">'+ICONS.user+'</button>';
  }
}
function renderMain(){
  const el = document.getElementById('v-main');
  if (MODE === 'case') {
    const pool = ITEMS.length ? ITEMS : [{id:'d1',name:'500 Stars',tag:'Epic',price:950,stars:500}];
    const seq = Array.from({length: 26}, (_, i) => pool[i % pool.length]);
    el.innerHTML = '<div class="wheel-stage glass-box"><div class="kicker">TELEGRAM DROP VAULT · LIVE</div><h1 style="margin:0 0 4px;font-size:20px;font-weight:750;letter-spacing:-0.03em;">'+esc(TITLE)+'</h1><p style="margin:0;font-size:12.5px;color:var(--muted);">'+esc(SUB)+'</p><div class="reel-box"><div class="reel-needle"></div><div class="reel-track" id="reelTrack">'+seq.map(it=>'<div class="reel-card '+rarityCls(it.tag)+'"><span class="icon-box" style="width:30px;height:30px">'+ICONS.spark+'</span><span class="tag '+rarityTagCls(it.tag)+'">'+esc(it.tag||'Drop')+'</span><div style="font-size:11px;font-weight:700;line-height:1.2">'+esc(it.name)+'</div></div>').join('')+'</div></div><button class="cta cta-accent" onclick="openCase()">'+(caseSpinning?'Открываем кейс...':(CFG.cta_label||'Открыть кейс')+' · 99 Stars')+'</button>'+(caseWon?'<div class="quote" style="margin-top:12px;width:100%;text-align:left;">Выпало: <b>'+esc(caseWon.name)+'</b> ('+esc(caseWon.tag)+') — добавлено в инвентарь</div>':'')+'</div>'
      + '<div class="kicker" style="margin:12px 0 8px 4px">Содержимое кейса</div><div class="grid">'+pool.map(it=>'<button class="tile glass-box" onclick="openItemSheet(\\''+esc(it.id)+'\\')"><div class="tile-head"><span class="icon-box">'+ICONS.spark+'</span><span class="tag '+rarityTagCls(it.tag)+'">'+esc(it.tag||'Drop')+'</span></div><div><div class="t-name">'+esc(it.name)+'</div><div class="t-price">'+Number(it.stars||99)+' <span class="t-unit">Stars</span></div></div></button>').join('')+'</div>';
    return;
  }
  if (MODE === 'referral') {
    el.innerHTML = '<div class="tap-wrap glass-box"><div class="kicker">БАЛАНС БАЛЛОВ · УРОВЕНЬ PRO</div><div style="font-size:32px;font-weight:800;letter-spacing:-0.04em;font-variant-numeric:tabular-nums;" id="tapBal">'+tapCoins.toLocaleString('ru-RU')+'</div><button class="tap-orb" onclick="doTap(event)"><span>TAP</span><span style="font-size:11px;opacity:.82;font-weight:600">+5 баллов</span></button><div style="width:100%"><div class="bar-track"><div class="bar-fill" style="width:'+tapEnergy+'%"></div></div><div class="bar-meta"><span>Энергия '+tapEnergy+'/100</span><span style="color:var(--green)">×2 Буст активен</span></div></div></div>'
      + '<div class="list">'+ITEMS.map(it=>{ const done=tapQuestDone.has(it.id); return '<button class="row-card glass-box" onclick="claimQuest(\\''+esc(it.id)+'\\', event)"><div style="display:flex;align-items:center;gap:10px;min-width:0;"><span class="icon-box" style="'+(done?'background:rgba(48,209,88,0.18);color:var(--green)':'')+'">'+(done?ICONS.check:ICONS.spark)+'</span><div style="min-width:0;"><div style="font-size:13.5px;font-weight:650;">'+esc(it.name)+'</div><div style="font-size:11.5px;color:var(--muted);">'+esc(it.desc||'')+'</div></div></div><span class="tag '+(done?'tag-green':'')+'">'+(done?'Забрано':esc(it.tag||'+500 б.'))+'</span></button>'; }).join('')+'</div>';
    return;
  }
  if (MODE === 'vpn') {
    el.innerHTML = '<div class="hero hero-pass glass-box"><div class="kicker">VLESS REALITY · ЗАЩИЩЕНО</div><h1>'+esc(TITLE)+'</h1><p>Активен до 21 янв · 5 устройств</p><div class="bar-track" style="background:rgba(255,255,255,0.16)"><div class="bar-fill" style="width:28%"></div></div><div class="bar-meta" style="color:rgba(245,245,247,0.74)"><span>48 ГБ использовано</span><span>500 ГБ лимит</span></div></div>'
      + '<div class="list">'+ITEMS.map(it=>'<button class="row-card glass-box" onclick="openItemSheet(\\''+esc(it.id)+'\\')"><div style="display:flex;align-items:center;gap:10px;min-width:0;"><span class="icon-box">'+ICONS.shield+'</span><div style="min-width:0;"><div style="font-size:13.5px;font-weight:650;">'+esc(it.name)+'</div><div style="font-size:11.5px;color:var(--muted);"><span class="ping-dot"></span>'+esc(it.tag||'18 ms')+' · 10 Гбит/с</div></div></div><div style="text-align:right;flex-shrink:0;"><div class="t-price">'+Number(it.price||0)+' ₽</div><div class="t-unit">Ключ</div></div></button>').join('')+'</div>';
    return;
  }
  if (MODE === 'food') {
    const tags = ['Все','Горячее','Роллы','Напитки'];
    el.innerHTML = '<div class="hero glass-box"><div class="kicker">ДОСТАВКА 25–35 МИН</div><h1>'+esc(TITLE)+'</h1><p>'+esc(SUB)+'</p></div>'
      + '<div class="chips">'+tags.map(t=>'<button class="chip '+(activeCat===t?'active':'')+'" onclick="activeCat=\\''+t+'\\';haptic(\\'light\\');renderMain()">'+t+'</button>').join('')+'</div>'
      + '<div class="list">'+ITEMS.map(it=>'<button class="row-card glass-box" onclick="openItemSheet(\\''+esc(it.id)+'\\')"><div style="min-width:0;flex:1;"><div style="font-size:14px;font-weight:650;">'+esc(it.name)+'</div><div style="font-size:11.5px;color:var(--muted);margin-top:2px;">'+esc(it.desc||'')+'</div><div style="margin-top:6px;display:flex;align-items:center;gap:8px;"><span class="t-price">'+Number(it.price||0)+' ₽</span><span class="tag">'+esc(it.tag||'350 г')+'</span></div></div><span class="icon-box">+</span></button>').join('')+'</div>';
    return;
  }
  if (MODE === 'booking') {
    const days = [['Пн','21'],['Вт','22'],['Ср','23'],['Чт','24'],['Пт','25']];
    el.innerHTML = '<div class="hero glass-box"><div class="kicker">ОНЛАЙН-ЗАПИСЬ</div><h1>'+esc(TITLE)+'</h1><p>'+esc(SUB)+'</p></div>'
      + '<div class="days">'+days.map(([d,n])=>{ const k=d+' '+n; return '<button class="day-btn '+(selectedDay===k?'active':'')+'" onclick="selectedDay=\\''+k+'\\';haptic(\\'light\\');renderMain()"><span>'+d+'</span><strong>'+n+'</strong></button>'; }).join('')+'</div>'
      + '<div class="list">'+ITEMS.map(it=>'<button class="row-card glass-box" onclick="openItemSheet(\\''+esc(it.id)+'\\')"><div style="display:flex;align-items:center;gap:10px;min-width:0;"><span class="icon-box">'+ICONS.clock+'</span><div style="min-width:0;"><div style="font-size:14px;font-weight:650;">'+esc(it.name)+'</div><div style="font-size:11.5px;color:var(--muted);">'+esc(it.tag||'60 мин')+' · '+esc(selectedDay)+'</div></div></div><div style="text-align:right;flex-shrink:0;"><div class="t-price">'+Number(it.price||0)+' ₽</div><div class="t-unit">Слоты</div></div></button>').join('')+'</div>';
    return;
  }
  if (MODE === 'course') {
    const pct = Math.round((doneLessons.size / Math.max(1, ITEMS.length)) * 100);
    el.innerHTML = '<div class="hero glass-box"><div class="kicker">ПРОГРЕСС ОБУЧЕНИЯ</div><h1>'+esc(TITLE)+'</h1><p>'+esc(SUB)+'</p><div class="bar-track"><div class="bar-fill" style="width:'+pct+'%"></div></div><div class="bar-meta"><span>Пройдено '+doneLessons.size+' из '+ITEMS.length+'</span><span>'+pct+'%</span></div></div>'
      + '<div class="list">'+ITEMS.map(it=>{ const done=doneLessons.has(it.id); return '<button class="row-card glass-box" onclick="openItemSheet(\\''+esc(it.id)+'\\')"><div style="display:flex;align-items:center;gap:10px;min-width:0;"><span class="icon-box" style="'+(done?'background:rgba(48,209,88,0.16);color:var(--green)':'')+'">'+(done?ICONS.check:ICONS.play)+'</span><div style="min-width:0;"><div style="font-size:13.5px;font-weight:650;">'+esc(it.name)+'</div><div style="font-size:11.5px;color:var(--muted);">'+esc(it.desc||'')+'</div></div></div><span class="tag '+(done?'tag-green':'')+'">'+(done?'Готово':esc(it.tag||'Урок'))+'</span></button>'; }).join('')+'</div>';
    return;
  }
  if (MODE === 'club') {
    el.innerHTML = '<div class="hero hero-pass glass-box"><div class="kicker">MEMBER PASS · #0482</div><h1>'+esc(TITLE)+'</h1><p>'+esc(SUB)+'</p><div style="margin-top:14px;display:flex;justify-content:space-between;align-items:center;font-size:12px;"><span class="tag tag-green">Доступ открыт</span><span style="opacity:.7">drendor.com</span></div></div>'
      + '<div class="grid">'+ITEMS.map(it=>'<button class="tile glass-box" onclick="openItemSheet(\\''+esc(it.id)+'\\')"><div class="tile-head"><span class="icon-box">'+ICONS.shield+'</span><span class="tag">'+esc(it.tag||'Тариф')+'</span></div><div><div class="t-name">'+esc(it.name)+'</div><div class="t-price">'+Number(it.price||0)+' ₽</div></div></button>').join('')+'</div>';
    return;
  }
  if (MODE === 'donate') {
    const pct = Math.min(100, Math.round((donateTotal / donateGoal) * 100));
    el.innerHTML = '<div class="hero glass-box"><div class="kicker">ЦЕЛЬ МЕСЯЦА</div><h1>'+donateTotal.toLocaleString('ru-RU')+' ₽</h1><p>'+esc(SUB)+'</p><div class="bar-track"><div class="bar-fill" style="width:'+pct+'%"></div></div><div class="bar-meta"><span>Собрано '+pct+'%</span><span>Цель '+donateGoal.toLocaleString('ru-RU')+' ₽</span></div></div>'
      + '<div class="chips" style="padding-bottom:12px">'+[150,500,1000,2500].map(v=>'<button class="chip '+(donatePick===v?'active':'')+'" onclick="donatePick='+v+';haptic(\\'light\\');renderMain()">'+v+' ₽</button>').join('')+'</div>'
      + '<button class="cta cta-accent" style="margin-bottom:12px" onclick="donateTotal+=donatePick;haptic(\\'success\\');burstConfetti(null,null,46);renderMain();showToast(\\'Спасибо за поддержку +\\'+donatePick+\\' ₽\\')">'+(CFG.cta_label||'Поддержать')+' · '+donatePick+' ₽</button>'
      + '<div class="list">'+ITEMS.map(it=>'<button class="row-card glass-box" onclick="openItemSheet(\\''+esc(it.id)+'\\')"><div style="min-width:0;"><div style="font-size:13.5px;font-weight:650;">'+esc(it.name)+'</div><div style="font-size:11.5px;color:var(--muted);">'+esc(it.desc||'')+'</div></div><span class="t-price" style="flex-shrink:0">'+Number(it.price||0)+' ₽</span></button>').join('')+'</div>';
    return;
  }
  if (MODE === 'tickets') {
    el.innerHTML = '<div class="hero hero-pass glass-box"><div class="kicker">28 ДЕКАБРЯ · 20:00 · LOFT HALL</div><h1>'+esc(TITLE)+'</h1><p>'+esc(SUB)+'</p></div>'
      + '<div class="list">'+ITEMS.map(it=>'<button class="row-card glass-box" onclick="openItemSheet(\\''+esc(it.id)+'\\')"><div style="display:flex;align-items:center;gap:10px;min-width:0;"><span class="icon-box">'+ICONS.ticket+'</span><div style="min-width:0;"><div style="font-size:13.5px;font-weight:650;">'+esc(it.name)+'</div><div style="font-size:11.5px;color:var(--muted);">'+esc(it.tag||'Билет')+'</div></div></div><div style="text-align:right;flex-shrink:0;"><div class="t-price">'+Number(it.price||0)+' ₽</div><div class="t-unit">Выбрать</div></div></button>').join('')+'</div>';
    return;
  }
  if (MODE === 'wheel') {
    el.innerHTML = '<div class="wheel-stage glass-box"><div class="kicker">ЕЖЕДНЕВНЫЙ БОНУС · СЕРИЯ 4 ДНЯ</div><h1 style="margin:0 0 4px;font-size:20px;font-weight:750;letter-spacing:-0.03em;">'+esc(TITLE)+'</h1><p style="margin:0;font-size:12.5px;color:var(--muted);">'+esc(SUB)+'</p><div class="streak" style="width:100%">'+[1,2,3,4,5,6,7].map(d=>'<div class="st-day '+(d<=4?'done':'')+'">Д'+d+'</div>').join('')+'</div><div class="wheel-ptr"></div><div class="wheel-ring" id="wheelRing" style="transform:rotate('+wheelDeg+'deg)"><div class="wheel-core">DROP</div></div><button class="cta cta-accent" onclick="spinWheel()">'+(wonPrize?'Крутить ещё раз':(CFG.cta_label||'Крутить колесо'))+'</button>'+(wonPrize?'<div class="quote" style="margin-top:12px;width:100%;text-align:left;">Выпало: <b>'+esc(wonPrize)+'</b></div>':'')+'</div>';
    return;
  }
  if (MODE === 'bio') {
    el.innerHTML = '<div class="hero glass-box"><div class="kicker">ВИЗИТКА</div><h1>'+esc(TITLE)+'</h1><p>'+esc(SUB)+'</p></div>'
      + '<div class="bento"><div class="btile glass-box"><div class="bval">14.2K</div><div class="blbl">Подписчиков</div></div><div class="btile glass-box"><div class="bval">42</div><div class="blbl">Запусков</div></div></div>'
      + '<div class="list">'+ITEMS.map(it=>'<button class="row-card glass-box" onclick="openItemSheet(\\''+esc(it.id)+'\\')"><div style="min-width:0;"><div style="font-size:14px;font-weight:650;">'+esc(it.name)+'</div><div style="font-size:12px;color:var(--muted);margin-top:2px;">'+esc(it.desc||'')+'</div></div><span style="color:var(--muted);flex-shrink:0;">'+ICONS.arrow+'</span></button>').join('')+'</div>';
    return;
  }
  const tags = ['Все', ...Array.from(new Set(ITEMS.map(x=>x.tag).filter(Boolean)))];
  const list = ITEMS.filter(it => (activeCat==='Все' || it.tag===activeCat) && (!query || (it.name||'').toLowerCase().includes(query)));
  el.innerHTML = '<div class="hero glass-box"><div class="kicker">ВИТРИНА 24/7</div><h1>'+esc(TITLE)+'</h1><p>'+esc(SUB)+'</p><div class="search-wrap">'+ICONS.search+'<input class="search" placeholder="Поиск по каталогу" value="'+esc(query)+'" oninput="query=this.value.toLowerCase();renderMain()"/></div></div>'
    + (tags.length>2 ? '<div class="chips">'+tags.map(t=>'<button class="chip '+(activeCat===t?'active':'')+'" onclick="activeCat=\\''+esc(t)+'\\';haptic(\\'light\\');renderMain()">'+esc(t)+'</button>').join('')+'</div>' : '')
    + '<div class="grid">'+list.map((it,idx)=>'<button class="tile glass-box" onclick="openItemSheet(\\''+esc(it.id)+'\\')"><div class="tile-head"><span class="icon-box">'+ICONS.box+'</span>'+(it.tag?'<span class="tag">'+esc(it.tag)+'</span>':'')+'</div><div><div class="t-name">'+esc(it.name)+'</div><div class="t-price">'+Number(it.price||0)+' ₽ <span class="t-unit">· '+Number(it.stars||Math.max(1,Math.round((it.price||99)/2)))+' Stars</span></div><div class="stock-bar"><i style="width:'+(62 - (idx%3)*18)+'%"></i></div></div></button>').join('')+'</div>';
}
function renderSecond(){
  const el = document.getElementById('v-second');
  const sum = cart.reduce((s,c)=>s+Number(c.price||0)*c.qty,0);
  const [, sLbl] = labelsForMode();
  document.getElementById('headBadge').textContent = MODE==='case'
    ? ('Дропы: '+inventory.length)
    : MODE==='referral'
    ? (tapCoins.toLocaleString('ru-RU')+' б.')
    : cart.length ? (sLbl+': '+cart.reduce((s,c)=>s+c.qty,0)) : (MODE==='vpn'?'Активен':MODE==='tickets'?'28 дек':'Онлайн');

  if (MODE === 'case') {
    if (!inventory.length) {
      el.innerHTML = '<div class="hero glass-box"><div class="kicker">ИНВЕНТАРЬ</div><h1>Пока пусто</h1><p>Откройте кейс на главном экране — все выпавшие призы появятся здесь.</p></div>';
      return;
    }
    el.innerHTML = '<div class="hero glass-box"><div class="kicker">ВАШИ ДРОПЫ</div><h1>'+inventory.length+' предметов</h1><p>Выведите приз в Telegram-бот или обменяйте на Stars.</p></div><div class="list">'+inventory.map((d,i)=>'<div class="row-card glass-box" style="cursor:default;"><div><div style="font-size:13.5px;font-weight:700">'+esc(d.name)+'</div><span class="tag '+rarityTagCls(d.tag)+'" style="margin-top:4px;display:inline-block">'+esc(d.tag)+'</span></div><button class="chip active" onclick="inventory.splice('+i+',1);haptic(\\'success\\');burstConfetti(null,null,36);renderSecond();showToast(\\'Приз отправлен в Telegram-бот\\')">Забрать</button></div>').join('')+'</div>';
    return;
  }
  if (MODE === 'referral') {
    const leaders = [
      {n:'@alex_crypto', p:'18 400 б.', r:'1'},
      {n:'@m_voronov', p:'14 950 б.', r:'2'},
      {n:'@ekaterina_k', p:'11 200 б.', r:'3'},
      {n:'Вы', p:tapCoins.toLocaleString('ru-RU')+' б.', r:'12'},
    ];
    el.innerHTML = '<div class="hero glass-box"><div class="kicker">РЕФЕРАЛЬНАЯ ПРОГРАММА</div><h1>Приглашай друзей</h1><p>Получайте +500 баллов и 15% от покупок каждого приглашённого.</p><button class="cta cta-accent" style="margin-top:12px" onclick="copyText(\\'https://t.me/drendor_bot?start=ref_6252527489\\', \\'Реферальная ссылка скопирована\\')">Скопировать реф-ссылку</button></div><div class="list">'+leaders.map(l=>'<div class="row-card glass-box" style="cursor:default;"><div style="display:flex;align-items:center;gap:10px;"><span class="icon-box" style="font-weight:750;font-size:12px;">#'+l.r+'</span><strong style="font-size:13.5px;">'+l.n+'</strong></div><span class="tag tag-green">'+l.p+'</span></div>').join('')+'</div>';
    return;
  }
  if (MODE === 'tickets') {
    const bits = '1110111101010110111010010100111011110010011101011'.split('');
    el.innerHTML = '<div class="qr-pass glass-box"><div class="kicker">ЦИФРОВОЙ QR-ПРОПУСК</div><div style="font-size:17px;font-weight:700">'+esc(cart[0]?cart[0].name:'Танцпол · Early Bird')+'</div><div class="qr-grid">'+bits.map(b=>'<i class="'+(b==='0'?'w':'')+'"></i>').join('')+'</div><div style="font-size:12px;color:var(--muted)">Код #DR-2849 · покажите на входе</div></div>'
      + (cart.length ? '<button class="cta cta-accent" onclick="cart=[];haptic(\\'success\\');burstConfetti(null,null,48);renderSecond();showToast(\\'Билеты подтверждены в боте\\')">Оплатить '+sum+' ₽</button>' : '');
    return;
  }
  if (!cart.length) { el.innerHTML = '<div class="hero glass-box"><div class="kicker">'+sLbl+'</div><h1>Пока пусто</h1><p>Выберите позицию на главном экране — она сразу появится здесь.</p></div>'; return; }
  el.innerHTML = '<div class="hero glass-box"><div class="kicker">ОФОРМЛЕНИЕ</div><h1>Итого '+sum+' ₽</h1><p>Готово к оплате через Telegram Stars, CryptoBot или СБП.</p></div><div class="list" style="margin-bottom:12px;">'+cart.map((c,i)=>'<div class="row-card glass-box" style="cursor:default;"><div><div style="font-size:13.5px;font-weight:650;">'+esc(c.name)+(c.slot?' · '+esc(c.slot):'')+'</div><div style="font-size:11.5px;color:var(--muted);">'+c.qty+' × '+Number(c.price||0)+' ₽</div></div><button onclick="cart.splice('+i+',1);renderSecond()" style="border:0;background:var(--raised);color:var(--ink);border-radius:99px;width:26px;height:26px;cursor:pointer;">×</button></div>').join('')+'</div><button class="cta cta-accent" onclick="cart=[];haptic(\\'success\\');burstConfetti(null,null,52);renderSecond();showToast(\\'Заказ отправлен в Telegram-бот\\')">'+(CFG.cta_label||'Подтвердить')+' · '+sum+' ₽</button>';
}
function renderRest(){
  document.getElementById('v-info').innerHTML = '<div class="hero glass-box"><div class="kicker">О СЕРВИСЕ</div><h1>'+esc(TITLE)+'</h1><p>'+esc(SUB)+'</p></div><div class="bento"><div class="btile glass-box"><div class="bval">24/7</div><div class="blbl">Авторабота</div></div><div class="btile glass-box"><div class="bval">SSL</div><div class="blbl">drendor.com</div></div></div>';
  document.getElementById('v-profile').innerHTML = '<div class="hero hero-pass glass-box"><div class="kicker">LOYALTY XP · УРОВЕНЬ 3</div><h1>Клиент Telegram</h1><p>История заказов, бонусы и статус синхронизированы с ботом.</p><div class="bar-track" style="background:rgba(255,255,255,0.16)"><div class="bar-fill" style="width:'+(promoClaimed?92:68)+'%"></div></div><div class="bar-meta" style="color:rgba(245,245,247,0.74)"><span>'+(promoClaimed?'920':'680')+' / 1 000 XP</span><span>Кэшбэк 10%</span></div></div><div class="bento"><div class="btile glass-box"><div class="bval">'+(MODE==='case'?inventory.length:cart.reduce((s,c)=>s+c.qty,0))+'</div><div class="blbl">'+(MODE==='case'?'В инвентаре':'В корзине')+'</div></div><div class="btile glass-box"><div class="bval">PRO</div><div class="blbl">Статус</div></div></div><div class="row-card glass-box" onclick="claimPromo(event)"><div><div style="font-size:13.5px;font-weight:700">Промокод DRENDOR20</div><div style="font-size:11.5px;color:var(--muted)">'+(promoClaimed?'Активирован · +240 XP':'Нажмите, чтобы активировать −20%')+'</div></div><span class="tag '+(promoClaimed?'tag-green':'')+'">'+(promoClaimed?'Активен':'Забрать')+'</span></div>';
}
function claimPromo(ev){
  if (promoClaimed) { showToast('Промокод DRENDOR20 уже активен'); return; }
  promoClaimed = true; haptic('success'); burstConfetti(ev.clientX, ev.clientY, 40); renderRest(); showToast('Промокод DRENDOR20 активирован!');
}
function doTap(ev){
  if (tapEnergy < 2) { showToast('Энергия восстанавливается...'); return; }
  tapCoins += 5; tapEnergy = Math.max(0, tapEnergy - 2); haptic('light');
  const bal = document.getElementById('tapBal'); if (bal) bal.textContent = tapCoins.toLocaleString('ru-RU');
  const pop = document.createElement('div'); pop.className = 'tap-pop'; pop.textContent = '+5';
  pop.style.left = (ev.clientX || window.innerWidth/2) + 'px'; pop.style.top = (ev.clientY || 240) + 'px';
  document.body.appendChild(pop); setTimeout(() => pop.remove(), 680);
  if (tapCoins % 50 === 0) burstConfetti(ev.clientX, ev.clientY, 24);
  renderSecond();
}
setInterval(() => { if (MODE === 'referral' && tapEnergy < 100) { tapEnergy = Math.min(100, tapEnergy + 1); } }, 1200);
function claimQuest(id, ev){
  if (tapQuestDone.has(id)) return;
  tapQuestDone.add(id); tapCoins += 500; haptic('success'); burstConfetti(ev.clientX, ev.clientY, 38);
  renderMain(); renderSecond(); showToast('Задание выполнено · +500 баллов');
}
function openCase(){
  if (caseSpinning || !ITEMS.length) return;
  caseSpinning = true; haptic('medium'); renderMain();
  const winIdx = 18 + Math.floor(Math.random() * Math.min(4, ITEMS.length));
  const target = ITEMS[winIdx % ITEMS.length];
  requestAnimationFrame(() => {
    const tr = document.getElementById('reelTrack');
    if (tr) {
      const shift = winIdx * 116 + 54;
      tr.style.transform = 'translateX(-' + shift + 'px)';
    }
  });
  setTimeout(() => {
    caseSpinning = false; caseWon = target; inventory.unshift(target);
    haptic('success'); burstConfetti(null, null, 58); renderMain(); renderSecond(); renderRest();
    showToast('Дроп: ' + target.name);
  }, 3200);
}
function openItemSheet(id){
  const it = ITEMS.find(x=>String(x.id)===String(id)); if(!it) return;
  haptic('light'); sheetQty = 1;
  const pt = Number(it.price||0)>0 ? (Number(it.price)+' ₽') : 'Бесплатно';
  let h = '<div class="handle"></div><div class="kicker">'+esc(it.tag||'Детали')+'</div><div style="font-size:20px;font-weight:750;letter-spacing:-0.025em;margin-bottom:8px;">'+esc(it.name)+'</div><div class="quote">'+esc(it.desc||'Мгновенное оформление через Telegram-бот.')+'</div>';
  if (MODE==='vpn') {
    const vless = 'vless://drendor-'+esc(it.id)+'@edge.drendor.com:443?security=reality';
    h += '<div style="font-family:ui-monospace,monospace;font-size:11.5px;padding:10px 12px;border-radius:12px;background:var(--raised);margin-bottom:12px;word-break:break-all;color:var(--muted);">'+vless+'</div><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;"><button class="cta" onclick="closeSheet();copyText(\\''+vless+'\\',\\'Ключ VLESS скопирован\\')">Копировать ключ</button><button class="cta cta-accent" onclick="commitItem(\\''+esc(it.id)+'\\')">Продлить · '+pt+'</button></div>';
  } else if (MODE==='food') {
    h += '<div class="slots">'+['Стандарт','Острый','Доп. соус'].map(m=>'<button class="slot '+(selectedMod===m?'active':'')+'" onclick="selectedMod=\\''+m+'\\';openItemSheet(\\''+esc(it.id)+'\\')">'+m+'</button>').join('')+'</div><div style="display:flex;gap:8px;align-items:center;"><div class="stepper"><button onclick="sheetQty=Math.max(1,sheetQty-1);document.getElementById(\\'sq\\').textContent=sheetQty">−</button><span id="sq" style="min-width:16px;text-align:center;font-weight:650;">1</span><button onclick="sheetQty++;document.getElementById(\\'sq\\').textContent=sheetQty">+</button></div><button class="cta cta-accent" onclick="commitItem(\\''+esc(it.id)+'\\')">В корзину · '+pt+'</button></div>';
  } else if (MODE==='course') {
    const done = doneLessons.has(it.id);
    h += Number(it.price||0)>0
      ? '<button class="cta cta-accent" onclick="commitItem(\\''+esc(it.id)+'\\')">Открыть PRO-модуль · '+pt+'</button>'
      : '<button class="cta cta-accent" onclick="doneLessons.add(\\''+esc(it.id)+'\\');closeSheet();haptic(\\'success\\');burstConfetti(null,null,36);renderMain();showToast(\\'Урок отмечен пройденным\\')">'+(done?'Урок пройден':'Отметить пройденным')+'</button>';
  } else if (MODE==='booking') {
    h += '<div class="slots">'+['11:00','13:00','15:30','18:00','19:30','21:00'].map(t=>'<button class="slot '+(selectedSlot===t?'active':'')+'" onclick="selectedSlot=\\''+t+'\\';openItemSheet(\\''+esc(it.id)+'\\')">'+t+'</button>').join('')+'</div><button class="cta cta-accent" onclick="commitItem(\\''+esc(it.id)+'\\')">Записаться '+esc(selectedDay)+' в '+selectedSlot+'</button>';
  } else if (MODE==='case') {
    h += '<button class="cta cta-accent" onclick="closeSheet();openCase()">Открыть кейс · 99 Stars</button>';
  } else if (MODE==='bio' && Number(it.price||0)===0) {
    h += '<button class="cta cta-accent" onclick="closeSheet();haptic(\\'success\\');showToast(\\'Открыто: '+esc(it.name)+'\\')">Перейти</button>';
  } else {
    h += '<div style="display:flex;gap:8px;align-items:center;"><div class="stepper"><button onclick="sheetQty=Math.max(1,sheetQty-1);document.getElementById(\\'sq\\').textContent=sheetQty">−</button><span id="sq" style="min-width:16px;text-align:center;font-weight:650;">1</span><button onclick="sheetQty++;document.getElementById(\\'sq\\').textContent=sheetQty">+</button></div><button class="cta cta-accent" onclick="commitItem(\\''+esc(it.id)+'\\')">Добавить · '+pt+'</button></div>';
  }
  document.getElementById('sheetBody').innerHTML = h;
  document.getElementById('sheetBg').classList.add('open');
}
function closeSheet(){ document.getElementById('sheetBg').classList.remove('open'); }
function commitItem(id){
  const it = ITEMS.find(x=>String(x.id)===String(id)); if(!it) return;
  cart.push({id:it.id,name:it.name,price:Number(it.price||0),qty:sheetQty,slot:MODE==='booking'?(selectedDay+' '+selectedSlot):(MODE==='food'?selectedMod:'')});
  closeSheet(); haptic('success'); burstConfetti(null, null, 28); renderSecond(); renderRest(); showToast('Добавлено: '+it.name);
}
function spinWheel(){
  if (!ITEMS.length) return;
  haptic('medium');
  const idx = Math.floor(Math.random()*ITEMS.length);
  wheelDeg += 1080 + idx*60 + 30;
  const r = document.getElementById('wheelRing'); if (r) r.style.transform = 'rotate('+wheelDeg+'deg)';
  setTimeout(()=>{ wonPrize = ITEMS[idx].name; haptic('success'); burstConfetti(null, null, 52); renderMain(); showToast('Выпало: '+wonPrize); }, 2650);
}
function setTab(id){
  activeTab = id; haptic('light');
  document.querySelectorAll('.view').forEach(v=>v.classList.remove('active'));
  const t = document.getElementById('v-'+id); if(t) t.classList.add('active');
  renderDock();
}
renderMain(); renderSecond(); renderRest(); renderDock();
</script>
</body>
</html>`;
}
