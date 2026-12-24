import { FALLBACK_PRESETS, SAMPLE_ALL_IN_ONE_FLOW } from './presetsData';
import {
  AdCampaign,
  AdminOverviewResponse,
  AdminPaymentGatewaysResponse,
  AdminPaymentGatewaysSaveRequest,
  AIChatRequest,
  AIChatResponse,
  AIConfigResponse,
  AICopywriteRequest,
  AICopywriteResponse,
  AIGenerateFlowResponse,
  AIPaymentMethod,
  AIProviderId,
  AITestConnectionRequest,
  AITestConnectionResponse,
  AnonMessage,
  BillingOrderCheckResponse,
  BillingPaymentMethod,
  BillingUpgradeResponse,
  BotChannelPost,
  BotDbRow,
  BotDbTable,
  BotDetailResponse,
  BotEndUser,
  BotSettings,
  BotSummary,
  ChannelPostActionResult,
  EmojiPack,
  FlowGraph,
  HealthResponse,
  KeywordTrigger,
  MiniAppAIChatRequest,
  MiniAppAIChatResponse,
  MiniAppItem,
  MiniAppTemplateId,
  PaymentTestProviderRequest,
  PaymentTestProviderResponse,
  Preset,
  SimulatedBotMessage,
  SubdomainCheckResponse,
  UserProfile,
  WebChallenge,
  WebChallengeStatus,
} from './types';

const TOKEN_KEY = 'drendor_token';

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setStoredToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore storage errors
  }
}

export class ApiHttpError extends Error {
  status: number;
  payload: any;
  constructor(message: string, status: number, payload: any) {
    super(message);
    this.status = status;
    this.payload = payload;
  }
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { ...init, headers });
  const text = await res.text();
  let parsed: any = {};
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = { raw: text };
    }
  }

  if (!res.ok) {
    const errMessage =
      parsed?.error ||
      parsed?.message ||
      parsed?.detail ||
      `Ошибка запроса (${res.status})`;
    throw new ApiHttpError(errMessage, res.status, parsed);
  }
  return parsed as T;
}

function normalizeBot(raw: any): BotSummary {
  const nowPlus7d = new Date(Date.now() + 7 * 86400 * 1000).toISOString();
  const planMode =
    raw?.plan_mode ||
    raw?.ad_mode ||
    raw?.plan ||
    (raw?.ads_enabled || raw?.is_trial_expired ? 'free_ads' : 'trial');

  return {
    id: String(raw?.id ?? raw?.bot_id ?? ''),
    username: String(raw?.username ?? raw?.bot_username ?? 'bot').replace(/^@/, ''),
    name: String(raw?.name ?? raw?.first_name ?? raw?.title ?? raw?.username ?? 'Telegram Bot'),
    preset_id: String(raw?.preset_id ?? 'all_in_one'),
    is_running:
      raw?.is_running ??
      raw?.running ??
      (typeof raw?.status === 'string' ? raw.status === 'running' : true),
    mode: raw?.mode === 'webhook' ? 'webhook' : 'polling',
    plan_mode: planMode,
    trial_ends_at: String(raw?.trial_ends_at ?? nowPlus7d),
    created_at: String(raw?.created_at ?? new Date().toISOString()),
    end_users_count: Number(raw?.end_users_count ?? raw?.users_count ?? 0),
    anon_messages_count: Number(raw?.anon_messages_count ?? raw?.anon_count ?? 0),
    revenue_stars: Number(raw?.revenue_stars ?? raw?.stars_earned ?? 0),
    triggers: Array.isArray(raw?.triggers) ? raw.triggers : [],
    settings: raw?.settings
      ? {
          ...raw.settings,
          payments: raw.settings?.payments ?? raw?.payments,
        }
      : {
          ai_system_prompt: raw?.ai_system_prompt,
          support_chat_id: raw?.support_chat_id,
          mandatory_channel: raw?.mandatory_channel,
          ads_enabled: raw?.ads_enabled,
          anon_reveal_price_stars: raw?.anon_reveal_price_stars ?? 49,
          payments: raw?.payments,
        },
  };
}

export function normalizeUser(raw: any): UserProfile {
  return {
    id: String(raw?.id ?? raw?.tg_id ?? '1'),
    tg_id: Number(raw?.tg_id ?? 0),
    username: String(raw?.username ?? ''),
    first_name: String(raw?.first_name ?? 'Пользователь'),
    is_admin: Boolean(raw?.is_admin || Number(raw?.tg_id) === 6252527489),
    plan: (raw?.plan as UserProfile['plan']) || 'free',
    balance_rub: Number(raw?.balance_rub ?? 0),
    balance_stars: Number(raw?.balance_stars ?? 0),
    ai_credits: Number(raw?.ai_credits ?? 100),
  };
}

function normalizeEndUser(raw: any): BotEndUser {
  return {
    tg_id: Number(raw?.tg_id ?? raw?.id ?? 0),
    username: String(raw?.username ?? '').replace(/^@/, ''),
    first_name: String(raw?.first_name ?? raw?.name ?? 'Пользователь'),
    tags: Array.isArray(raw?.tags) ? raw.tags.map(String) : [],
    points: Number(raw?.points ?? 0),
    referrals_count: Number(raw?.referrals_count ?? 0),
    variables:
      raw?.variables && typeof raw.variables === 'object' ? raw.variables : {},
    is_banned: Boolean(raw?.is_banned),
    messages_count: Number(raw?.messages_count ?? 1),
    last_seen_at: String(raw?.last_seen_at ?? raw?.updated_at ?? new Date().toISOString()),
  };
}

