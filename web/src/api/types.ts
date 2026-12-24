export type PlanTier = 'free' | 'trial' | 'free_ads' | 'pro' | 'miniapp_pro' | 'max';

export interface UserProfile {
  id: string;
  tg_id: number;
  username: string;
  first_name: string;
  is_admin: boolean;
  plan: PlanTier;
  balance_rub: number;
  balance_stars: number;
  ai_credits: number;
}

export interface HealthResponse {
  ok: boolean;
  main_bot: string;
  base_domain: string;
  active_bots: number;
  mode: 'polling' | 'webhook';
}

export type FlowNodeType =
  | 'start'
  | 'message'
  | 'input'
  | 'condition'
  | 'delay'
  | 'payment'
  | 'delivery'
  | 'tag_crm'
  | 'random'
  | 'webhook'
  | 'ai'
  | 'anon_hub'
  | 'db_action'
  | 'channel_post';

export type FlowButtonKind = 'next' | 'url' | 'webapp' | 'pay_stars';
export type FlowButtonStyle = '' | 'primary' | 'success' | 'danger';

export interface FlowButton {
  id: string;
  text: string;
  kind: FlowButtonKind;
  url?: string;
  stars_amount?: number;
  style?: FlowButtonStyle;
  icon_custom_emoji_id?: string;
  icon_emoji?: string;
}

export interface FlowNodeData {
  label?: string;
  // 1. start
  trigger?: string;
  // 2. message
  text?: string;
  photo_url?: string;
  media_url?: string;
  media_kind?: 'photo' | 'video' | 'document';
  protect_content?: boolean;
  request_contact?: boolean;
  effect_id?: string;
  buttons?: FlowButton[];
  // 3. input
  prompt_text?: string;
  variable?: string;
  input_kind?: 'text' | 'contact' | 'photo';
  forward_to_owner?: boolean;
  as_ticket?: boolean;
  // 4. condition
  check?:
    | 'sub_channel'
    | 'has_tag'
    | 'min_referrals'
    | 'is_pro'
    | 'text_contains'
    | 'var_equals';
  channel_username?: string;
  tag_name?: string;
  min_referrals?: number;
  value?: string;
  // 5. delay
  delay_seconds?: number;
  show_typing?: boolean;
  // 6. payment
  product_title?: string;
  product_desc?: string;
  stars_amount?: number;
  rub_amount?: number;
  pay_providers?: PaymentProviderId[];
  crypto_asset?: CryptoAsset;
  crypto_amount?: string;
  cryptobot_token?: string;
  cryptobot_testnet?: boolean;
  xrocket_api_key?: string;
  sbp_pay_url?: string;
  // 7. delivery
  delivery_mode?: 'stock_list' | 'reusable';
  stock_items?: string[];
  delivery_text?: string;
  // 8. tag_crm
  add_tag?: string;
  remove_tag?: string;
  points_delta?: number;
  send_referral_card?: boolean;
  // 9. random
  chance_percent?: number;
  // 10. webhook
  notify_owner?: boolean;
  note_template?: string;
  webhook_url?: string;
  webhook_method?: 'POST' | 'GET';
  // 11. ai
  system_prompt?: string;
  knowledge_base?: string;
  model_hint?: string;
  ai_provider?: AIProviderId;
  ai_api_url?: string;
  ai_api_key?: string;
  ai_model?: string;
  ai_temperature?: number;
  ai_max_history?: number;
  // 12. anon_hub
  intro_text?: string;
  reveal_price_stars?: number;
  // 13. db_action
  db_table?: string;
  db_op?: 'insert' | 'find_latest' | 'count';
  db_field_key?: string;
  db_field_value?: string;
  only_my_rows?: boolean;
  result_var?: string;
  // 14. channel_post
  channel_target?: string;
  post_mode?: 'moderation' | 'direct';
  post_template?: string;
  anon_template?: string;
  channel_button_text?: string;
}

export interface FlowNode {
  id: string;
  type: FlowNodeType;
  position: { x: number; y: number };
  data: FlowNodeData;
}

export type EdgePathStyle = 'smoothstep' | 'bezier' | 'straight';

