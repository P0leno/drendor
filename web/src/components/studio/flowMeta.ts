import { FlowEdge, FlowGraph, FlowNode, FlowNodeType, KeywordTrigger } from '../../api/types';

export const ARROW_COLOR_PRESETS: Array<{ hex: string; name: string }> = [
  { hex: '#E11D48', name: 'Рубин' },
  { hex: '#22C55E', name: 'Изумруд' },
  { hex: '#1D73F5', name: 'Кобальт' },
  { hex: '#F59E0B', name: 'Янтарь' },
  { hex: '#0EA5E9', name: 'Океан' },
  { hex: '#FB7185', name: 'Коралл' },
  { hex: '#F4F1EC', name: 'Бумага' },
  { hex: '#64748B', name: 'Графит' },
];

export type ModuleGroupId = 'logic' | 'dialog' | 'payments' | 'data' | 'integrations';

export interface NodeMetaInfo {
  type: FlowNodeType;
  badge: string;
  title: string;
  hint4: string; // 4-word beginner hint
  color: string;
  bgSoft: string;
  category: ModuleGroupId;
}

export const NODE_META: Record<FlowNodeType, NodeMetaInfo> = {
  start: {
    type: 'start',
    badge: 'Старт',
    title: 'Старт / Команда',
    hint4: 'Точка входа команды /start',
    color: '#E11D48',
    bgSoft: 'rgba(225, 29, 72, 0.14)',
    category: 'logic',
  },
  message: {
    type: 'message',
    badge: 'Сообщение',
    title: 'Сообщение + Медиа',
    hint4: 'Текст, медиа, эмодзи, кнопки',
    color: '#C026D3',
    bgSoft: 'rgba(192, 38, 211, 0.12)',
    category: 'dialog',
  },
  input: {
    type: 'input',
    badge: 'Вопрос',
    title: 'Вопрос / Анкета',
    hint4: 'Ждёт ответ в переменную',
    color: '#D97706',
    bgSoft: 'rgba(217, 119, 6, 0.12)',
    category: 'dialog',
  },
  condition: {
    type: 'condition',
    badge: 'Условие',
    title: 'Условие Да / Нет',
    hint4: 'Канал, тег, друзья, слово',
    color: '#0D9488',
    bgSoft: 'rgba(13, 148, 136, 0.12)',
    category: 'logic',
  },
  delay: {
    type: 'delay',
    badge: 'Таймер',
    title: 'Таймер / Пауза',
    hint4: 'Пауза воронки и «печатает...»',
    color: '#0EA5E9',
    bgSoft: 'rgba(14, 165, 233, 0.12)',
    category: 'logic',
  },
  random: {
    type: 'random',
    badge: 'Рулетка',
    title: 'Рулетка / Шанс',
    hint4: 'Розыгрыш призов по шансу',
    color: '#A855F7',
    bgSoft: 'rgba(168, 85, 247, 0.12)',
    category: 'logic',
  },
  payment: {
    type: 'payment',
    badge: 'Оплата',
    title: 'Оплата (Stars / CryptoBot / xRocket / СБП)',
    hint4: 'Приём Stars, крипты и СБП',
    color: '#10B981',
    bgSoft: 'rgba(16, 185, 129, 0.13)',
    category: 'payments',
  },
  delivery: {
    type: 'delivery',
    badge: 'Автовыдача',
    title: 'Автовыдача товаров',
    hint4: 'Выдаёт ключи и промокоды',
    color: '#059669',
    bgSoft: 'rgba(5, 150, 105, 0.13)',
    category: 'payments',
  },
  tag_crm: {
    type: 'tag_crm',
    badge: 'Тег / Реф',
    title: 'CRM-Тег и Рефералка',
    hint4: 'Метки, баллы, ссылка друга',
    color: '#2563EB',
    bgSoft: 'rgba(37, 99, 235, 0.12)',
    category: 'data',
  },
  ai: {
    type: 'ai',
    badge: 'ИИ-Агент',
    title: 'ИИ-Агент (API)',
    hint4: 'Умные ответы по базе',
    color: '#4F46E5',
    bgSoft: 'rgba(79, 70, 229, 0.12)',
    category: 'integrations',
  },
  anon_hub: {
    type: 'anon_hub',
    badge: 'Анонимки',
    title: 'Анонимные вопросы',
    hint4: 'Вопросы с раскрытием 49 Stars',
    color: '#BE123C',
    bgSoft: 'rgba(190, 18, 60, 0.12)',
    category: 'dialog',
  },
  webhook: {
    type: 'webhook',
    badge: 'Webhook',
    title: 'HTTP Webhook / Лид',
    hint4: 'Лид в ЛС и JSON',
    color: '#475569',
    bgSoft: 'rgba(71, 85, 105, 0.13)',
    category: 'integrations',
  },
  db_action: {
    type: 'db_action',
    badge: 'База данных',
    title: 'База данных бота',
    hint4: 'Запись и чтение таблиц',
    color: '#0891B2',
    bgSoft: 'rgba(8, 145, 178, 0.13)',
    category: 'data',
  },
  channel_post: {
    type: 'channel_post',
    badge: 'Пост в канал',
    title: 'Пост в канал / Предложка',
    hint4: 'Предложка или прямой пост',
    color: '#DC2626',
    bgSoft: 'rgba(220, 38, 38, 0.13)',
    category: 'integrations',
  },
};

