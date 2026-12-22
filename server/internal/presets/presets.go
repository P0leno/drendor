package presets

import "drendor/server/internal/store"

func All(defaultMiniAppURL string) []store.Preset {
	base := []store.Preset{
		SuperComboPreset(defaultMiniAppURL),
		ChannelSuggestPreset(),
		AnonQuestionsPreset(),
		SupportChatPreset(),
		AIAgentPreset(),
		SubFunnelPreset(),
		MiniShopPreset(defaultMiniAppURL),
	}
	return append(base, ExtraPresets(defaultMiniAppURL)...)
}

func Get(id string, defaultMiniAppURL string) (store.Preset, bool) {
	switch id {
	case "all_in_one":
		id = "super_combo"
	case "anon_reveal":
		id = "anon_questions"
	case "support_desk":
		id = "support_chat"
	case "stars_shop":
		id = "mini_shop"
	}
	all := All(defaultMiniAppURL)
	for _, p := range all {
		if p.ID == id {
			return p, true
		}
	}
	if id == "" {
		return SuperComboPreset(defaultMiniAppURL), true
	}
	return store.Preset{}, false
}

func edge(id, src, handle, dst, color, label string, animated bool) store.FlowEdge {
	return store.FlowEdge{
		ID:           id,
		Source:       src,
		SourceHandle: handle,
		Target:       dst,
		Color:        color,
		PathStyle:    "smoothstep",
		Animated:     animated,
		Label:        label,
		StrokeWidth:  2,
	}
}