export const api = {
  async health(): Promise<HealthResponse> {
    return request<HealthResponse>('/api/v1/health');
  },

  async getPresets(): Promise<Preset[]> {
    try {
      const data = await request<any>('/api/v1/presets');
      const list = Array.isArray(data) ? data : data?.presets;
      if (Array.isArray(list) && list.length > 0) {
        return list;
      }
      return FALLBACK_PRESETS;
    } catch {
      return FALLBACK_PRESETS;
    }
  },

  async createWebChallenge(): Promise<WebChallenge> {
    const data = await request<any>('/api/v1/auth/web-challenge', { method: 'POST', body: '{}' });
    const botUsername = String(data?.bot_username || 'maintestksdcjsdbjbot').replace(/^@/, '');
    const challengeId = String(data?.challenge_id ?? data?.id ?? '');
    return {
      challenge_id: challengeId,
      code: String(data?.code ?? '51'),
      bot_username: botUsername,
      deep_link:
        data?.deep_link || `https://t.me/${botUsername}?start=login_${challengeId}`,
    };
  },

  async pollWebChallenge(challengeId: string): Promise<WebChallengeStatus> {
    const data = await request<any>(`/api/v1/auth/web-challenge/${encodeURIComponent(challengeId)}`);
    const token = data?.access_token ?? data?.token;
    return {
      status: data?.status || (token ? 'confirmed' : 'pending'),
      access_token: token,
      user: data?.user ? normalizeUser(data.user) : undefined,
    };
  },

  async quickAdminConfirm(challengeId: string): Promise<WebChallengeStatus> {
    const data = await request<any>(
      `/api/v1/auth/web-challenge/${encodeURIComponent(challengeId)}/quick-admin`,
      { method: 'POST', body: '{}' }
    );
    const token = data?.access_token ?? data?.token;
    return {
      status: data?.status || 'confirmed',
      access_token: token,
      user: data?.user ? normalizeUser(data.user) : undefined,
    };
  },

  async getMe(): Promise<UserProfile> {
    const data = await request<any>('/api/v1/auth/me');
    return normalizeUser(data?.user ?? data);
  },

  async getBots(): Promise<BotSummary[]> {
    const data = await request<any>('/api/v1/bots');
    const rawList = Array.isArray(data) ? data : data?.bots ?? [];
    return rawList.map(normalizeBot);
  },

  async createBot(payload: {
    token: string;
    preset_id: string;
    name?: string;
    settings?: BotSettings;
  }): Promise<BotSummary> {
    const data = await request<any>('/api/v1/bots', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return normalizeBot(data?.bot ?? data);
  },

  async getBotDetail(botId: string): Promise<BotDetailResponse> {
    const data = await request<any>(`/api/v1/bots/${encodeURIComponent(botId)}`);
    const bot = normalizeBot(data?.bot ?? data);
    const rawFlow = data?.flow ?? data?.bot?.flow;
    const flow: FlowGraph =
      rawFlow && Array.isArray(rawFlow.nodes)
        ? { nodes: rawFlow.nodes, edges: Array.isArray(rawFlow.edges) ? rawFlow.edges : [] }
        : SAMPLE_ALL_IN_ONE_FLOW;
    const triggers: KeywordTrigger[] = Array.isArray(data?.triggers)
      ? data.triggers
      : Array.isArray(bot.triggers)
      ? bot.triggers
      : [];
    return {
      bot,
      flow,
      triggers,
      anon_messages_count: Number(data?.anon_messages_count ?? bot.anon_messages_count ?? 0),
      end_users_count: Number(data?.end_users_count ?? bot.end_users_count ?? 0),
    };
  },

  async saveBotFlow(botId: string, flow: FlowGraph): Promise<{ ok: boolean }> {
    await request<any>(`/api/v1/bots/${encodeURIComponent(botId)}/flow`, {
      method: 'PUT',
      body: JSON.stringify({ flow }),
    });
    return { ok: true };
  },

  async updateBotSettings(botId: string, settings: BotSettings): Promise<BotSummary> {
    const data = await request<any>(`/api/v1/bots/${encodeURIComponent(botId)}/settings`, {
      method: 'POST',
      body: JSON.stringify(settings),
    });
    return normalizeBot(data?.bot ?? data);
  },

  async toggleBot(botId: string): Promise<BotSummary> {
    const data = await request<any>(`/api/v1/bots/${encodeURIComponent(botId)}/toggle`, {
      method: 'POST',
      body: '{}',
    });
    return normalizeBot(data?.bot ?? data);
  },

  async deleteBot(botId: string): Promise<void> {
    await request<any>(`/api/v1/bots/${encodeURIComponent(botId)}`, {
      method: 'DELETE',
    });
  },

  async syncBotCommands(
    botId: string,
    commands?: Array<{ command: string; description: string }>
  ): Promise<{ ok: boolean; commands: Array<{ command: string; description: string }>; synced_live: boolean; note?: string }> {
    return request<any>(`/api/v1/bots/${encodeURIComponent(botId)}/commands/sync`, {
      method: 'POST',
      body: JSON.stringify({ commands: commands || [] }),
    });
  },

  async simulateBot(
    botId: string,
    payload: { text?: string; callback_data?: string; from_name?: string }
  ): Promise<SimulatedBotMessage[]> {
    const data = await request<any>(`/api/v1/bots/${encodeURIComponent(botId)}/simulate`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const list = data?.messages ?? data?.replies ?? data?.outputs;
    if (Array.isArray(list)) {
      return list.map((m: any) => ({
        text: String(m?.text ?? m?.html ?? ''),
        photo_url: m?.photo_url ?? m?.media_url,
        effect_id: m?.effect_id,
        buttons: Array.isArray(m?.buttons) ? m.buttons : [],
        ad_footer: m?.ad_footer,
        mandatory_channel: m?.mandatory_channel,
        node_id: m?.node_id,
      }));
    }
    if (data?.reply || data?.text) {
      const single = data?.reply ?? data;
      return [
        {
          text: String(single?.text ?? ''),
          photo_url: single?.photo_url ?? single?.media_url,
          effect_id: single?.effect_id,
          buttons: Array.isArray(single?.buttons) ? single.buttons : [],
          ad_footer: single?.ad_footer ?? data?.ad_footer,
          mandatory_channel: single?.mandatory_channel ?? data?.mandatory_channel,
        },
      ];
    }
    return [];
  },

  // --- V2: Paid AI Bot Architect ---
  async generateBotFlowWithAI(payload: {
    prompt: string;
    bot_id?: string;
    apply_to_bot?: boolean;
    payment_method: AIPaymentMethod;
    premium_emojis?: boolean;
  }): Promise<AIGenerateFlowResponse> {
    const data = await request<any>('/api/v1/ai/generate-flow', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return {
      ok: Boolean(data?.ok ?? true),
      admin_free: data?.admin_free !== undefined ? Boolean(data.admin_free) : undefined,
      model_used: data?.model_used ? String(data.model_used) : undefined,
      is_real_llm: Boolean(data?.is_real_llm),
      requires_payment: Boolean(data?.requires_payment),
      invoice_url: data?.invoice_url ?? data?.invoice_link,
      price_stars: Number(data?.price_stars ?? 99),
      price_rub: Number(data?.price_rub ?? 199),
      user_balance_stars:
        data?.user_balance_stars !== undefined ? Number(data.user_balance_stars) : undefined,
      user_balance_rub:
        data?.user_balance_rub !== undefined ? Number(data.user_balance_rub) : undefined,
      charged_stars: Number(data?.charged_stars ?? 0),
      charged_rub: Number(data?.charged_rub ?? 0),
      user: data?.user ? normalizeUser(data.user) : undefined,
      summary: data?.summary,
      reply: data?.reply,
      build_log: Array.isArray(data?.build_log) ? data.build_log.map(String) : undefined,
      suggested_name: data?.suggested_name,
      flow: data?.flow,
      triggers: Array.isArray(data?.triggers) ? data.triggers : undefined,
    };
  },

  // --- V3: BYOK AI Config, Test Connection, IDE Copilot Chat & Copywriter ---
  async getAIConfig(): Promise<AIConfigResponse> {
    const data = await request<any>('/api/v1/ai/config');
    return {
      provider: (data?.provider as AIProviderId) || 'platform',
      api_url: String(data?.api_url ?? ''),
      api_key_masked: data?.api_key_masked ? String(data.api_key_masked) : '',
      has_api_key: Boolean(data?.has_api_key),
      model: String(data?.model ?? ''),
      active_engine_label: String(
        data?.active_engine_label ||
          (data?.is_real_llm && data?.model
            ? `${data.model} · Live API`
            : 'Drendor Architect v3')
      ),
      is_real_llm: Boolean(data?.is_real_llm),
      admin_free: data?.admin_free !== undefined ? Boolean(data.admin_free) : undefined,
    };
  },

  async saveAIConfig(payload: {
    provider: AIProviderId;
    api_url?: string;
    api_key?: string;
    model?: string;
    clear_key?: boolean;
  }): Promise<AIConfigResponse> {
    const data = await request<any>('/api/v1/ai/config', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    return {
      provider: (data?.provider as AIProviderId) || payload.provider || 'platform',
      api_url: String(data?.api_url ?? payload.api_url ?? ''),
      api_key_masked: data?.api_key_masked ? String(data.api_key_masked) : '',
      has_api_key: Boolean(data?.has_api_key),
      model: String(data?.model ?? payload.model ?? ''),
      active_engine_label: String(
        data?.active_engine_label ||
          (data?.is_real_llm && data?.model
            ? `${data.model} · Live API`
            : 'Drendor Architect v3')
      ),
      is_real_llm: Boolean(data?.is_real_llm),
      admin_free: data?.admin_free !== undefined ? Boolean(data.admin_free) : undefined,
    };
  },

  async testAIConnection(
    payload: AITestConnectionRequest
  ): Promise<AITestConnectionResponse> {
    const data = await request<any>('/api/v1/ai/test-connection', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return {
      ok: Boolean(data?.ok),
      latency_ms: data?.latency_ms !== undefined ? Number(data.latency_ms) : undefined,
      model: data?.model ? String(data.model) : payload.model,
      reply: data?.reply ? String(data.reply) : undefined,
      error: data?.error ? String(data.error) : undefined,
    };
  },

  async copilotChat(payload: AIChatRequest): Promise<AIChatResponse> {
    const data = await request<any>('/api/v1/ai/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return {
      ok: Boolean(data?.ok ?? true),
      model_used: data?.model_used ? String(data.model_used) : undefined,
      is_real_llm: Boolean(data?.is_real_llm),
      reply: String(data?.reply ?? data?.summary ?? ''),
      plan_steps: Array.isArray(data?.plan_steps) ? data.plan_steps.map(String) : undefined,
      quick_replies: Array.isArray(data?.quick_replies)
        ? data.quick_replies.map(String)
        : undefined,
      ready_to_build: Boolean(data?.ready_to_build),
      admin_free: data?.admin_free !== undefined ? Boolean(data.admin_free) : undefined,
      price_stars: data?.price_stars !== undefined ? Number(data.price_stars) : 99,
      price_rub: data?.price_rub !== undefined ? Number(data.price_rub) : 199,
      charged_stars: Number(data?.charged_stars ?? 0),
      charged_rub: Number(data?.charged_rub ?? 0),
      requires_payment: Boolean(data?.requires_payment),
      invoice_url: data?.invoice_url ?? data?.invoice_link,
      user: data?.user ? normalizeUser(data.user) : undefined,
      build_log: Array.isArray(data?.build_log) ? data.build_log.map(String) : undefined,
      flow: data?.flow,
      triggers: Array.isArray(data?.triggers) ? data.triggers : undefined,
    };
  },

  async copywriteText(payload: AICopywriteRequest): Promise<AICopywriteResponse> {
    const data = await request<any>('/api/v1/ai/copywrite', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return {
      ok: Boolean(data?.ok ?? true),
      text: String(data?.text ?? ''),
      model_used: data?.model_used ? String(data.model_used) : undefined,
    };
  },

  // --- V2: Bot CRM End-Users, Tags, Direct Messages ---
  async getBotUsers(botId: string): Promise<BotEndUser[]> {
    const data = await request<any>(`/api/v1/bots/${encodeURIComponent(botId)}/users`);
    const list = Array.isArray(data) ? data : data?.users ?? [];
    return list.map(normalizeEndUser);
  },

  async updateBotUserTag(
    botId: string,
    tgId: number,
    payload: {
      add_tag?: string;
      remove_tag?: string;
      is_banned?: boolean;
      points_delta?: number;
    }
  ): Promise<BotEndUser> {
    const data = await request<any>(
      `/api/v1/bots/${encodeURIComponent(botId)}/users/${encodeURIComponent(String(tgId))}/tag`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    return normalizeEndUser(data?.user ?? data);
  },

  async messageBotUser(
    botId: string,
    tgId: number,
    text: string
  ): Promise<{ ok: boolean; delivered: boolean }> {
    const data = await request<any>(
      `/api/v1/bots/${encodeURIComponent(botId)}/users/${encodeURIComponent(String(tgId))}/message`,
      {
        method: 'POST',
        body: JSON.stringify({ text }),
      }
    );
    return {
      ok: Boolean(data?.ok ?? true),
      delivered: Boolean(data?.delivered ?? true),
    };
  },

  // --- V2: Owner Broadcast & Keyword Triggers ---
  async sendBotBroadcast(
    botId: string,
    payload: {
      text: string;
      photo_url?: string;
      button_text?: string;
      button_url?: string;
      filter_tag?: string;
    }
  ): Promise<{ ok: boolean; sent: number; total_matched: number }> {
    const data = await request<any>(`/api/v1/bots/${encodeURIComponent(botId)}/broadcast`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return {
      ok: Boolean(data?.ok ?? true),
      sent: Number(data?.sent ?? 0),
      total_matched: Number(data?.total_matched ?? data?.sent ?? 0),
    };
  },

  async getBotTriggers(botId: string): Promise<KeywordTrigger[]> {
    const data = await request<any>(`/api/v1/bots/${encodeURIComponent(botId)}/triggers`);
    const list = Array.isArray(data) ? data : data?.triggers ?? [];
    return list;
  },

  async saveBotTriggers(botId: string, triggers: KeywordTrigger[]): Promise<KeywordTrigger[]> {
    const data = await request<any>(`/api/v1/bots/${encodeURIComponent(botId)}/triggers`, {
      method: 'PUT',
      body: JSON.stringify({ triggers }),
    });
    return Array.isArray(data?.triggers) ? data.triggers : triggers;
  },

  // --- V2 Section 3: Bot Custom Database (/db*) ---
  async getBotDb(botId: string): Promise<BotDbTable[]> {
    const data = await request<any>(`/api/v1/bots/${encodeURIComponent(botId)}/db`);
    const tables = Array.isArray(data) ? data : data?.tables ?? [];
    return tables.map((t: any) => ({
      name: String(t?.name ?? 'submissions'),
      row_count: Number(t?.row_count ?? (Array.isArray(t?.rows) ? t.rows.length : 0)),
      columns: Array.isArray(t?.columns) ? t.columns.map(String) : ['text'],
      rows: Array.isArray(t?.rows)
        ? t.rows.map((r: any) => ({
            id: String(r?.id ?? ''),
            table: String(r?.table ?? t?.name ?? 'submissions'),
            user_tg_id: r?.user_tg_id ? Number(r.user_tg_id) : undefined,
            user_name: r?.user_name,
            data: r?.data && typeof r.data === 'object' ? r.data : {},
            created_at: String(r?.created_at ?? new Date().toISOString()),
          }))
        : [],
    }));
  },

  async insertBotDbRow(
    botId: string,
    table: string,
    rowData: Record<string, string>
  ): Promise<BotDbRow> {
    const res = await request<any>(
      `/api/v1/bots/${encodeURIComponent(botId)}/db/${encodeURIComponent(table)}/rows`,
      {
        method: 'POST',
        body: JSON.stringify({ data: rowData }),
      }
    );
    const r = res?.row ?? res;
    return {
      id: String(r?.id ?? `row_${Date.now()}`),
      table: String(r?.table ?? table),
      user_tg_id: r?.user_tg_id,
      user_name: r?.user_name ?? 'Admin',
      data: r?.data ?? rowData,
      created_at: String(r?.created_at ?? new Date().toISOString()),
    };
  },

  async updateBotDbRow(
    botId: string,
    table: string,
    rowId: string,
    rowData: Record<string, string>
  ): Promise<BotDbRow> {
    const res = await request<any>(
      `/api/v1/bots/${encodeURIComponent(botId)}/db/${encodeURIComponent(table)}/rows/${encodeURIComponent(rowId)}`,
      {
        method: 'PUT',
        body: JSON.stringify({ data: rowData }),
      }
    );
    const r = res?.row ?? res;
    return {
      id: String(r?.id ?? rowId),
      table: String(r?.table ?? table),
      user_tg_id: r?.user_tg_id,
      user_name: r?.user_name,
      data: r?.data ?? rowData,
      created_at: String(r?.created_at ?? new Date().toISOString()),
    };
  },

  async deleteBotDbRow(botId: string, table: string, rowId: string): Promise<void> {
    await request<any>(
      `/api/v1/bots/${encodeURIComponent(botId)}/db/${encodeURIComponent(table)}/rows/${encodeURIComponent(rowId)}`,
      { method: 'DELETE' }
    );
  },

  // --- V2 Section 3: Channel Posting & Moderation Queue (/channel-posts*) ---
  async getBotChannelPosts(
    botId: string
  ): Promise<{ target_channel: string; posts: BotChannelPost[] }> {
    const data = await request<any>(`/api/v1/bots/${encodeURIComponent(botId)}/channel-posts`);
    const list = Array.isArray(data?.posts) ? data.posts : [];
    return {
      target_channel: String(data?.target_channel ?? '@drendor_news'),
      posts: list.map((p: any) => ({
        id: String(p?.id ?? ''),
        bot_id: p?.bot_id,
        channel: String(p?.channel ?? data?.target_channel ?? '@drendor_news'),
        author_tg_id: p?.author_tg_id ? Number(p.author_tg_id) : undefined,
        author_name: p?.author_name,
        author_username: p?.author_username,
        text: String(p?.text ?? ''),
        photo_url: p?.photo_url,
        status: (p?.status as BotChannelPost['status']) || 'pending',
        is_anonymous: Boolean(p?.is_anonymous),
        button_text: p?.button_text,
        button_url: p?.button_url,
        created_at: String(p?.created_at ?? new Date().toISOString()),
      })),
    };
  },

  async publishBotChannelPost(
    botId: string,
    payload: {
      channel: string;
      text: string;
      photo_url?: string;
      button_text?: string;
      button_url?: string;
    }
  ): Promise<ChannelPostActionResult> {
    const data = await request<any>(`/api/v1/bots/${encodeURIComponent(botId)}/channel-posts`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return {
      ok: Boolean(data?.ok ?? true),
      post: data?.post,
      published_live: Boolean(data?.published_live),
      telegram_note: data?.telegram_note,
    };
  },

  async moderateBotChannelPost(
    botId: string,
    postId: string,
    payload: { action: 'approve' | 'approve_anon' | 'reject'; channel?: string }
  ): Promise<ChannelPostActionResult> {
    const data = await request<any>(
      `/api/v1/bots/${encodeURIComponent(botId)}/channel-posts/${encodeURIComponent(postId)}/moderate`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
    return {
      ok: Boolean(data?.ok ?? true),
      post: data?.post,
      published_live: Boolean(data?.published_live),
      telegram_note: data?.telegram_note,
    };
  },

  async topupTestBalance(stars = 200, rub = 500): Promise<{ ok: boolean; user?: UserProfile }> {
    for (const endpoint of [
      '/api/v1/billing/topup-balance',
      '/api/v1/billing/topup',
      '/api/v1/billing/topup-stars',
      '/api/v1/billing/topup-ai',
    ]) {
      try {
        const data = await request<any>(endpoint, {
          method: 'POST',
          body: JSON.stringify({ stars, rub, amount_stars: stars, amount_rub: rub, method: 'test' }),
        });
        return {
          ok: true,
          user: data?.user ? normalizeUser(data.user) : undefined,
        };
      } catch {
        // try next endpoint
      }
    }
    return { ok: false };
  },

  async getAnonMessages(botId: string): Promise<AnonMessage[]> {
    const data = await request<any>(`/api/v1/bots/${encodeURIComponent(botId)}/anon-messages`);
    const list = Array.isArray(data) ? data : data?.messages ?? data?.anon_messages ?? [];
    return list.map((m: any) => ({
      id: String(m?.id ?? ''),
      bot_id: m?.bot_id,
      text: String(m?.text ?? m?.message ?? ''),
      is_revealed: Boolean(m?.is_revealed ?? m?.revealed),
      sender_tg_id: m?.sender_tg_id ? Number(m.sender_tg_id) : undefined,
      sender_username: m?.sender_username,
      sender_first_name: m?.sender_first_name ?? m?.sender_name,
      reveal_price_stars: Number(m?.reveal_price_stars ?? 49),
      created_at: String(m?.created_at ?? new Date().toISOString()),
    }));
  },

  async revealAnonMessage(botId: string, msgId: string): Promise<AnonMessage> {
    const data = await request<any>(
      `/api/v1/bots/${encodeURIComponent(botId)}/anon-messages/${encodeURIComponent(msgId)}/reveal`,
      { method: 'POST', body: '{}' }
    );
    const m = data?.message ?? data?.anon_message ?? data;
    return {
      id: String(m?.id ?? msgId),
      text: String(m?.text ?? m?.message ?? ''),
      is_revealed: true,
      sender_tg_id: m?.sender_tg_id ? Number(m.sender_tg_id) : undefined,
      sender_username: m?.sender_username,
      sender_first_name: m?.sender_first_name ?? m?.sender_name ?? 'Отправитель открыт',
      reveal_price_stars: Number(m?.reveal_price_stars ?? 49),
      created_at: String(m?.created_at ?? new Date().toISOString()),
    };
  },

  async parseEmojiPack(linkOrName: string): Promise<EmojiPack> {
    const data = await request<any>('/api/v1/emoji/pack', {
      method: 'POST',
      body: JSON.stringify({ link_or_name: linkOrName, refresh: true }),
    });
    const pack = data?.pack ?? data;
    return {
      title: String(pack?.title ?? pack?.name ?? 'Эмодзи-пак'),
      name: String(pack?.name ?? ''),
      emojis: Array.isArray(pack?.emojis)
        ? pack.emojis.map((e: any) => ({
            custom_emoji_id: String(e?.custom_emoji_id ?? e?.id ?? ''),
            emoji: String(e?.emoji ?? '✨'),
            file_id: String(e?.file_id ?? ''),
            thumb_url: String(
              e?.thumb_url || (e?.file_id ? `/api/v1/emoji/file/${encodeURIComponent(e.file_id)}` : '')
            ),
            is_animated: Boolean(e?.is_animated),
            is_video: Boolean(e?.is_video),
          }))
        : [],
    };
  },

  async getMyEmojis(): Promise<EmojiPack[]> {
    try {
      const data = await request<any>('/api/v1/emoji/my');
      const packs = Array.isArray(data) ? data : data?.packs ?? [];
      return packs.map((p: any) => ({
        title: String(p?.title ?? p?.name ?? 'Мои эмодзи'),
        name: String(p?.name ?? 'saved'),
        emojis: Array.isArray(p?.emojis) ? p.emojis : [],
      }));
    } catch {
      return [];
    }
  },

  async bindMiniAppToBot(botId: string, miniappId: string): Promise<{ ok: boolean }> {
    return request<{ ok: boolean }>(`/api/v1/bots/${encodeURIComponent(botId)}/bind-miniapp`, {
      method: 'POST',
      body: JSON.stringify({ miniapp_id: miniappId }),
    });
  },

  async getMiniApps(): Promise<MiniAppItem[]> {
    const data = await request<any>('/api/v1/miniapps');
    const list = Array.isArray(data) ? data : data?.miniapps ?? [];
    return list.map((item: any) => {
      const slug = String(item?.slug ?? item?.subdomain ?? 'demo');
      return {
        id: String(item?.id ?? slug),
        bot_id: item?.bot_id,
        title: String(item?.title ?? 'Mini App'),
        slug,
        is_custom_subdomain: Boolean(item?.is_custom_subdomain ?? item?.is_custom),
        template_id: (item?.template_id as MiniAppTemplateId) || 'bio',
        public_url: String(item?.public_url ?? `https://${slug}.drendor.com`),
        preview_url: String(item?.preview_url ?? item?.local_url ?? `/m/${slug}/`),
        created_at: String(item?.created_at ?? new Date().toISOString()),
        config: item?.config,
      };
    });
  },

  async checkSubdomain(slug: string): Promise<SubdomainCheckResponse> {
    const clean = slug.trim().toLowerCase();
    const data = await request<any>(
      `/api/v1/miniapps/check-subdomain?slug=${encodeURIComponent(clean)}`
    );
    return {
      available: Boolean(data?.available),
      reason: data?.reason,
      is_custom: Boolean(data?.is_custom ?? true),
      full_domain: String(data?.full_domain ?? `${clean}.drendor.com`),
      local_url: String(data?.local_url ?? `/m/${clean}/`),
    };
  },

  async createMiniApp(payload: {
    bot_id?: string;
    title: string;
    template_id: MiniAppTemplateId;
    custom_subdomain?: string;
    config: Record<string, unknown>;
    html_content?: string;
  }): Promise<{ miniapp: MiniAppItem; public_url: string; preview_url: string }> {
    const data = await request<any>('/api/v1/miniapps', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const raw = data?.miniapp ?? data;
    const slug = String(raw?.slug ?? payload.custom_subdomain ?? 'app');
    const miniapp: MiniAppItem = {
      id: String(raw?.id ?? slug),
      bot_id: raw?.bot_id ?? payload.bot_id,
      title: String(raw?.title ?? payload.title),
      slug,
      is_custom_subdomain: Boolean(raw?.is_custom_subdomain ?? Boolean(payload.custom_subdomain)),
      template_id: (raw?.template_id as MiniAppTemplateId) ?? payload.template_id,
      public_url: String(data?.public_url ?? raw?.public_url ?? `https://${slug}.drendor.com`),
      preview_url: String(data?.preview_url ?? raw?.preview_url ?? `/m/${slug}/`),
      created_at: String(raw?.created_at ?? new Date().toISOString()),
      config: raw?.config ?? payload.config,
    };
    return {
      miniapp,
      public_url: miniapp.public_url,
      preview_url: miniapp.preview_url,
    };
  },

  async updateMiniApp(
    miniappId: string,
    payload: {
      bot_id?: string;
      title?: string;
      template_id?: MiniAppTemplateId;
      config?: Record<string, unknown>;
      html_content?: string;
    }
  ): Promise<{ miniapp: MiniAppItem; public_url: string; preview_url: string }> {
    const data = await request<any>(`/api/v1/miniapps/${encodeURIComponent(miniappId)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    const raw = data?.miniapp ?? data;
    const slug = String(raw?.slug ?? 'app');
    const miniapp: MiniAppItem = {
      id: String(raw?.id ?? miniappId),
      bot_id: raw?.bot_id ?? payload.bot_id,
      title: String(raw?.title ?? payload.title ?? 'Mini App'),
      slug,
      is_custom_subdomain: Boolean(raw?.is_custom_subdomain),
      template_id: (raw?.template_id as MiniAppTemplateId) ?? payload.template_id ?? 'shop',
      public_url: String(data?.public_url ?? raw?.public_url ?? `https://${slug}.drendor.com`),
      preview_url: String(data?.preview_url ?? raw?.preview_url ?? `/m/${slug}/`),
      created_at: String(raw?.created_at ?? new Date().toISOString()),
      config: raw?.config ?? payload.config,
    };
    return {
      miniapp,
      public_url: miniapp.public_url,
      preview_url: miniapp.preview_url,
    };
  },

  async aiMiniApp(payload: MiniAppAIChatRequest): Promise<MiniAppAIChatResponse> {
    const data = await request<any>('/api/v1/ai/miniapp', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return {
      ok: Boolean(data?.ok ?? true),
      model_used: data?.model_used ? String(data.model_used) : undefined,
      is_real_llm: Boolean(data?.is_real_llm),
      reply: String(data?.reply ?? data?.summary ?? ''),
      plan_steps: Array.isArray(data?.plan_steps) ? data.plan_steps.map(String) : undefined,
      quick_replies: Array.isArray(data?.quick_replies) ? data.quick_replies.map(String) : undefined,
      ready_to_build: Boolean(data?.ready_to_build),
      admin_free: data?.admin_free !== undefined ? Boolean(data.admin_free) : undefined,
      price_rub: data?.price_rub !== undefined ? Number(data.price_rub) : 590,
      price_stars: data?.price_stars !== undefined ? Number(data.price_stars) : 299,
      charged_rub: Number(data?.charged_rub ?? 0),
      charged_stars: Number(data?.charged_stars ?? 0),
      requires_payment: Boolean(data?.requires_payment),
      setup_required: Boolean(data?.setup_required),
      invoice_url: data?.invoice_url ?? data?.payment_url,
      order_id: data?.order_id ? String(data.order_id) : undefined,
      amount_usdt: data?.amount_usdt ? String(data.amount_usdt) : undefined,
      message: data?.message ? String(data.message) : undefined,
      user: data?.user ? normalizeUser(data.user) : undefined,
      suggested_name: data?.suggested_name ? String(data.suggested_name) : undefined,
      summary: data?.summary ? String(data.summary) : undefined,
      build_log: Array.isArray(data?.build_log) ? data.build_log.map(String) : undefined,
      html: data?.html ? String(data.html) : undefined,
    };
  },

  async uploadMiniAppBundle(miniappId: string, file: File): Promise<{ preview_url?: string; public_url?: string }> {
    const fd = new FormData();
    fd.append('file', file);
    return request<any>(`/api/v1/miniapps/${encodeURIComponent(miniappId)}/upload`, {
      method: 'POST',
      body: fd,
    });
  },

  async upgradePlan(payload: {
    plan: 'pro' | 'miniapp_pro' | 'max';
    months: 1 | 3 | 6 | 12;
    bot_id?: string;
    method: BillingPaymentMethod;
  }): Promise<BillingUpgradeResponse> {
    const data = await request<any>('/api/v1/billing/upgrade', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const paymentUrl = data?.payment_url ?? data?.invoice_url ?? data?.invoice_link ?? data?.pay_url;
    const setupRequired = Boolean(data?.setup_required);
    const status = data?.status as BillingUpgradeResponse['status'] | undefined;
    const upgraded = Boolean(
      data?.upgraded === true ||
        status === 'upgraded' ||
        (!paymentUrl && !setupRequired && status !== 'pending' && !data?.order_id)
    );
    return {
      ok: Boolean(data?.ok ?? true),
      upgraded,
      status: status || (upgraded ? 'upgraded' : setupRequired ? 'setup_required' : 'pending'),
      provider: data?.provider ?? payload.method,
      order_id: data?.order_id ? String(data.order_id) : undefined,
      invoice_id: data?.invoice_id ? String(data.invoice_id) : undefined,
      payment_url: paymentUrl ? String(paymentUrl) : undefined,
      invoice_url: paymentUrl ? String(paymentUrl) : undefined,
      amount_rub: data?.amount_rub !== undefined ? Number(data.amount_rub) : undefined,
      amount_stars: data?.amount_stars !== undefined ? Number(data.amount_stars) : undefined,
      amount_usdt: data?.amount_usdt !== undefined ? String(data.amount_usdt) : undefined,
      setup_required: setupRequired,
      message: data?.message ? String(data.message) : undefined,
      user: data?.user ? normalizeUser(data.user) : undefined,
    };
  },

  async checkBillingOrder(orderId: string): Promise<BillingOrderCheckResponse> {
    const data = await request<any>(
      `/api/v1/billing/order/${encodeURIComponent(orderId)}/check`
    );
    const rawStatus = String(data?.status ?? data?.order?.status ?? 'pending').toLowerCase();
    const status: BillingOrderCheckResponse['status'] =
      rawStatus === 'paid' || rawStatus === 'completed'
        ? 'paid'
        : rawStatus === 'expired'
        ? 'expired'
        : rawStatus === 'failed'
        ? 'failed'
        : 'pending';
    return {
      ok: Boolean(data?.ok ?? true),
      status,
      order: data?.order,
      message: data?.message ? String(data.message) : undefined,
      user: data?.user ? normalizeUser(data.user) : undefined,
    };
  },

  async testPaymentProvider(
    payload: PaymentTestProviderRequest
  ): Promise<PaymentTestProviderResponse> {
    const data = await request<any>('/api/v1/payments/test-provider', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return {
      ok: Boolean(data?.ok),
      provider: data?.provider ? String(data.provider) : payload.provider,
      app_name: data?.app_name ? String(data.app_name) : undefined,
      latency_ms: data?.latency_ms !== undefined ? Number(data.latency_ms) : undefined,
      error: data?.error ? String(data.error) : undefined,
    };
  },

  async getAdminPaymentGateways(): Promise<AdminPaymentGatewaysResponse> {
    const raw = await request<any>('/api/v1/admin/payment-gateways');
    const g = raw?.gateways ?? raw?.payments ?? raw ?? {};
    const cbMasked = String(g?.cryptobot_token_masked ?? g?.cryptobot_masked ?? '');
    const xrMasked = String(
      g?.xrocket_api_key_masked ?? g?.xrocket_key_masked ?? g?.xrocket_masked ?? ''
    );
    const sbpUrl = String(g?.sbp_pay_url ?? g?.sbp_url ?? '');
    return {
      cryptobot_configured: Boolean(
        g?.cryptobot_configured ?? g?.has_cryptobot_token ?? g?.has_cryptobot ?? Boolean(cbMasked)
      ),
      cryptobot_token_masked: cbMasked,
      cryptobot_testnet: Boolean(g?.cryptobot_testnet),
      xrocket_configured: Boolean(
        g?.xrocket_configured ??
          g?.has_xrocket_api_key ??
          g?.has_xrocket_key ??
          g?.has_xrocket ??
          Boolean(xrMasked)
      ),
      xrocket_api_key_masked: xrMasked,
      sbp_configured: Boolean(g?.sbp_configured ?? Boolean(sbpUrl)),
      sbp_pay_url: sbpUrl,
    };
  },

  async saveAdminPaymentGateways(
    payload: AdminPaymentGatewaysSaveRequest
  ): Promise<AdminPaymentGatewaysResponse> {
    const raw = await request<any>('/api/v1/admin/payment-gateways', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    const g = raw?.gateways ?? raw?.payments ?? raw ?? {};
    const cbMasked = String(g?.cryptobot_token_masked ?? g?.cryptobot_masked ?? '');
    const xrMasked = String(
      g?.xrocket_api_key_masked ?? g?.xrocket_key_masked ?? g?.xrocket_masked ?? ''
    );
    const sbpUrl = String(g?.sbp_pay_url ?? g?.sbp_url ?? payload.sbp_pay_url ?? '');
    return {
      cryptobot_configured: Boolean(
        g?.cryptobot_configured ??
          g?.has_cryptobot_token ??
          g?.has_cryptobot ??
          Boolean(cbMasked || payload.cryptobot_token)
      ),
      cryptobot_token_masked: cbMasked,
      cryptobot_testnet: Boolean(g?.cryptobot_testnet ?? payload.cryptobot_testnet),
      xrocket_configured: Boolean(
        g?.xrocket_configured ??
          g?.has_xrocket_api_key ??
          g?.has_xrocket_key ??
          g?.has_xrocket ??
          Boolean(xrMasked || payload.xrocket_api_key)
      ),
      xrocket_api_key_masked: xrMasked,
      sbp_configured: Boolean(g?.sbp_configured ?? Boolean(sbpUrl)),
      sbp_pay_url: sbpUrl,
    };
  },

  async topupAi(): Promise<{ ok?: boolean; ai_credits?: number; invoice_url?: string }> {
    return request<any>('/api/v1/billing/topup-ai', {
      method: 'POST',
      body: JSON.stringify({ method: 'balance' }),
    });
  },

  async getAdminOverview(): Promise<AdminOverviewResponse> {
    const data = await request<any>('/api/v1/admin/overview');
    return {
      total_users: Number(data?.total_users ?? 0),
      total_bots: Number(data?.total_bots ?? 0),
      total_end_users: Number(data?.total_end_users ?? 0),
      active_ads: Number(data?.active_ads ?? 0),
      revenue_rub: Number(data?.revenue_rub ?? 0),
      revenue_stars: Number(data?.revenue_stars ?? 0),
      bots: Array.isArray(data?.bots) ? data.bots.map(normalizeBot) : [],
      campaigns: Array.isArray(data?.campaigns) ? data.campaigns : [],
      subdomains: Array.isArray(data?.subdomains) ? data.subdomains : [],
    };
  },

  async createAdminAd(payload: {
    title: string;
    text_html: string;
    button_text: string;
    button_url: string;
    sponsor_channel?: string;
    placement: 'footer' | 'op' | 'both';
    is_active: boolean;
  }): Promise<AdCampaign> {
    const data = await request<any>('/api/v1/admin/ads', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return data?.campaign ?? data?.ad ?? data;
  },

  async deleteAdminAd(adId: string): Promise<void> {
    await request<any>(`/api/v1/admin/ads/${encodeURIComponent(adId)}`, {
      method: 'DELETE',
    });
  },

  async broadcastAdminAd(adId: string): Promise<{ sent: number; failed: number }> {
    const data = await request<any>(
      `/api/v1/admin/ads/${encodeURIComponent(adId)}/broadcast`,
      { method: 'POST', body: '{}' }
    );
    return {
      sent: Number(data?.sent ?? 0),
      failed: Number(data?.failed ?? 0),
    };
  },

  async expireBotTrial(botId: string): Promise<{ ok: boolean; message?: string }> {
    const data = await request<any>(
      `/api/v1/admin/bots/${encodeURIComponent(botId)}/expire-trial`,
      { method: 'POST', body: '{}' }
    );
    return {
      ok: Boolean(data?.ok ?? true),
      message: data?.message,
    };
  },

  async syncCloudflareDns(): Promise<{ ok: boolean; message?: string; synced?: number }> {
    const data = await request<any>('/api/v1/admin/cloudflare/sync', {
      method: 'POST',
      body: '{}',
    });
    return {
      ok: Boolean(data?.ok ?? true),
      message: data?.message,
      synced: data?.synced,
    };
  },
};
