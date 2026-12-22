import { AIProviderId, AITone } from '../../api/types';

export interface AIProviderSpec {
  id: AIProviderId;
  label: string;
  shortLabel: string;
  defaultUrl: string;
  defaultModel: string;
  keyPlaceholder: string;
  models: string[];
}

export const AI_PROVIDERS: AIProviderSpec[] = [
  {
    id: 'platform',
    label: 'Drendor Cloud (Встроенный)',
    shortLabel: 'Drendor Cloud',
    defaultUrl: '',
    defaultModel: 'gpt-4o-mini',
    keyPlaceholder: 'Не требуется — используется ключ платформы',
    models: ['gpt-4o-mini', 'gpt-4o', 'deepseek-chat'],
  },
  {
    id: 'openai',
    label: 'OpenAI',
    shortLabel: 'OpenAI',
    defaultUrl: 'https://api.openai.com/v1/chat/completions',
    defaultModel: 'gpt-4o-mini',
    keyPlaceholder: 'sk-proj-...',
    models: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'o4-mini'],
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    shortLabel: 'DeepSeek',
    defaultUrl: 'https://api.deepseek.com/v1/chat/completions',
    defaultModel: 'deepseek-chat',
    keyPlaceholder: 'sk-...',
    models: ['deepseek-chat', 'deepseek-reasoner'],
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    shortLabel: 'OpenRouter',
    defaultUrl: 'https://openrouter.ai/api/v1/chat/completions',
    defaultModel: 'anthropic/claude-sonnet-4',
    keyPlaceholder: 'sk-or-v1-...',
    models: [
      'anthropic/claude-sonnet-4',
      'openai/gpt-4o-mini',
      'google/gemini-2.5-flash',
      'deepseek/deepseek-chat-v3-0324',
    ],
  },
  {
    id: 'gemini',
    label: 'Google Gemini (OpenAI API)',
    shortLabel: 'Google Gemini',
    defaultUrl: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',
    defaultModel: 'gemini-2.5-flash',
    keyPlaceholder: 'AIzaSy...',
    models: ['gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-2.0-flash'],
  },
  {
    id: 'custom',
    label: 'Свой OpenAI-совм. API',
    shortLabel: 'Свой API',
    defaultUrl: 'https://api.example.com/v1/chat/completions',
    defaultModel: 'gpt-4o-mini',
    keyPlaceholder: 'Bearer API Key...',
    models: ['gpt-4o-mini', 'deepseek-chat', 'gemini-2.5-flash', 'claude-sonnet-4'],
  },
];

export const ALL_SUGGESTED_MODELS: string[] = [
  'gpt-4o-mini',
  'gpt-4o',
  'deepseek-chat',
  'deepseek-reasoner',
  'gemini-2.5-flash',
  'gemini-2.5-pro',
  'anthropic/claude-sonnet-4',
  'claude-sonnet-4',
  'openai/gpt-4o-mini',
];

export function getProviderSpec(id?: AIProviderId): AIProviderSpec {
  return AI_PROVIDERS.find((p) => p.id === id) || AI_PROVIDERS[0];
}

export const AI_TONE_OPTIONS: Array<{ id: AITone; label: string }> = [
  { id: 'friendly', label: 'Дружелюбный' },
  { id: 'sales', label: 'Продающий' },
  { id: 'bold', label: 'Дерзкий' },
  { id: 'formal', label: 'Деловой' },
];