func SuperComboPreset(miniAppURL string) store.Preset {
	return store.Preset{
		ID:           "super_combo",
		Name:         "⚡ Все-в-одном v2: Автовыдача + Анонимки + CRM + ИИ + Mini App",
		Badge:        "ХИТ v2 • 9 БЛОКОВ",
		Icon:         "⚡",
		Category:     "universal",
		Description:  "Флагманский комбо-шаблон v2: кастомные эмодзи, анонимные вопросы (49 ⭐), оплата Stars + автовыдача ключей, реферальная CRM, тикеты поддержки, ИИ-консультант и Mini App.",
		MonetizeHint: "Деанон 49 ⭐ + Автопродажи ключей + Реферальный рост + ИИ 24/7",
		DefaultFlow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{
					ID:       "n_start",
					Type:     "start",
					Position: store.Position{X: 60, Y: 240},
					Data: store.FlowNodeData{
						Label:   "Старт бота",
						Trigger: "/start",
					},
				},
				{
					ID:       "n_welcome",
					Type:     "message",
					Position: store.Position{X: 360, Y: 180},
					Data: store.FlowNodeData{
						Label:    "Главное меню",
						Text:     "<tg-emoji emoji-id=\"5368324170671202286\">🔥</tg-emoji> <b>Привет, {first_name}!</b>\n\nДобро пожаловать в умного помощника на базе <b>Drendor v2</b> (ваши баллы: <b>{points}</b>).\nВыберите нужный раздел в меню ниже:",
						EffectID: "5104841245755180586",
						Buttons: []store.FlowButton{
							{ID: "b1", Text: "🕵️ Анонимный вопрос", Kind: "next"},
							{ID: "b2", Text: "💬 Написать в поддержку", Kind: "next"},
							{ID: "b3", Text: "🤖 ИИ-Консультант", Kind: "next"},
							{ID: "b5", Text: "🔑 Купить VIP-ключ (99 ⭐)", Kind: "next"},
							{ID: "b4", Text: "📱 Открыть Mini App", Kind: "webapp", URL: miniAppURL},
						},
					},
				},
				{
					ID:       "n_anon",
					Type:     "anon_hub",
					Position: store.Position{X: 760, Y: 20},
					Data: store.FlowNodeData{
						Label:            "Анонимные вопросы + Деанон",
						RevealPriceStars: 49,
						WelcomeAnonText:  "🕵️ <b>Анонимные сообщения</b>\n\nНапишите любой вопрос или признание прямо сейчас — получатель увидит только текст!\n\n🔗 Ваша личная ссылка для историй:\n<code>{anon_link}</code>",
						IntroText:        "🕵️ <b>Анонимные сообщения</b>\n\nНапишите любой вопрос или признание прямо сейчас — получатель увидит только текст!\n\n🔗 Ваша личная ссылка для историй:\n<code>{anon_link}</code>",
					},
				},
				{
					ID:       "n_support_in",
					Type:     "input",
					Position: store.Position{X: 760, Y: 190},
					Data: store.FlowNodeData{
						Label:          "Приём тикета поддержки",
						PromptText:     "💬 <b>Чат поддержки</b>\n\nОпишите ваш вопрос одним сообщением — оператор получит уведомление и ответит прямо здесь в боте:",
						Variable:       "support_msg",
						InputKind:      "text",
						ForwardToOwner: true,
						AsTicket:       true,
					},
				},
				{
					ID:       "n_support_done",
					Type:     "message",
					Position: store.Position{X: 1120, Y: 190},
					Data: store.FlowNodeData{
						Label: "Тикет создан",
						Text:  "✅ <b>Ваше обращение отправлено!</b>\nМы уже получили сообщение и ответим вам в ближайшее время.",
						Buttons: []store.FlowButton{
							{ID: "b_back", Text: "⬅️ Вернуться в меню", Kind: "next"},
						},
					},
				},
				{
					ID:       "n_ai",
					Type:     "ai",
					Position: store.Position{X: 760, Y: 370},
					Data: store.FlowNodeData{
						Label:        "ИИ-Консультант 24/7",
						SystemPrompt: "Ты дружелюбный ИИ-консультант сервиса Drendor и онлайн-магазина. Отвечай кратко, по делу, на русском языке.",
						KnowledgeBase: "Тарифы: Бесплатный пробный период 7 дней без рекламы, далее Pro 299 ₽/мес (или 150 Stars), MiniApp Pro 490 ₽/мес (с поддоменом *.drendor.com), Max 790 ₽/мес (все функции + бесплатный деанон).\nДоставка и заказы: цифровая автовыдача мгновенно 24/7 после оплаты через Telegram Stars.\nПоддержка: круглосуточно через кнопку «Написать в поддержку».\nВозврат: гарантируем возврат в течение 14 дней при технических неполадках.",
						ModelHint:     "gpt-4o-mini",
					},
				},
				{
					ID:       "n_vip_pay",
					Type:     "payment",
					Position: store.Position{X: 760, Y: 550},
					Data: store.FlowNodeData{
						Label:        "Оплата VIP-ключа",
						ProductTitle: "VIP Лицензия Drendor Club",
						ProductDesc:  "Персональный ключ доступа + 50 бонусных баллов и реферальный статус",
						StarsAmount:  99,
						RubAmount:    199,
					},
				},
				{
					ID:       "n_vip_deliv",
					Type:     "delivery",
					Position: store.Position{X: 1120, Y: 520},
					Data: store.FlowNodeData{
						Label:        "Автовыдача ключей",
						DeliveryMode: "stock_list",
						StockItems: []string{
							"DRN-VIP-2026-ALPHA-901",
							"DRN-VIP-2026-BETA-902",
							"DRN-VIP-2026-GAMMA-903",
							"DRN-VIP-2026-DELTA-904",
							"DRN-VIP-2026-OMEGA-905",
						},
						DeliveryText: "🎁 <b>Спасибо за покупку, {first_name}!</b>\n\nВаш индивидуальный VIP-ключ:\n<code>{item}</code>",
					},
				},
				{
					ID:       "n_vip_crm",
					Type:     "tag_crm",
					Position: store.Position{X: 1460, Y: 520},
					Data: store.FlowNodeData{
						Label:            "Тег VIP + Рефералка",
						AddTag:           "vip",
						PointsDelta:      50,
						SendReferralCard: true,
					},
				},
			},
			Edges: []store.FlowEdge{
				edge("e_start", "n_start", "out", "n_welcome", "#e11d48", "Старт", true),
				edge("e_b1", "n_welcome", "btn:b1", "n_anon", "#ec4899", "Анонимка", false),
				edge("e_b2", "n_welcome", "btn:b2", "n_support_in", "#0ea5e9", "Тикет", false),
				edge("e_sup_out", "n_support_in", "out", "n_support_done", "#10b981", "Отправлено", false),
				edge("e_sup_back", "n_support_done", "btn:b_back", "n_welcome", "#64748b", "Меню", false),
				edge("e_b3", "n_welcome", "btn:b3", "n_ai", "#6366f1", "ИИ 24/7", false),
				edge("e_b5", "n_welcome", "btn:b5", "n_vip_pay", "#f59e0b", "Оплата 99 ⭐", true),
				edge("e_pay_paid", "n_vip_pay", "paid", "n_vip_deliv", "#10b981", "Оплачено ✓", true),
				edge("e_pay_cancel", "n_vip_pay", "cancel", "n_welcome", "#ef4444", "Отмена", false),
				edge("e_deliv_crm", "n_vip_deliv", "out", "n_vip_crm", "#a855f7", "+50 баллов", false),
			},
		},
	}
}