export interface FlowEdge {
  id: string;
  source: string;
  sourceHandle: string; // 'out' | 'yes' | 'no' | 'paid' | 'cancel' | 'empty' | 'win' | 'lose' | 'err' | `btn:${id}`
  target: string;
  color?: string;
  pathStyle?: EdgePathStyle;
  animated?: boolean;
  label?: string;
  strokeWidth?: number;
}

export interface FlowGraph {
  nodes: FlowNode[];
  edges: FlowEdge[];
}

export interface KeywordTrigger {
  id: string;
  keyword: string;
  match_mode: 'contains' | 'exact' | 'starts_with';
  target_node_id: string;
  reply_text?: string;
}

export interface BotEndUser {
  tg_id: number;
  username: string;
  first_name: string;
  tags: string[];
  points: number;
  referrals_count: number;
  variables: Record<string, string>;
  is_banned: boolean;
  messages_count: number;
  last_seen_at: string;
}

export interface BotDbRow {
  id: string;
  table: string;
  user_tg_id?: number;
  user_name?: string;
  data: Record<string, string>;
  created_at: string;
}

export interface BotDbTable {
  name: string;
  row_count: number;
  columns: string[];
  rows: BotDbRow[];
}

export interface BotChannelPost {
  id: string;
  bot_id?: string;
  channel: string;
  author_tg_id?: number;
  author_name?: string;
  author_username?: string;
  text: string;
  photo_url?: string;
  status: 'pending' | 'published' | 'rejected';
  is_anonymous?: boolean;
  button_text?: string;
  button_url?: string;
  created_at: string;
}

export interface ChannelPostActionResult {
  ok: boolean;
  post?: BotChannelPost;
  published_live?: boolean;
  telegram_note?: string;
}

export type AIProviderId =
  | 'platform'
  | 'openai'
  | 'deepseek'
  | 'openrouter'
  | 'gemini'
  | 'custom';

export type AITone = 'friendly' | 'sales' | 'bold' | 'formal';

export interface AIConfigResponse {
  provider: AIProviderId;
  api_url: string;
  api_key_masked?: string;
  has_api_key: boolean;
  model: string;
  active_engine_label: string;
  is_real_llm: boolean;
  admin_free?: boolean;
}

export interface AITestConnectionRequest {
  provider?: AIProviderId;
  api_url?: string;
  api_key?: string;
  model?: string;
}

export interface AITestConnectionResponse {
  ok: boolean;
  latency_ms?: number;
  model?: string;
  reply?: string;
  error?: string;
}

export interface CopilotMessageItem {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  plan_steps?: string[];
  quick_replies?: string[];
  ready_to_build?: boolean;
  model_used?: string;
  is_real_llm?: boolean;
  build_log?: string[];
  is_build_result?: boolean;
}

export interface AIChatRequest {
  bot_id?: string;
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  current_flow?: FlowGraph;
  action: 'chat' | 'build';
  tone?: AITone;
  premium_emojis?: boolean;
  payment_method?: AIPaymentMethod;
  ai_override?: {
    provider?: AIProviderId;
    api_url?: string;
    api_key?: string;
    model?: string;
  };
}

export interface AIChatResponse {
  ok: boolean;
  model_used?: string;
  is_real_llm?: boolean;
  reply: string;
  plan_steps?: string[];
  quick_replies?: string[];
  ready_to_build?: boolean;
  admin_free?: boolean;
  has_paid_plan?: boolean;
  premium_emojis_recommended?: boolean;
  price_stars?: number;
  price_rub?: number;
  charged_stars?: number;
  charged_rub?: number;
  requires_payment?: boolean;
  invoice_url?: string;
  user?: UserProfile;
  build_log?: string[];
  flow?: FlowGraph;
  triggers?: KeywordTrigger[];
}

export interface AICopywriteRequest {
  node_type: FlowNodeType;
  label?: string;
  bot_name?: string;
  context?: string;
  tone: AITone;
  current_text?: string;
}

export interface AICopywriteResponse {
  ok: boolean;
  text: string;
  model_used?: string;
}

export type AIPaymentMethod =
  | 'preview_quote'
  | 'admin_free'
  | 'balance_stars'
  | 'balance_rub'
  | 'stars_invoice';