export const BLOCK_CATEGORIES: Array<{
  id: ModuleGroupId;
  title: string;
  types: FlowNodeType[];
}> = [
  { id: 'logic', title: 'Команды и логика', types: ['start', 'condition', 'delay', 'random'] },
  { id: 'dialog', title: 'Сообщения и диалог', types: ['message', 'input', 'anon_hub'] },
  { id: 'payments', title: 'Оплата и автошоп', types: ['payment', 'delivery'] },
  { id: 'data', title: 'База данных и CRM', types: ['db_action', 'tag_crm'] },
  { id: 'integrations', title: 'Каналы, вебхуки и ИИ', types: ['channel_post', 'webhook', 'ai'] },
];

export const QUICK_ADD_TYPES: FlowNodeType[] = [
  'message',
  'input',
  'db_action',
  'channel_post',
  'delay',
  'payment',
  'delivery',
  'condition',
  'ai',
  'tag_crm',
  'random',
  'webhook',
];

export interface OutputPortDescriptor {
  handle: string;
  label: string;
  color: string;
  requiredBranch?: boolean;
}

export function getNodeOutputPorts(node: FlowNode): OutputPortDescriptor[] {
  switch (node.type) {
    case 'start':
      return [{ handle: 'out', label: `Старт ${node.data.trigger || '/start'}`, color: '#E11D48', requiredBranch: true }];

    case 'message': {
      const buttons = node.data.buttons || [];
      const ports: OutputPortDescriptor[] = [];
      for (const btn of buttons) {
        if (btn.kind === 'next') {
          const btnColor =
            btn.style === 'success'
              ? '#10B981'
              : btn.style === 'primary'
              ? '#008DF2'
              : btn.style === 'danger'
              ? '#EF4444'
              : '#E11D48';
          const prefix = btn.icon_emoji ? `${btn.icon_emoji} ` : '';
          ports.push({
            handle: `btn:${btn.id}`,
            label: `${prefix}${btn.text || 'Кнопка'}`,
            color: btnColor,
            requiredBranch: true,
          });
        }
      }
      ports.push({
        handle: 'out',
        label: 'Дальше (автопереход)',
        color: '#64748B',
        requiredBranch: false,
      });
      return ports;
    }

    case 'input':
      return [
        {
          handle: 'out',
          label: `Ответ получен → {${node.data.variable || 'answer'}}`,
          color: '#D97706',
          requiredBranch: false,
        },
      ];

    case 'condition':
      return [
        { handle: 'yes', label: 'Да (выполнено)', color: '#10B981', requiredBranch: true },
        { handle: 'no', label: 'Нет (не выполнено)', color: '#EF4444', requiredBranch: true },
      ];

    case 'delay':
      return [
        {
          handle: 'out',
          label: `Через ${node.data.delay_seconds ?? 5} сек →`,
          color: '#0EA5E9',
          requiredBranch: true,
        },
      ];

    case 'payment':
      return [
        { handle: 'paid', label: 'Оплачено', color: '#10B981', requiredBranch: true },
        { handle: 'cancel', label: 'Отмена оплаты', color: '#EF4444', requiredBranch: false },
      ];

    case 'delivery':
      return [
        { handle: 'out', label: 'Товар выдан', color: '#10B981', requiredBranch: false },
        { handle: 'empty', label: 'Товар закончился', color: '#F59E0B', requiredBranch: false },
      ];

    case 'tag_crm':
      return [
        { handle: 'out', label: 'Дальше после тега →', color: '#2563EB', requiredBranch: false },
      ];

    case 'random':
      return [
        {
          handle: 'win',
          label: `Выигрыш (${node.data.chance_percent ?? 25}%)`,
          color: '#10B981',
          requiredBranch: true,
        },
        {
          handle: 'lose',
          label: `Почти (${100 - (node.data.chance_percent ?? 25)}%)`,
          color: '#64748B',
          requiredBranch: true,
        },
      ];

    case 'webhook':
      return [
        { handle: 'out', label: 'Отправлено успешно', color: '#10B981', requiredBranch: false },
        { handle: 'err', label: 'Ошибка запроса', color: '#EF4444', requiredBranch: false },
      ];

    case 'ai':
      return [{ handle: 'out', label: 'После ответа ИИ →', color: '#4F46E5', requiredBranch: false }];

    case 'anon_hub':
      return [{ handle: 'out', label: 'После отправки →', color: '#BE123C', requiredBranch: false }];

    case 'db_action':
      return [
        { handle: 'out', label: `Готово → {${node.data.result_var || 'db_result'}}`, color: '#10B981', requiredBranch: false },
        { handle: 'empty', label: 'Пусто (нет записей)', color: '#64748B', requiredBranch: false },
      ];

    case 'channel_post':
      return [
        {
          handle: 'out',
          label:
            node.data.post_mode === 'direct'
              ? 'Опубликовано в канал'
              : 'Отправлено на модерацию',
          color: '#10B981',
          requiredBranch: false,
        },
        { handle: 'err', label: 'Ошибка отправки', color: '#EF4444', requiredBranch: false },
      ];

    default:
      return [{ handle: 'out', label: 'Дальше →', color: '#E11D48' }];
  }
}