func AnonQuestionsPreset() store.Preset {
	return store.Preset{
		ID:           "anon_questions",
		Name:         "🕵️ Анонимные вопросы + Деанон",
		Badge:        "ВИРАЛЬНЫЙ • STARS",
		Icon:         "🕵️",
		Category:     "viral",
		Description:  "Персональные ссылки ?start=u_ID для Telegram Stories и канала. Получатели отвечают в 1 клик и раскрывают отправителя за 49 Telegram Stars (50% revshare владельцу Pro-бота!).",
		MonetizeHint: "До 50% дохода в Stars с каждого раскрытия отправителя",
		DefaultFlow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{
					ID:       "n_start",
					Type:     "start",
					Position: store.Position{X: 80, Y: 180},
					Data: store.FlowNodeData{
						Label:   "Старт / Личная ссылка",
						Trigger: "/start",
					},
				},
				{
					ID:       "n_anon_hub",
					Type:     "anon_hub",
					Position: store.Position{X: 400, Y: 160},
					Data: store.FlowNodeData{
						Label:            "Модуль анонимных вопросов",
						RevealPriceStars: 49,
						WelcomeAnonText:  "<tg-emoji emoji-id=\"5368324170671202286\">🔥</tg-emoji> <b>Анонимные вопросы!</b>\n\nНапишите анонимное сообщение прямо сейчас — автор не будет показан.\n\n🔗 <b>Ваша личная ссылка для канала и Stories:</b>\n<code>{anon_link}</code>",
						IntroText:        "<tg-emoji emoji-id=\"5368324170671202286\">🔥</tg-emoji> <b>Анонимные вопросы!</b>\n\nНапишите анонимное сообщение прямо сейчас — автор не будет показан.\n\n🔗 <b>Ваша личная ссылка для канала и Stories:</b>\n<code>{anon_link}</code>",
					},
				},
			},
			Edges: []store.FlowEdge{
				edge("e1", "n_start", "out", "n_anon_hub", "#ec4899", "Вход", true),
			},
		},
	}
}