export interface AIGenerateFlowResponse {
  ok: boolean;
  admin_free?: boolean;
  model_used?: string;
  is_real_llm?: boolean;
  requires_payment?: boolean;
  invoice_url?: string;
  price_stars?: number;
  price_rub?: number;
  user_balance_stars?: number;
  user_balance_rub?: number;
  charged_stars?: number;
  charged_rub?: number;
  user?: UserProfile;
  summary?: string;
  reply?: string;
  build_log?: string[];
  suggested_name?: string;
  flow?: FlowGraph;
  triggers?: KeywordTrigger[];
}

export interface Preset {
  id: string;
  name: string;
  badge: string;
  description: string;
  category: string;
  monetize_hint: string;
  default_flow?: FlowGraph;
}

export interface WebChallenge {
  challenge_id: string;
  code: string;
  bot_username: string;
  deep_link: string;
}

export interface WebChallengeStatus {
  status: 'pending' | 'confirmed' | 'expired';
  access_token?: string;
  user?: UserProfile;
}

export type PaymentProviderId = 'stars' | 'cryptobot' | 'xrocket' | 'sbp';
export type BillingPaymentMethod = 'stars' | 'cryptobot' | 'xrocket' | 'sbp' | 'balance';
export type CryptoAsset = 'USDT' | 'TON' | 'BTC' | 'NOT' | 'TRX' | 'ETH' | 'SOL';

export interface BotPaymentConfig {
  cryptobot_token?: string;
  cryptobot_testnet?: boolean;
  xrocket_api_key?: string;
  sbp_pay_url?: string;
  default_crypto_asset?: CryptoAsset;
}

export interface PaymentTestProviderRequest {
  provider: 'cryptobot' | 'xrocket';
  token: string;
  testnet?: boolean;
}

export interface PaymentTestProviderResponse {
  ok: boolean;
  provider?: string;
  app_name?: string;
  latency_ms?: number;
  error?: string;
}

export interface BillingUpgradeResponse {
  ok: boolean;
  upgraded?: boolean;
  status?: 'upgraded' | 'pending' | 'setup_required';
  provider?: BillingPaymentMethod | string;
  order_id?: string;
  invoice_id?: string;
  payment_url?: string;
  invoice_url?: string;
  amount_rub?: number;
  amount_stars?: number;
  amount_usdt?: string;
  setup_required?: boolean;
  message?: string;
  user?: UserProfile;
}

export interface BillingOrderCheckResponse {
  ok: boolean;
  status: 'pending' | 'paid' | 'expired' | 'failed';
  order?: {
    id?: string;
    plan?: string;
    months?: number;
    method?: string;
    status?: string;
    payment_url?: string;
    amount_rub?: number;
    amount_stars?: number;
    amount_usdt?: string;
  };
  message?: string;
  user?: UserProfile;
}

export interface AdminPaymentGatewaysResponse {
  cryptobot_configured: boolean;
  cryptobot_token_masked?: string;
  cryptobot_testnet: boolean;
  xrocket_configured: boolean;
  xrocket_api_key_masked?: string;
  sbp_configured?: boolean;
  sbp_pay_url: string;
}

export interface AdminPaymentGatewaysSaveRequest {
  cryptobot_token?: string;
  cryptobot_testnet?: boolean;
  xrocket_api_key?: string;
  sbp_pay_url?: string;
  clear_cryptobot?: boolean;
  clear_xrocket?: boolean;
}

export interface BotSettings {
  ai_system_prompt?: string;
  support_chat_id?: string;
  mandatory_channel?: string;
  ads_enabled?: boolean;
  anon_reveal_price_stars?: number;
  payments?: BotPaymentConfig;
}

export interface BotSummary {
  id: string;
  username: string;
  name: string;
  preset_id: string;
  is_running: boolean;
  mode: 'polling' | 'webhook';
  plan_mode: 'trial' | 'free_ads' | 'pro' | 'miniapp_pro' | 'max';
  trial_ends_at: string;
  created_at: string;
  end_users_count: number;
  anon_messages_count: number;
  revenue_stars: number;
  settings?: BotSettings;
  triggers?: KeywordTrigger[];
}

export interface BotDetailResponse {
  bot: BotSummary;
  flow: FlowGraph;
  triggers: KeywordTrigger[];
  anon_messages_count: number;
  end_users_count: number;
}