export function getNodeSummarySnippet(node: FlowNode): string {
  switch (node.type) {
    case 'start':
      return `Команда запуска: ${node.data.trigger || '/start'}`;
    case 'message': {
      const clean = (node.data.text || '').replace(/<[^>]+>/g, '').trim();
      const flags = [
        node.data.media_url || node.data.photo_url ? 'Медиа' : '',
        node.data.protect_content ? 'Защита' : '',
        node.data.request_contact ? 'Контакт' : '',
      ]
        .filter(Boolean)
        .join(' · ');
      return [flags, clean || 'Сообщение с кнопками'].filter(Boolean).join(' — ');
    }
    case 'input':
      return `${node.data.prompt_text || 'Ждёт ответ'} (в {${node.data.variable || 'answer'}})`;
    case 'condition':
      if (node.data.check === 'has_tag') return `Есть CRM-тег «${node.data.tag_name || 'VIP'}»`;
      if (node.data.check === 'min_referrals')
        return `Пригласил ≥ ${node.data.min_referrals ?? 3} друзей`;
      if (node.data.check === 'text_contains')
        return `Текст содержит «${node.data.value || ''}»`;
      if (node.data.check === 'var_equals')
        return `{${node.data.variable || 'city'}} == «${node.data.value || ''}»`;
      if (node.data.check === 'is_pro') return 'Проверка платного статуса Pro';
      return `Подписка на ${node.data.channel_username || '@channel'}`;
    case 'delay':
      return `Пауза ${node.data.delay_seconds ?? 5} сек ${
        node.data.show_typing !== false ? '· «печатает...»' : ''
      }`;
    case 'payment': {
      const parts: string[] = [node.data.product_title || 'Товар'];
      if (node.data.stars_amount ?? 99) parts.push(`${node.data.stars_amount ?? 99} ⭐`);
      if (node.data.crypto_amount) {
        parts.push(`${node.data.crypto_amount} ${node.data.crypto_asset || 'USDT'}`);
      }
      if ((node.data.rub_amount ?? 199) > 0) parts.push(`${node.data.rub_amount ?? 199} ₽`);
      return parts.join(' · ');
    }
    case 'delivery': {
      const count = node.data.stock_items?.length ?? 0;
      return node.data.delivery_mode === 'reusable'
        ? 'Многоразовая ссылка / файл'
        : `Построчная выдача · Остаток: ${count} шт.`;
    }
    case 'tag_crm':
      return [
        node.data.add_tag ? `+Тег «${node.data.add_tag}»` : '',
        node.data.points_delta ? `+${node.data.points_delta} баллов` : '',
        node.data.send_referral_card ? 'Реф. ссылка' : '',
      ]
        .filter(Boolean)
        .join(' · ') || 'CRM-метка и баллы';
    case 'random':
      return `Шанс выигрыша: ${node.data.chance_percent ?? 25}%`;
    case 'webhook':
      return node.data.webhook_url
        ? `${node.data.webhook_method || 'POST'} ${node.data.webhook_url}`
        : 'Уведомление владельцу в ЛС о заявке';
    case 'ai': {
      const modelTag = node.data.ai_model || node.data.model_hint;
      const prefix =
        node.data.ai_provider && node.data.ai_provider !== 'platform'
          ? `[${node.data.ai_provider}${modelTag ? ` · ${modelTag}` : ''}] `
          : modelTag
          ? `[${modelTag}] `
          : '';
      return `${prefix}${node.data.system_prompt || 'ИИ-консультант 24/7 по базе знаний'}`;
    }
    case 'anon_hub':
      return `Деанон автора за ${node.data.reveal_price_stars ?? 49} ⭐`;
    case 'db_action': {
      const tbl = node.data.db_table || 'submissions';
      const op = node.data.db_op || 'insert';
      if (op === 'find_latest') return `Таблица «${tbl}»: чтение в {${node.data.result_var || 'db_result'}}`;
      if (op === 'count') return `Таблица «${tbl}»: подсчёт записей`;
      return `Таблица «${tbl}»: запись ${node.data.db_field_key || 'text'} = ${node.data.db_field_value || '{user_answer}'}`;
    }
    case 'channel_post':
      return `${node.data.post_mode === 'direct' ? 'Прямой пост' : 'Предложка (модерация)'} в ${
        node.data.channel_target || '@channel'
      }`;
  }
}