func SupportChatPreset() store.Preset {
	return store.Preset{
		ID:           "support_chat",
		Name:         "💬 Чат поддержки + Лид-Анкета",
		Badge:        "БИЗНЕС • CRM",
		Icon:         "💬",
		Category:     "business",
		Description:  "Принимает обращения и контакты клиентов, включает живой статус «печатает...», присваивает тикет #ID и уведомляет команду в Telegram.",
		MonetizeHint: "Идеально для магазинов, блогеров, SaaS и закрытых клубов",
		DefaultFlow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{
					ID:       "n_start",
					Type:     "start",
					Position: store.Position{X: 60, Y: 180},
					Data: store.FlowNodeData{
						Label:   "Старт",
						Trigger: "/start",
					},
				},
				{
					ID:       "n_greet",
					Type:     "message",
					Position: store.Position{X: 340, Y: 160},
					Data: store.FlowNodeData{
						Label: "Приветствие поддержки",
						Text:  "👋 <b>Здравствуйте, {first_name}!</b>\n\nВы в официальной службе заботы. Выберите тему обращения:",
						Buttons: []store.FlowButton{
							{ID: "b_ask", Text: "✉️ Задать вопрос оператору", Kind: "next"},
							{ID: "b_faq", Text: "📌 Частые вопросы (FAQ)", Kind: "next"},
						},
					},
				},
				{
					ID:       "n_ticket_input",
					Type:     "input",
					Position: store.Position{X: 680, Y: 90},
					Data: store.FlowNodeData{
						Label:          "Ввод сообщения",
						PromptText:     "✍️ Напишите ваш вопрос одним сообщением (можно приложить номер заказа):",
						Variable:       "ticket_text",
						InputKind:      "text",
						ForwardToOwner: true,
						AsTicket:       true,
					},
				},
				{
					ID:       "n_typing",
					Type:     "delay",
					Position: store.Position{X: 1000, Y: 90},
					Data: store.FlowNodeData{
						Label:        "Пауза + Печатает",
						DelaySeconds: 1,
						ShowTyping:   true,
					},
				},
				{
					ID:       "n_ticket_sent",
					Type:     "message",
					Position: store.Position{X: 1300, Y: 90},
					Data: store.FlowNodeData{
						Label: "Подтверждение",
						Text:  "✅ <b>Тикет зарегистрирован!</b>\nОператор ответит вам прямо в этом чате.",
						Buttons: []store.FlowButton{
							{ID: "b_home", Text: "⬅️ В начало", Kind: "next"},
						},
					},
				},
				{
					ID:       "n_faq",
					Type:     "message",
					Position: store.Position{X: 680, Y: 300},
					Data: store.FlowNodeData{
						Label: "Ответы FAQ",
						Text:  "📌 <b>Частые вопросы:</b>\n\n• <b>График работы:</b> ежедневно с 09:00 до 22:00 МСК\n• <b>Среднее время ответа:</b> 5–10 минут\n• <b>Срочный вопрос:</b> нажмите кнопку ниже",
						Buttons: []store.FlowButton{
							{ID: "b_to_op", Text: "✉️ Связаться с оператором", Kind: "next"},
						},
					},
				},
			},
			Edges: []store.FlowEdge{
				edge("e1", "n_start", "out", "n_greet", "#e11d48", "Старт", true),
				edge("e2", "n_greet", "btn:b_ask", "n_ticket_input", "#0ea5e9", "Вопрос", false),
				edge("e3", "n_ticket_input", "out", "n_typing", "#0ea5e9", "Принято", true),
				edge("e3b", "n_typing", "out", "n_ticket_sent", "#10b981", "Ответ", false),
				edge("e4", "n_ticket_sent", "btn:b_home", "n_greet", "#64748b", "Назад", false),
				edge("e5", "n_greet", "btn:b_faq", "n_faq", "#6366f1", "FAQ", false),
				edge("e6", "n_faq", "btn:b_to_op", "n_ticket_input", "#0ea5e9", "Оператор", false),
			},
		},
	}
}