export interface AnonMessage {
  id: string;
  bot_id?: string;
  text: string;
  is_revealed: boolean;
  sender_tg_id?: number;
  sender_username?: string;
  sender_first_name?: string;
  reveal_price_stars: number;
  created_at: string;
}

export interface SimulatedBotMessage {
  text: string;
  photo_url?: string;
  effect_id?: string;
  buttons?: FlowButton[];
  ad_footer?: string;
  mandatory_channel?: string;
  node_id?: string;
}

export interface CustomEmojiItem {
  custom_emoji_id: string;
  emoji: string;
  file_id: string;
  thumb_url: string;
  is_animated?: boolean;
  is_video?: boolean;
}

export interface EmojiPack {
  title: string;
  name: string;
  emojis: CustomEmojiItem[];
}

export type MiniAppTemplateId =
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
  | 'referral'
  | 'custom_html'
  | 'ai_custom';

export interface MiniAppBuilderItem {
  id: string;
  name: string;
  tag: string;
  price: number;
  stars: number;
  desc: string;
}

export type MiniAppFxMode = 'aurora' | 'snow' | 'grain' | 'clean';
export type MiniAppCardStyle = 'glass' | 'bento' | 'paper';
export type MiniAppRadiusMode = 'sharp' | 'soft' | 'pill';
export type MiniAppFontMode = 'sans' | 'display' | 'mono';

export interface MiniAppStylePrefs {
  theme: 'oled' | 'light';
  accent: string;
  dock: '3p1' | 'minimal';
  fx?: MiniAppFxMode;
  cardStyle?: MiniAppCardStyle;
  radius?: MiniAppRadiusMode;
  font?: MiniAppFontMode;
  customCss?: string;
}

export interface BotCommandItem {
  command: string;
  description: string;
}

export type MiniAppAIPaymentMethod =
  | 'admin_free'
  | 'balance_rub'
  | 'balance_stars'
  | 'stars_invoice'
  | 'cryptobot'
  | 'xrocket';

export interface MiniAppAIChatRequest {
  action: 'plan' | 'build';
  messages: Array<{ role: 'user' | 'assistant'; content: string }>;
  style?: Partial<MiniAppStylePrefs>;
  current_html?: string;
  payment_method?: MiniAppAIPaymentMethod;
}

export interface MiniAppAIChatResponse {
  ok: boolean;
  model_used?: string;
  is_real_llm?: boolean;
  reply: string;
  plan_steps?: string[];
  quick_replies?: string[];
  ready_to_build?: boolean;
  admin_free?: boolean;
  price_rub?: number;
  price_stars?: number;
  charged_rub?: number;
  charged_stars?: number;
  requires_payment?: boolean;
  setup_required?: boolean;
  invoice_url?: string;
  order_id?: string;
  amount_usdt?: string;
  message?: string;
  user?: UserProfile;
  suggested_name?: string;
  summary?: string;
  build_log?: string[];
  html?: string;
}

export interface MiniAppItem {
  id: string;
  bot_id?: string;
  title: string;
  slug: string;
  is_custom_subdomain: boolean;
  template_id: MiniAppTemplateId;
  public_url: string;
  preview_url: string;
  created_at: string;
  config?: Record<string, unknown>;
}

export interface SubdomainCheckResponse {
  available: boolean;
  reason?: string;
  is_custom: boolean;
  full_domain: string;
  local_url: string;
}

export interface AdCampaign {
  id: string;
  title: string;
  text_html: string;
  button_text: string;
  button_url: string;
  sponsor_channel?: string;
  placement: 'footer' | 'op' | 'both';
  is_active: boolean;
  impressions?: number;
  created_at?: string;
}

export interface SubdomainRecord {
  slug: string;
  full_domain: string;
  miniapp_title?: string;
  owner_tg_id?: number;
  cf_synced?: boolean;
  is_custom?: boolean;
  local_url?: string;
}

export interface AdminOverviewResponse {
  total_users: number;
  total_bots: number;
  total_end_users: number;
  active_ads: number;
  revenue_rub: number;
  revenue_stars: number;
  bots: BotSummary[];
  campaigns: AdCampaign[];
  subdomains: SubdomainRecord[];
}