export function createDefaultFlowNode(
  type: FlowNodeType,
  position: { x: number; y: number }
): FlowNode {
  const id = `n_${type}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  const meta = NODE_META[type];

  switch (type) {
    case 'start':
      return { id, type, position, data: { label: meta.title, trigger: '/start' } };
    case 'message':
      return {
        id,
        type,
        position,
        data: {
          label: 'Новое сообщение',
          text: '<b>Заголовок сообщения</b>\nВыберите действие ниже:',
          media_kind: 'photo',
          buttons: [{ id: `b_${Date.now().toString(36)}`, text: 'Продолжить →', kind: 'next' }],
        },
      };
    case 'input':
      return {
        id,
        type,
        position,
        data: {
          label: 'Сбор ответа / Анкета',
          prompt_text: '✍️ Напишите ваш телефон или никнейм для связи:',
          variable: 'client_contact',
          input_kind: 'text',
          forward_to_owner: true,
          as_ticket: true,
        },
      };
    case 'condition':
      return {
        id,
        type,
        position,
        data: {
          label: 'Проверка условия',
          check: 'sub_channel',
          channel_username: '@mychannel',
          min_referrals: 3,
          tag_name: 'VIP',
        },
      };
    case 'delay':
      return {
        id,
        type,
        position,
        data: {
          label: 'Пауза воронки',
          delay_seconds: 5,
          show_typing: true,
        },
      };
    case 'payment':
      return {
        id,
        type,
        position,
        data: {
          label: 'Касса Stars / Крипто / СБП',
          product_title: 'Премиум доступ на 30 дней',
          product_desc: 'Мгновенная выдача сразу после подтверждения оплаты',
          pay_providers: ['stars', 'cryptobot', 'xrocket'],
          stars_amount: 99,
          crypto_asset: 'USDT',
          crypto_amount: '2.5',
          rub_amount: 199,
        },
      };
    case 'delivery':
      return {
        id,
        type,
        position,
        data: {
          label: 'Автовыдача ключей',
          delivery_mode: 'stock_list',
          stock_items: ['PROMO-2026-A1', 'PROMO-2026-B2', 'PROMO-2026-C3'],
          delivery_text: '🎁 <b>Ваш заказ готов!</b>\nУникальный код активации: <code>{item}</code>',
        },
      };
    case 'tag_crm':
      return {
        id,
        type,
        position,
        data: {
          label: 'Тег CRM + Рефералка',
          add_tag: 'VIP',
          points_delta: 20,
          send_referral_card: true,
        },
      };
    case 'random':
      return {
        id,
        type,
        position,
        data: {
          label: 'Рулетка удачи',
          chance_percent: 30,
        },
      };
    case 'webhook':
      return {
        id,
        type,
        position,
        data: {
          label: 'Заявка админу / Webhook',
          notify_owner: true,
          note_template: '🔥 Новая заявка от {first_name}: {client_contact}',
          webhook_method: 'POST',
          webhook_url: '',
        },
      };
    case 'ai':
      return {
        id,
        type,
        position,
        data: {
          label: 'ИИ-Консультант 24/7',
          system_prompt: 'Ты вежливый эксперт поддержки. Отвечай чётко и помогай оформить заказ.',
          knowledge_base: 'Оплата через Telegram Stars и СБП, автовыдача мгновенная.',
          model_hint: 'gpt-4o-mini',
          ai_provider: 'platform',
          ai_model: 'gpt-4o-mini',
          ai_temperature: 0.7,
          ai_max_history: 8,
        },
      };
    case 'anon_hub':
      return {
        id,
        type,
        position,
        data: {
          label: 'Анонимки + Деанон',
          intro_text: '🕵️ Напиши анонимный вопрос — автор скрыт (раскрытие за 49 ⭐):',
          reveal_price_stars: 49,
        },
      };
    case 'db_action':
      return {
        id,
        type,
        position,
        data: {
          label: 'Запись в БД бота',
          db_table: 'submissions',
          db_op: 'insert',
          db_field_key: 'text',
          db_field_value: '{user_answer}',
          only_my_rows: false,
          result_var: 'db_result',
        },
      };
    case 'channel_post':
      return {
        id,
        type,
        position,
        data: {
          label: 'Предложка в @канал',
          channel_target: '@drendor_news',
          post_mode: 'moderation',
          post_template:
            '📢 <b>Новое сообщение от подписчика:</b>\n\n{user_answer}\n\n👤 Автор: {first_name} (@{username})',
          anon_template: '📢 <b>Анонимный пост от подписчика:</b>\n\n{user_answer}',
          channel_button_text: '✍️ Предложить новость',
        },
      };
  }
}

export const VIBRANT_EDGE_PALETTE = [
  '#E11D48', // Signal Crimson
  '#0EA5E9', // Vivid Sky
  '#10B981', // Emerald
  '#8B5CF6', // Violet
  '#F59E0B', // Amber
  '#EC4899', // Rose Pink
  '#14B8A6', // Teal
  '#3B82F6', // Sapphire
];

/**
 * Smart Edge Colorizer & Beautifier:
 * Assigns distinct vibrant colors per branch & semantic handle (paid/yes/no/buttons)
 * and sets smooth bezier curves with crisp width.
 */
export function beautifyAndColorEdges(flow: FlowGraph): FlowGraph {
  const sourceCounters: Record<string, number> = {};
  const coloredEdges: FlowEdge[] = flow.edges.map((edge, idx) => {
    const h = (edge.sourceHandle || 'out').toLowerCase();
    let color: string;
    let animated = Boolean(edge.animated);

    if (h === 'yes' || h === 'paid' || h === 'win') {
      color = '#10B981';
      animated = true;
    } else if (h === 'no' || h === 'cancel' || h === 'err') {
      color = '#F43F5E';
    } else if (h === 'empty' || h === 'lose') {
      color = '#F59E0B';
    } else if (h.startsWith('btn:')) {
      const k = sourceCounters[edge.source] ?? 0;
      sourceCounters[edge.source] = k + 1;
      color = VIBRANT_EDGE_PALETTE[k % VIBRANT_EDGE_PALETTE.length];
    } else {
      color = VIBRANT_EDGE_PALETTE[idx % VIBRANT_EDGE_PALETTE.length];
      if (idx === 0) animated = true;
    }

    return {
      ...edge,
      color,
      pathStyle: 'smoothstep',
      strokeWidth: 2.5,
      animated,
    };
  });

  return { ...flow, edges: coloredEdges };
}

/**
 * Clean BFS Layered Auto-Layout with barycenter arrow-crossing minimization
 * Supports both Desktop Horizontal DAG and Mobile Vertical Portrait stacking.
 */
export function computeBfsAutoLayout(
  flow: FlowGraph,
  orientation: 'horizontal' | 'vertical' = 'horizontal'
): FlowGraph {
  if (flow.nodes.length === 0) return flow;

  const startNode = flow.nodes.find((n) => n.type === 'start') || flow.nodes[0];
  const depthMap: Record<string, number> = { [startNode.id]: 0 };
  const queue: string[] = [startNode.id];

  while (queue.length > 0) {
    const curr = queue.shift()!;
    const d = depthMap[curr];
    for (const edge of flow.edges) {
      if (edge.source === curr && depthMap[edge.target] === undefined) {
        depthMap[edge.target] = d + 1;
        queue.push(edge.target);
      }
    }
  }

  let maxDepth = 0;
  for (const d of Object.values(depthMap)) {
    if (d > maxDepth) maxDepth = d;
  }

  const columns: Record<number, FlowNode[]> = {};
  for (const node of flow.nodes) {
    const col = depthMap[node.id] !== undefined ? depthMap[node.id] : maxDepth + 1;
    if (!columns[col]) columns[col] = [];
    columns[col].push(node);
  }

  // Barycenter sort: order nodes in each layer by their incoming parent's order + port index to untangle arrows
  const nodeOrder: Record<string, number> = { [startNode.id]: 0 };
  const sortedCols = Object.keys(columns)
    .map(Number)
    .sort((a, b) => a - b);

  const nodeMap = new Map(flow.nodes.map((n) => [n.id, n]));

  for (const col of sortedCols) {
    if (col > 0) {
      columns[col].sort((a, b) => {
        const score = (node: FlowNode) => {
          const incoming = flow.edges.filter((e) => e.target === node.id);
          if (incoming.length === 0) return 9999;
          let total = 0;
          for (const e of incoming) {
            const pOrder = nodeOrder[e.source] ?? 0;
            const pNode = nodeMap.get(e.source);
            const ports = pNode ? getNodeOutputPorts(pNode) : [];
            const portIdx = Math.max(
              0,
              ports.findIndex((p) => p.handle === (e.sourceHandle || 'out'))
            );
            total += pOrder * 10 + portIdx;
          }
          return total / incoming.length;
        };
        return score(a) - score(b);
      });
    }
    columns[col].forEach((n, i) => {
      nodeOrder[n.id] = i;
    });
  }

  const nextPositions: Record<string, { x: number; y: number }> = {};

  if (orientation === 'vertical') {
    // Mobile-friendly vertical cascade with clean left/right corridors for obstacle-free arrows
    let cursorY = 48;
    for (const col of sortedCols) {
      const colNodes = columns[col];
      for (const n of colNodes) {
        const portCount = getNodeOutputPorts(n).length;
        const estimatedHeight = 160 + portCount * 42 + 64;
        nextPositions[n.id] = { x: 64, y: cursorY };
        cursorY += estimatedHeight;
      }
    }
  } else {
    for (const col of sortedCols) {
      const colNodes = columns[col];
      let cursorY = 56;
      for (const n of colNodes) {
        const portCount = getNodeOutputPorts(n).length;
        const estimatedHeight = 160 + portCount * 42 + 68;
        nextPositions[n.id] = {
          x: 56 + col * 468,
          y: cursorY,
        };
        cursorY += estimatedHeight;
      }
    }
  }

  return {
    ...flow,
    nodes: flow.nodes.map((n) => ({
      ...n,
      position: nextPositions[n.id] || n.position,
    })),
  };
}

/**
 * Flow Health Checker — detects buttons / required branches without outgoing arrows
 */
export function computeFlowHealth(flow: FlowGraph): {
  ok: boolean;
  unconnectedCount: number;
  unconnectedKeys: Set<string>;
} {
  const connected = new Set<string>();
  for (const e of flow.edges) {
    connected.add(`${e.source}::${e.sourceHandle || 'out'}`);
  }

  const unconnectedKeys = new Set<string>();
  for (const node of flow.nodes) {
    const ports = getNodeOutputPorts(node);
    for (const p of ports) {
      if (p.requiredBranch && !connected.has(`${node.id}::${p.handle}`)) {
        unconnectedKeys.add(`${node.id}::${p.handle}`);
      }
    }
  }

  return {
    ok: unconnectedKeys.size === 0,
    unconnectedCount: unconnectedKeys.size,
    unconnectedKeys,
  };
}

/**
 * Smart Local Fallback AI Architect (used only if backend offline in static demo)
 */
export function buildLocalAiFallbackFlow(prompt: string): {
  summary: string;
  suggestedName: string;
  flow: FlowGraph;
  triggers: KeywordTrigger[];
} {
  const nodes: FlowNode[] = [
    {
      id: 'ai_start',
      type: 'start',
      position: { x: 48, y: 220 },
      data: { label: 'Старт /start', trigger: '/start' },
    },
    {
      id: 'ai_sub_check',
      type: 'condition',
      position: { x: 420, y: 200 },
      data: { label: 'Проверка подписки', check: 'sub_channel', channel_username: '@drendor_news' },
    },
    {
      id: 'ai_sub_gate',
      type: 'message',
      position: { x: 800, y: 40 },
      data: {
        label: 'Просьба подписаться',
        text: '🔒 <b>Подпишись на наш канал</b>, чтобы открыть каталог, бонусы и автовыдачу:',
        buttons: [{ id: 'b_recheck', text: '✅ Я подписался', kind: 'next' }],
      },
    },
    {
      id: 'ai_menu',
      type: 'message',
      position: { x: 800, y: 260 },
      data: {
        label: 'Главное меню бота',
        text: `✨ <b>Добро пожаловать, {first_name}!</b>\nСценарий по запросу: <i>«${prompt.slice(0, 70)}»</i>.\nВыберите раздел:`,
        effect_id: '5104841245755180586',
        buttons: [
          { id: 'b_buy', text: '💳 Купить товар (99 ⭐)', kind: 'next' },
          { id: 'b_spin', text: '🎲 Испытать удачу', kind: 'next' },
          { id: 'b_ref', text: '🎁 Рефералка + Баллы', kind: 'next' },
          { id: 'b_ask', text: '🤖 Спросить ИИ-эксперта', kind: 'next' },
        ],
      },
    },
    {
      id: 'ai_pay',
      type: 'payment',
      position: { x: 1190, y: 60 },
      data: {
        label: 'Оплата заказа',
        product_title: 'Цифровой пакет Pro',
        product_desc: 'Автоматическая выдача сразу после оплаты',
        stars_amount: 99,
        rub_amount: 199,
      },
    },
    {
      id: 'ai_deliv',
      type: 'delivery',
      position: { x: 1570, y: 60 },
      data: {
        label: 'Автовыдача ключа',
        delivery_mode: 'stock_list',
        stock_items: ['DRENDOR-KEY-001', 'DRENDOR-KEY-002', 'DRENDOR-KEY-003'],
        delivery_text: '🎉 <b>Спасибо за покупку!</b>\nВаш ключ доступа: <code>{item}</code>',
      },
    },
    {
      id: 'ai_roulette',
      type: 'random',
      position: { x: 1190, y: 260 },
      data: { label: 'Рулетка скидок', chance_percent: 35 },
    },
    {
      id: 'ai_crm',
      type: 'tag_crm',
      position: { x: 1190, y: 430 },
      data: { label: 'Выдача реф-ссылки', add_tag: 'Партнёр', points_delta: 25, send_referral_card: true },
    },
    {
      id: 'ai_consultant',
      type: 'ai',
      position: { x: 1190, y: 600 },
      data: {
        label: 'ИИ-Консультант 24/7',
        system_prompt: `Ты эксперт бота (${prompt}). Помогай клиентам с выбором и оплатой.`,
        knowledge_base: 'Автовыдача работает 24/7, оплата в Stars и СБП, за друга +25 баллов.',
      },
    },
  ];

  const edges: FlowEdge[] = [
    { id: 'ae_1', source: 'ai_start', sourceHandle: 'out', target: 'ai_sub_check', color: '#E11D48', pathStyle: 'smoothstep', strokeWidth: 2 },
    { id: 'ae_2', source: 'ai_sub_check', sourceHandle: 'no', target: 'ai_sub_gate', color: '#EF4444', pathStyle: 'smoothstep', label: 'Нет подписки', strokeWidth: 2 },
    { id: 'ae_3', source: 'ai_sub_gate', sourceHandle: 'btn:b_recheck', target: 'ai_sub_check', color: '#0EA5E9', pathStyle: 'smoothstep', strokeWidth: 2 },
    { id: 'ae_4', source: 'ai_sub_check', sourceHandle: 'yes', target: 'ai_menu', color: '#10B981', pathStyle: 'smoothstep', label: 'Подписан', strokeWidth: 3 },
    { id: 'ae_5', source: 'ai_menu', sourceHandle: 'btn:b_buy', target: 'ai_pay', color: '#F59E0B', pathStyle: 'smoothstep', strokeWidth: 2 },
    { id: 'ae_6', source: 'ai_pay', sourceHandle: 'paid', target: 'ai_deliv', color: '#10B981', pathStyle: 'smoothstep', animated: true, label: 'Оплачено', strokeWidth: 3 },
    { id: 'ae_7', source: 'ai_menu', sourceHandle: 'btn:b_spin', target: 'ai_roulette', color: '#A855F7', pathStyle: 'smoothstep', strokeWidth: 2 },
    { id: 'ae_8', source: 'ai_roulette', sourceHandle: 'win', target: 'ai_deliv', color: '#10B981', pathStyle: 'smoothstep', label: 'Выигрыш!', strokeWidth: 2 },
    { id: 'ae_9', source: 'ai_menu', sourceHandle: 'btn:b_ref', target: 'ai_crm', color: '#0EA5E9', pathStyle: 'smoothstep', strokeWidth: 2 },
    { id: 'ae_10', source: 'ai_menu', sourceHandle: 'btn:b_ask', target: 'ai_consultant', color: '#6366F1', pathStyle: 'smoothstep', strokeWidth: 2 },
  ];

  return {
    summary:
      'Собран сценарий из 9 блоков: Старт → Проверка подписки → Главное меню → Оплата Stars → Автовыдача ключей + Рулетка + Рефералка + ИИ-поддержка',
    suggestedName: 'AI Smart Bot',
    flow: computeBfsAutoLayout({ nodes, edges }),
    triggers: [
      { id: 'tr_price', keyword: 'прайс', match_mode: 'contains', target_node_id: 'ai_pay' },
      { id: 'tr_help', keyword: 'помощь', match_mode: 'contains', target_node_id: 'ai_consultant' },
    ],
  };
}