func AIAgentPreset() store.Preset {
	return store.Preset{
		ID:           "ai_agent",
		Name:         "🤖 ИИ-Агент / Консультант",
		Badge:        "AI • 50 ОТВЕТОВ FREE",
		Icon:         "🤖",
		Category:     "ai",
		Description:  "Умный продавец и консультант по вашей базе знаний. Мгновенно отвечает клиентам по прайсу, услугам и условиям доставки 24/7.",
		MonetizeHint: "Экономит до 80% времени менеджера и закрывает сделки ночью",
		DefaultFlow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{
					ID:       "n_start",
					Type:     "start",
					Position: store.Position{X: 60, Y: 180},
					Data: store.FlowNodeData{
						Label:   "Старт",
						Trigger: "/start",
					},
				},
				{
					ID:       "n_intro",
					Type:     "message",
					Position: store.Position{X: 340, Y: 160},
					Data: store.FlowNodeData{
						Label: "Приветствие ИИ",
						Text:  "🤖 <b>Привет, {first_name}! Я ваш ИИ-ассистент.</b>\n\nСпросите меня о ценах, сроках, услугах или подборе тарифа:",
						Buttons: []store.FlowButton{
							{ID: "b_start_ai", Text: "✨ Начать диалог с ИИ", Kind: "next"},
						},
					},
				},
				{
					ID:       "n_ai_core",
					Type:     "ai",
					Position: store.Position{X: 680, Y: 160},
					Data: store.FlowNodeData{
						Label:         "Ядро ИИ + База знаний",
						SystemPrompt:  "Ты вежливый эксперт-консультант компании. Отвечай чётко по базе знаний, помогай выбрать услугу и предлагай оформить заказ.",
						KnowledgeBase: "Услуги и цены: Базовый пакет — 1 990 ₽, Продвинутый пакет — 4 990 ₽, VIP под ключ — 14 900 ₽.\nСроки выполнения: от 24 часов.\nОплата: карты РФ, СБП, Telegram Stars.\nГарантия: бесплатные правки в течение 7 дней.",
						ModelHint:     "gpt-4o-mini",
					},
				},
			},
			Edges: []store.FlowEdge{
				edge("e1", "n_start", "out", "n_intro", "#6366f1", "Старт", true),
				edge("e2", "n_intro", "btn:b_start_ai", "n_ai_core", "#10b981", "Диалог", true),
			},
		},
	}
}

func SubFunnelPreset() store.Preset {
	return store.Preset{
		ID:           "sub_funnel",
		Name:         "🎁 Воронка за подписку + Рефералка",
		Badge:        "ЛИД-МАГНИТ • РОСТ",
		Icon:         "🎁",
		Category:     "growth",
		Description:  "Проверяет подписку на ваш Telegram-канал, выдаёт закрытый промокод, присваивает CRM-тег и запускает реферальное приглашение друзей.",
		MonetizeHint: "Снижает цену подписчика из Reels/Shorts/TikTok в 3 раза",
		DefaultFlow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{
					ID:       "n_start",
					Type:     "start",
					Position: store.Position{X: 60, Y: 200},
					Data: store.FlowNodeData{
						Label:   "Старт по ссылке",
						Trigger: "/start",
					},
				},
				{
					ID:       "n_check_sub",
					Type:     "condition",
					Position: store.Position{X: 340, Y: 180},
					Data: store.FlowNodeData{
						Label:           "Проверка подписки",
						Check:           "sub_channel",
						ChannelUsername: "@drendor_news",
					},
				},
				{
					ID:       "n_reward",
					Type:     "delivery",
					Position: store.Position{X: 700, Y: 60},
					Data: store.FlowNodeData{
						Label:        "Выдача бонуса (YES)",
						DeliveryMode: "reusable",
						StockItems:   []string{"DRENDOR2026"},
						DeliveryText: "🎉 <b>Спасибо за подписку, {first_name}!</b>\n\nВаш секретный промокод: <code>{item}</code>\n📥 Ссылка на материалы: <a href=\"https://drendor.com\">Открыть гайд</a>",
					},
				},
				{
					ID:       "n_sub_crm",
					Type:     "tag_crm",
					Position: store.Position{X: 1060, Y: 60},
					Data: store.FlowNodeData{
						Label:            "Тег подписчика + Рефералка",
						AddTag:           "подписчик",
						PointsDelta:      20,
						SendReferralCard: true,
					},
				},
				{
					ID:       "n_ask_sub",
					Type:     "message",
					Position: store.Position{X: 700, Y: 300},
					Data: store.FlowNodeData{
						Label: "Просьба подписаться (NO)",
						Text:  "🔒 <b>Чтобы забрать подарок, подпишитесь на наш канал!</b>\n\nПосле подписки нажмите кнопку «Проверить подписку» ниже:",
						Buttons: []store.FlowButton{
							{ID: "b_chan", Text: "📢 Подписаться на канал", Kind: "url", URL: "https://t.me/drendor_news"},
							{ID: "b_recheck", Text: "🔄 Проверить подписку", Kind: "next"},
						},
					},
				},
			},
			Edges: []store.FlowEdge{
				edge("e1", "n_start", "out", "n_check_sub", "#6366f1", "Проверка", true),
				edge("e_yes", "n_check_sub", "yes", "n_reward", "#10b981", "Подписан ✓", true),
				edge("e_crm", "n_reward", "out", "n_sub_crm", "#a855f7", "+20 баллов", false),
				edge("e_no", "n_check_sub", "no", "n_ask_sub", "#ef4444", "Нет подписки", false),
				edge("e_loop", "n_ask_sub", "btn:b_recheck", "n_check_sub", "#0ea5e9", "Повтор", false),
			},
		},
	}
}

func MiniShopPreset(miniAppURL string) store.Preset {
	return store.Preset{
		ID:           "mini_shop",
		Name:         "🛍 Автомагазин Ключей + Рулетка + Mini App",
		Badge:        "АВТОВЫДАЧА • STARS",
		Icon:         "🛍",
		Category:     "commerce",
		Description:  "Магазин цифровых ключей и подписок: нативная оплата Stars, поштучная автовыдача со склада (stock_list), рулетка скидок и витрина Mini App.",
		MonetizeHint: "Автопродажи ключей 24/7 без менеджеров и комиссий",
		DefaultFlow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{
					ID:       "n_start",
					Type:     "start",
					Position: store.Position{X: 60, Y: 200},
					Data: store.FlowNodeData{
						Label:   "Старт магазина",
						Trigger: "/start",
					},
				},
				{
					ID:       "n_catalog",
					Type:     "message",
					Position: store.Position{X: 340, Y: 160},
					Data: store.FlowNodeData{
						Label: "Витрина магазина",
						Text:  "🛍 <b>Добро пожаловать в автомагазин, {first_name}!</b>\n\nОплачивайте цифровые ключи через Telegram Stars с мгновенной автовыдачей или испытайте удачу в рулетке:",
						Buttons: []store.FlowButton{
							{ID: "b_tma", Text: "📱 Открыть каталог Mini App", Kind: "webapp", URL: miniAppURL},
							{ID: "b_buy_key", Text: "🔑 Купить ключ на 30 дней (99 ⭐)", Kind: "next"},
							{ID: "b_roulette", Text: "🎰 Рулетка скидок (40%)", Kind: "next"},
							{ID: "b_sup", Text: "💬 Поддержка по заказу", Kind: "next"},
						},
					},
				},
				{
					ID:       "n_pay_key",
					Type:     "payment",
					Position: store.Position{X: 720, Y: 30},
					Data: store.FlowNodeData{
						Label:        "Счёт 99 Stars",
						ProductTitle: "Премиум Ключ на 30 дней",
						ProductDesc:  "Автоматическая выдача уникального кода сразу после оплаты",
						StarsAmount:  99,
						RubAmount:    199,
					},
				},
				{
					ID:       "n_key_deliv",
					Type:     "delivery",
					Position: store.Position{X: 1100, Y: 30},
					Data: store.FlowNodeData{
						Label:        "Склад ключей (Auto-Delivery)",
						DeliveryMode: "stock_list",
						StockItems: []string{
							"SHOP-KEY-8810-PRO",
							"SHOP-KEY-8811-PRO",
							"SHOP-KEY-8812-PRO",
							"SHOP-KEY-8813-PRO",
							"SHOP-KEY-8814-PRO",
						},
						DeliveryText: "✅ <b>Оплата получена! Ваш уникальный ключ:</b>\n<code>{item}</code>",
					},
				},
				{
					ID:       "n_spin",
					Type:     "random",
					Position: store.Position{X: 720, Y: 220},
					Data: store.FlowNodeData{
						Label:         "Рулетка (шанс 40%)",
						ChancePercent: 40,
					},
				},
				{
					ID:       "n_spin_win",
					Type:     "delivery",
					Position: store.Position{X: 1100, Y: 190},
					Data: store.FlowNodeData{
						Label:        "Призовой купон",
						DeliveryMode: "reusable",
						StockItems:   []string{"SALE-40-STARS"},
						DeliveryText: "🎉 <b>Поздравляем! Вы выиграли купон -40%:</b> <code>{item}</code>",
					},
				},
				{
					ID:       "n_spin_lose",
					Type:     "message",
					Position: store.Position{X: 1100, Y: 320},
					Data: store.FlowNodeData{
						Label: "Не повезло",
						Text:  "🎲 В этот раз без купона, но в каталоге действуют спеццены!",
						Buttons: []store.FlowButton{
							{ID: "b_back_cat", Text: "🛍 В витрину", Kind: "next"},
						},
					},
				},
				{
					ID:       "n_shop_sup",
					Type:     "input",
					Position: store.Position{X: 720, Y: 420},
					Data: store.FlowNodeData{
						Label:          "Вопрос менеджеру",
						PromptText:     "💬 Напишите вопрос по товару или заказу — менеджер ответит вам в боте:",
						Variable:       "order_question",
						ForwardToOwner: true,
						AsTicket:       true,
					},
				},
			},
			Edges: []store.FlowEdge{
				edge("e1", "n_start", "out", "n_catalog", "#e11d48", "Старт", true),
				edge("e_buy", "n_catalog", "btn:b_buy_key", "n_pay_key", "#e11d48", "99 ⭐", true),
				edge("e_paid", "n_pay_key", "paid", "n_key_deliv", "#10b981", "Оплачено", true),
				edge("e_cancel", "n_pay_key", "cancel", "n_catalog", "#ef4444", "Отмена", false),
				edge("e_spin", "n_catalog", "btn:b_roulette", "n_spin", "#f59e0b", "Шанс 40%", false),
				edge("e_win", "n_spin", "win", "n_spin_win", "#10b981", "Приз!", true),
				edge("e_lose", "n_spin", "lose", "n_spin_lose", "#64748b", "Мимо", false),
				edge("e_back", "n_spin_lose", "btn:b_back_cat", "n_catalog", "#64748b", "Назад", false),
				edge("e_sup", "n_catalog", "btn:b_sup", "n_shop_sup", "#0ea5e9", "Поддержка", false),
			},
		},
	}
}

func ChannelSuggestPreset() store.Preset {
	return store.Preset{
		ID:           "channel_suggest",
		Name:         "📢 Предложка канала + БД постов",
		Badge:        "КАНАЛЫ • МОДЕРАЦИЯ + БД",
		Icon:         "📢",
		Category:     "channels",
		Description:  "Принимает новости, мемы и объявления от подписчиков, сохраняет в собственную таблицу БД submissions и отправляет админу с кнопками «В канал с автором / Анонимно / Отклонить»!",
		MonetizeHint: "Автоматизирует контент канала 24/7 + платные рекламные посты",
		DefaultFlow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{
					ID:       "n_start",
					Type:     "start",
					Position: store.Position{X: 60, Y: 200},
					Data: store.FlowNodeData{
						Label:   "Старт / ?start=suggest",
						Trigger: "/start",
					},
				},
				{
					ID:       "n_menu",
					Type:     "message",
					Position: store.Position{X: 340, Y: 170},
					Data: store.FlowNodeData{
						Label:    "Меню предложки канала",
						Text:     "<tg-emoji emoji-id=\"5368324170671202286\">🔥</tg-emoji> <b>Привет, {first_name}!</b>\n\nПришлите интересную новость, пост или объявление для публикации в нашем канале, или посмотрите ленту базы данных:",
						EffectID: "5104841245755180586",
						Buttons: []store.FlowButton{
							{ID: "b_suggest", Text: "✍️ Предложить пост в канал", Kind: "next"},
							{ID: "b_list_db", Text: "🗄 Последние заявки из БД", Kind: "next"},
						},
					},
				},
				{
					ID:       "n_ask_post",
					Type:     "input",
					Position: store.Position{X: 700, Y: 60},
					Data: store.FlowNodeData{
						Label:      "Приём текста / новости",
						PromptText: "✍️ <b>Напишите текст поста одним сообщением:</b>\nМодератор сможет опубликовать его с вашим именем или полностью анонимно!",
						Variable:   "post_text",
						InputKind:  "text",
					},
				},
				{
					ID:       "n_save_db",
					Type:     "db_action",
					Position: store.Position{X: 1060, Y: 60},
					Data: store.FlowNodeData{
						Label:        "Запись в БД submissions",
						DBTable:      "submissions",
						DBOp:         "insert",
						DBFieldKey:   "text",
						DBFieldValue: "{user_answer}",
						ResultVar:    "saved_post",
					},
				},
				{
					ID:       "n_mod_chan",
					Type:     "channel_post",
					Position: store.Position{X: 1420, Y: 60},
					Data: store.FlowNodeData{
						Label:             "Модерация в @drendor_news",
						ChannelTarget:     "@drendor_news",
						PostMode:          "moderation",
						PostTemplate:      "📢 <b>Предложка подписчиков:</b>\n\n{user_answer}\n\n👤 Автор: {first_name} (@{username})",
						AnonTemplate:      "📢 <b>Анонимный пост от подписчика:</b>\n\n{user_answer}",
						ChannelButtonText: "✍️ Предложить новость",
					},
				},
				{
					ID:       "n_done",
					Type:     "message",
					Position: store.Position{X: 1780, Y: 60},
					Data: store.FlowNodeData{
						Label: "Ответ пользователю",
						Text:  "✅ <b>Ваш пост сохранён в БД и отправлен на модерацию!</b>\nМы пришлём уведомление сразу после публикации в канале.",
						Buttons: []store.FlowButton{
							{ID: "b_back_menu", Text: "⬅️ В меню", Kind: "next"},
						},
					},
				},
				{
					ID:       "n_read_db",
					Type:     "db_action",
					Position: store.Position{X: 700, Y: 300},
					Data: store.FlowNodeData{
						Label:      "Чтение БД submissions",
						DBTable:    "submissions",
						DBOp:       "find_latest",
						OnlyMyRows: false,
						ResultVar:  "db_result",
					},
				},
				{
					ID:       "n_show_db",
					Type:     "message",
					Position: store.Position{X: 1060, Y: 300},
					Data: store.FlowNodeData{
						Label: "Вывод записей БД",
						Text:  "🗄 <b>Последние записи из таблицы submissions:</b>\n\n{db_result}",
						Buttons: []store.FlowButton{
							{ID: "b_db_back", Text: "⬅️ Назад", Kind: "next"},
						},
					},
				},
			},
			Edges: []store.FlowEdge{
				edge("e1", "n_start", "out", "n_menu", "#e11d48", "Старт", true),
				edge("e2", "n_menu", "btn:b_suggest", "n_ask_post", "#e11d48", "Предложить", true),
				edge("e3", "n_ask_post", "out", "n_save_db", "#0ea5e9", "В БД", true),
				edge("e4", "n_save_db", "out", "n_mod_chan", "#10b981", "На модерацию", true),
				edge("e5", "n_mod_chan", "out", "n_done", "#10b981", "Готово", false),
				edge("e6", "n_done", "btn:b_back_menu", "n_menu", "#64748b", "Меню", false),
				edge("e7", "n_menu", "btn:b_list_db", "n_read_db", "#6366f1", "Запрос БД", false),
				edge("e8", "n_read_db", "out", "n_show_db", "#10b981", "Найдено", false),
				edge("e8_empty", "n_read_db", "empty", "n_show_db", "#64748b", "Пусто", false),
				edge("e9", "n_show_db", "btn:b_db_back", "n_menu", "#64748b", "Меню", false),
			},
		},
	}
}
