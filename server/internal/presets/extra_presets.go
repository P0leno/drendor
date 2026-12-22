package presets

import "drendor/server/internal/store"

func ExtraPresets(miniAppURL string) []store.Preset {
	return []store.Preset{
		DigitalAutoShopPreset(),
		VPNShopPreset(),
		PaidClubPreset(),
		GiveawayRoulettePreset(),
		ReferralContestPreset(),
		CourseWarmupPreset(),
		ServiceBookingPreset(),
		HRAnketaPreset(),
		ReviewsChannelPreset(),
		ClassifiedsBoardPreset(),
		StreamerDonatesPreset(),
	}
}

func DigitalAutoShopPreset() store.Preset {
	return store.Preset{
		ID:           "digital_autoshop",
		Name:         "🔑 Автошоп ключей и аккаунтов (Склад + БД)",
		Badge:        "ПРОДАЖИ • АВТОВЫДАЧА",
		Icon:         "🔑",
		Category:     "shops",
		Description:  "Полноценный магазин цифровых товаров: витрина подписок и ключей, оплата в Telegram Stars, построчная выдача уникального кода со склада и запись покупки в БД orders.",
		MonetizeHint: "100% автоматические продажи цифровых товаров 24/7 без участия оператора",
		DefaultFlow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{ID: "n_start", Type: "start", Position: store.Position{X: 60, Y: 200}, Data: store.FlowNodeData{Label: "Старт /start", Trigger: "/start"}},
				{
					ID: "n_shop", Type: "message", Position: store.Position{X: 360, Y: 160},
					Data: store.FlowNodeData{
						Label:    "Витрина автошопа",
						Text:     "<tg-emoji emoji-id=\"5370869711888194012\">💎</tg-emoji> <b>Цифровой Автошоп 24/7</b>\n\nПривет, <b>{first_name}</b>! Все ключи выдаются ботом автоматически за 1 секунду после оплаты:",
						EffectID: "5104841245755180586",
						Buttons: []store.FlowButton{
							{ID: "b_item1", Text: "🔑 Ключ Подписка Pro (99 ⭐)", Kind: "next"},
							{ID: "b_orders", Text: "🗄 Мои покупки из БД", Kind: "next"},
							{ID: "b_ref", Text: "👥 Рефералка (+15 баллов)", Kind: "next"},
						},
					},
				},
				{
					ID: "n_pay", Type: "payment", Position: store.Position{X: 740, Y: 40},
					Data: store.FlowNodeData{
						Label:        "Касса Stars (99 ⭐)",
						ProductTitle: "Лицензионный ключ Pro (30 дней)",
						ProductDesc:  "Мгновенная автовыдача уникального ключа в чат сразу после оплаты",
						StarsAmount:  99,
						RubAmount:    199,
					},
				},
				{
					ID: "n_deliv", Type: "delivery", Position: store.Position{X: 1120, Y: 40},
					Data: store.FlowNodeData{
						Label:        "Склад ключей",
						DeliveryMode: "stock_list",
						StockItems:   []string{"PRO-2026-KEY-8821", "PRO-2026-KEY-4490", "PRO-2026-KEY-7712", "PRO-2026-KEY-1934", "PRO-2026-KEY-5508"},
						DeliveryText: "🎉 <b>Оплата успешно получена!</b>\n\nВаш персональный ключ активации:\n<code>{item}</code>\n\nСохраните его — пересылка защищена.",
					},
				},
				{
					ID: "n_db_order", Type: "db_action", Position: store.Position{X: 1480, Y: 40},
					Data: store.FlowNodeData{
						Label:        "Запись в БД orders",
						DBTable:      "orders",
						DBOp:         "insert",
						DBFieldKey:   "product",
						DBFieldValue: "Ключ Pro 99⭐ ({first_name})",
					},
				},
				{
					ID: "n_my_orders", Type: "db_action", Position: store.Position{X: 740, Y: 240},
					Data: store.FlowNodeData{
						Label:      "Чтение заказов юзера",
						DBTable:    "orders",
						DBOp:       "find_latest",
						OnlyMyRows: true,
						ResultVar:  "db_result",
					},
				},
				{
					ID: "n_show_orders", Type: "message", Position: store.Position{X: 1120, Y: 240},
					Data: store.FlowNodeData{
						Label: "История покупок",
						Text:  "🗄 <b>Ваши заказы в базе:</b>\n\n{db_result}",
						Buttons: []store.FlowButton{
							{ID: "b_back", Text: "⬅️ В каталог", Kind: "next"},
						},
					},
				},
				{
					ID: "n_crm", Type: "tag_crm", Position: store.Position{X: 740, Y: 430},
					Data: store.FlowNodeData{
						Label:            "Реферальная ссылка",
						AddTag:           "partner",
						PointsDelta:      15,
						SendReferralCard: true,
					},
				},
			},
			Edges: []store.FlowEdge{
				edge("e1", "n_start", "out", "n_shop", "#e11d48", "Старт", true),
				edge("e2", "n_shop", "btn:b_item1", "n_pay", "#f59e0b", "Купить", true),
				edge("e3", "n_pay", "paid", "n_deliv", "#10b981", "Оплачено", true),
				edge("e4", "n_pay", "cancel", "n_shop", "#ef4444", "Отмена", false),
				edge("e5", "n_deliv", "out", "n_db_order", "#0ea5e9", "Чек в БД", false),
				edge("e6", "n_shop", "btn:b_orders", "n_my_orders", "#6366f1", "Запрос БД", false),
				edge("e7", "n_my_orders", "out", "n_show_orders", "#10b981", "Найдено", false),
				edge("e8", "n_my_orders", "empty", "n_show_orders", "#64748b", "Пусто", false),
				edge("e9", "n_show_orders", "btn:b_back", "n_shop", "#64748b", "Назад", false),
				edge("e10", "n_shop", "btn:b_ref", "n_crm", "#a855f7", "Рефка", false),
			},
		},
	}
}

func VPNShopPreset() store.Preset {
	return store.Preset{
		ID:           "vpn_shop",
		Name:         "🛡 VPN-Сервис: Пробный ключ за подписку + Тарифы",
		Badge:        "VPN • VLESS / STARS",
		Icon:         "🛡",
		Category:     "shops",
		Description:  "Выдаёт пробный VPN-ключ на 3 дня за подписку на канал, продаёт безлимитные ключи за Stars со склада и отвечает на вопросы по настройке iOS/Android через ИИ.",
		MonetizeHint: "Высокий LTV на ежемесячном продлении подписок",
		DefaultFlow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{ID: "n_start", Type: "start", Position: store.Position{X: 60, Y: 200}, Data: store.FlowNodeData{Label: "Старт /start", Trigger: "/start"}},
				{
					ID: "n_menu", Type: "message", Position: store.Position{X: 360, Y: 170},
					Data: store.FlowNodeData{
						Label: "Главное меню VPN",
						Text:  "🛡 <b>Быстрый VPN без ограничений (10 Гбит/с)</b>\n\nПривет, <b>{first_name}</b>! Поддержка YouTube 4K, Instagram и игр с низким пингом:",
						Buttons: []store.FlowButton{
							{ID: "b_trial", Text: "🎁 Тест 3 дня бесплатно", Kind: "next"},
							{ID: "b_buy", Text: "⚡ Купить 30 дней (75 ⭐)", Kind: "next"},
							{ID: "b_help", Text: "🤖 Помощь с установкой", Kind: "next"},
						},
					},
				},
				{
					ID: "n_sub", Type: "condition", Position: store.Position{X: 740, Y: 30},
					Data: store.FlowNodeData{Label: "Подписка на @drendor_news", Check: "sub_channel", ChannelUsername: "@drendor_news"},
				},
				{
					ID: "n_trial_key", Type: "delivery", Position: store.Position{X: 1120, Y: 10},
					Data: store.FlowNodeData{
						Label:        "Выдача триал VLESS",
						DeliveryMode: "reusable",
						DeliveryText: "✅ <b>Подписка подтверждена!</b>\n\nВаш тестовый ключ VLESS (скопируйте в Streisand / Hiddify):\n<code>vless://trial-2026@nl.drendor-vpn.example:443#DrendorTrial</code>",
					},
				},
				{
					ID: "n_sub_ask", Type: "message", Position: store.Position{X: 1120, Y: 170},
					Data: store.FlowNodeData{
						Label: "Просьба подписаться",
						Text:  "🔒 Для получения бесплатного теста на 3 дня подпишитесь на наш новостной канал <b>@drendor_news</b>:",
						Buttons: []store.FlowButton{
							{ID: "b_chan", Text: "📢 Открыть канал", Kind: "url", URL: "https://t.me/drendor_news"},
							{ID: "b_recheck", Text: "🔄 Проверить подписку", Kind: "next"},
						},
					},
				},
				{
					ID: "n_pay", Type: "payment", Position: store.Position{X: 740, Y: 260},
					Data: store.FlowNodeData{
						Label:        "Оплата 30 дней VPN",
						ProductTitle: "Безлимитный VPN Ключ (30 дней · до 5 устройств)",
						ProductDesc:  "Локации: Нидерланды, Германия, США, Финляндия",
						StarsAmount:  75,
						RubAmount:    149,
					},
				},
				{
					ID: "n_vip_key", Type: "delivery", Position: store.Position{X: 1120, Y: 320},
					Data: store.FlowNodeData{
						Label:        "Выдача личного VLESS",
						DeliveryMode: "stock_list",
						StockItems:   []string{"vless://vip-001@de.vpn.example:443#VIP1", "vless://vip-002@de.vpn.example:443#VIP2", "vless://vip-003@de.vpn.example:443#VIP3"},
						DeliveryText: "🚀 <b>Ваш персональный VPN-ключ на 30 дней готов:</b>\n\n<code>{item}</code>",
					},
				},
				{
					ID: "n_ai", Type: "ai", Position: store.Position{X: 740, Y: 460},
					Data: store.FlowNodeData{
						Label:         "ИИ-Техподдержка VPN",
						SystemPrompt:  "Помогай пользователям подключить VLESS ключ на iPhone (Streisand/V2Box), Android (Hiddify/v2rayNG) и ПК.",
						KnowledgeBase: "На iOS скачайте Hiddify или Streisand из App Store, скопируйте ключ vless:// и нажмите + -> Из буфера обмена.",
					},
				},
			},
			Edges: []store.FlowEdge{
				edge("e1", "n_start", "out", "n_menu", "#e11d48", "Старт", true),
				edge("e2", "n_menu", "btn:b_trial", "n_sub", "#0ea5e9", "Триал", false),
				edge("e3", "n_sub", "yes", "n_trial_key", "#10b981", "Подписан", true),
				edge("e4", "n_sub", "no", "n_sub_ask", "#ef4444", "Нет подписки", false),
				edge("e5", "n_sub_ask", "btn:b_recheck", "n_sub", "#0ea5e9", "Проверка", false),
				edge("e6", "n_menu", "btn:b_buy", "n_pay", "#f59e0b", "75 ⭐", true),
				edge("e7", "n_pay", "paid", "n_vip_key", "#10b981", "Оплачено", true),
				edge("e8", "n_menu", "btn:b_help", "n_ai", "#6366f1", "Инструкция", false),
			},
		},
	}
}

func PaidClubPreset() store.Preset {
	return store.Preset{
		ID:           "paid_club",
		Name:         "💎 Платный приватный канал / Закрытый клуб",
		Badge:        "КАНАЛЫ • ПЛАТНЫЙ ДОСТУП",
		Icon:         "💎",
		Category:     "channels",
		Description:  "Продаёт доступ в закрытый Telegram-канал или чат за Stars: презентация преимуществ, приём оплаты, выдача защищённой от пересылки ссылки и присвоение тега резидента.",
		MonetizeHint: "Регулярный доход с закрытого комьюнити, сигналов или эксклюзивного контента",
		DefaultFlow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{ID: "n_start", Type: "start", Position: store.Position{X: 60, Y: 180}, Data: store.FlowNodeData{Label: "Старт /start", Trigger: "/start"}},
				{
					ID: "n_pitch", Type: "message", Position: store.Position{X: 360, Y: 150},
					Data: store.FlowNodeData{
						Label:    "Презентация закрытого клуба",
						Text:     "💎 <b>Закрытый VIP-Клуб</b>\n\nЧто внутри:\n• Ежедневные разборы и инсайды\n• Прямой нетворкинг и закрытый чат\n• Доступ к базе шаблонов",
						EffectID: "5046509860389126442",
						Buttons: []store.FlowButton{
							{ID: "b_join", Text: "🔓 Вступить в клуб (199 ⭐)", Kind: "next"},
							{ID: "b_faq", Text: "🤖 Задать вопрос о клубе", Kind: "next"},
						},
					},
				},
				{
					ID: "n_pay", Type: "payment", Position: store.Position{X: 740, Y: 80},
					Data: store.FlowNodeData{
						Label:        "Оплата доступа 199 ⭐",
						ProductTitle: "Резидентство в VIP-Клубе (30 дней)",
						ProductDesc:  "Доступ к приватному каналу и чату участников",
						StarsAmount:  199,
						RubAmount:    390,
					},
				},
				{
					ID: "n_tag", Type: "tag_crm", Position: store.Position{X: 1100, Y: 80},
					Data: store.FlowNodeData{Label: "CRM-тег Resident", AddTag: "resident", PointsDelta: 100},
				},
				{
					ID: "n_invite", Type: "message", Position: store.Position{X: 1440, Y: 80},
					Data: store.FlowNodeData{
						Label:          "Выдача приватного инвайта",
						Text:           "🎉 <b>Добро пожаловать в клуб, {first_name}!</b>\n\nВаша персональная ссылка (пересылка сообщения заблокирована):\nhttps://t.me/+DrendorPrivateClubInvite",
						ProtectContent: true,
					},
				},
				{
					ID: "n_ai", Type: "ai", Position: store.Position{X: 740, Y: 300},
					Data: store.FlowNodeData{
						Label:         "Консультант по клубу",
						SystemPrompt:  "Рассказывай о ценности закрытого клуба и помогай с оплатой доступа.",
						KnowledgeBase: "Подписка стоит 199 Stars в месяц, доступ открывается сразу после оплаты.",
					},
				},
			},
			Edges: []store.FlowEdge{
				edge("e1", "n_start", "out", "n_pitch", "#e11d48", "Старт", true),
				edge("e2", "n_pitch", "btn:b_join", "n_pay", "#f59e0b", "Вступить", true),
				edge("e3", "n_pay", "paid", "n_tag", "#10b981", "Оплачено", true),
				edge("e4", "n_tag", "out", "n_invite", "#10b981", "Инвайт", false),
				edge("e5", "n_pitch", "btn:b_faq", "n_ai", "#6366f1", "Вопросы", false),
			},
		},
	}
}

func GiveawayRoulettePreset() store.Preset {
	return store.Preset{
		ID:           "giveaway_roulette",
		Name:         "🎲 Рулетка призов за подписку + Рефералка",
		Badge:        "ВИРАЛЬНОСТЬ • РУЛЕТКА %",
		Icon:         "🎲",
		Category:     "funnels",
		Description:  "Проверяет подписку на спонсорский канал, крутит рулетку с настраиваемым шансом выигрыша, выдаёт промокоды победителям и мотивирует звать друзей.",
		MonetizeHint: "Взрывной набор дешёвых подписчиков за счёт азарта и рефералок",
		DefaultFlow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{ID: "n_start", Type: "start", Position: store.Position{X: 60, Y: 200}, Data: store.FlowNodeData{Label: "Старт /start", Trigger: "/start"}},
				{
					ID: "n_welcome", Type: "message", Position: store.Position{X: 350, Y: 180},
					Data: store.FlowNodeData{
						Label: "Старт розыгрыша",
						Text:  "🎲 <b>Колесо Фортуны!</b>\n\nИспытай удачу и выиграй секретный промокод или Telegram Stars бесплатно:",
						Buttons: []store.FlowButton{
							{ID: "b_spin", Text: "🎰 Крутить рулетку!", Kind: "next"},
						},
					},
				},
				{
					ID: "n_sub", Type: "condition", Position: store.Position{X: 700, Y: 180},
					Data: store.FlowNodeData{Label: "Проверка подписки", Check: "sub_channel", ChannelUsername: "@drendor_news"},
				},
				{
					ID: "n_roll", Type: "random", Position: store.Position{X: 1060, Y: 90},
					Data: store.FlowNodeData{Label: "Шанс приза 35%", ChancePercent: 35},
				},
				{
					ID: "n_win", Type: "delivery", Position: store.Position{X: 1420, Y: 20},
					Data: store.FlowNodeData{
						Label:        "Выдача приза",
						DeliveryMode: "stock_list",
						StockItems:   []string{"WIN-GIFT-500", "WIN-GIFT-777", "WIN-GIFT-999"},
						DeliveryText: "🎉 <b>ДЖЕКПОТ! Вы выиграли главный приз!</b>\nВаш промокод: <code>{item}</code>",
					},
				},
				{
					ID: "n_lose", Type: "tag_crm", Position: store.Position{X: 1420, Y: 190},
					Data: store.FlowNodeData{
						Label:            "Утешительные баллы + Рефка",
						AddTag:           "player",
						PointsDelta:      10,
						SendReferralCard: true,
					},
				},
				{
					ID: "n_need_sub", Type: "message", Position: store.Position{X: 1060, Y: 310},
					Data: store.FlowNodeData{
						Label: "Подпишитесь для прокрута",
						Text:  "📢 Чтобы крутить рулетку, подпишитесь на канал организатора <b>@drendor_news</b>:",
						Buttons: []store.FlowButton{
							{ID: "b_url", Text: "📢 Подписаться", Kind: "url", URL: "https://t.me/drendor_news"},
							{ID: "b_check", Text: "✅ Я подписался — крутить!", Kind: "next"},
						},
					},
				},
			},
			Edges: []store.FlowEdge{
				edge("e1", "n_start", "out", "n_welcome", "#e11d48", "Старт", true),
				edge("e2", "n_welcome", "btn:b_spin", "n_sub", "#f59e0b", "Прокрут", true),
				edge("e3", "n_sub", "yes", "n_roll", "#10b981", "Подписан", true),
				edge("e4", "n_sub", "no", "n_need_sub", "#ef4444", "Нет", false),
				edge("e5", "n_need_sub", "btn:b_check", "n_sub", "#0ea5e9", "Повтор", false),
				edge("e6", "n_roll", "win", "n_win", "#10b981", "35% Победа", true),
				edge("e7", "n_roll", "lose", "n_lose", "#64748b", "65% Реф-бонус", false),
			},
		},
	}
}

func ReferralContestPreset() store.Preset {
	return store.Preset{
		ID:           "referral_contest",
		Name:         "👥 Реферальный бот «Пригласи 3 друзей → Приз»",
		Badge:        "РОСТ • MIN REFERRALS",
		Icon:         "👥",
		Category:     "funnels",
		Description:  "Автоматически считает приглашённых друзей по реферальной ссылке ?start=ref_id и открывает секретную награду только тем, кто привёл нужное число рефералов.",
		MonetizeHint: "Органический вирусный рост базы бота вообще без бюджета на рекламу",
		DefaultFlow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{ID: "n_start", Type: "start", Position: store.Position{X: 60, Y: 180}, Data: store.FlowNodeData{Label: "Старт / ?start=ref_...", Trigger: "/start"}},
				{
					ID: "n_menu", Type: "message", Position: store.Position{X: 360, Y: 150},
					Data: store.FlowNodeData{
						Label: "Личный кабинет реферала",
						Text:  "👥 <b>Привет, {first_name}!</b>\n\nПриглашено друзей: <b>{referrals} из 3</b>\nТвои бонусные баллы: <b>{points}</b>\n\nПригласи 3 друзей и забери VIP-пак бесплатно!",
						Buttons: []store.FlowButton{
							{ID: "b_link", Text: "🔗 Получить мою реф-ссылку", Kind: "next"},
							{ID: "b_claim", Text: "🎁 Забрать награду (от 3 друзей)", Kind: "next"},
						},
					},
				},
				{
					ID: "n_ref_card", Type: "tag_crm", Position: store.Position{X: 740, Y: 60},
					Data: store.FlowNodeData{Label: "Выдача реф-карточки", AddTag: "referrer", SendReferralCard: true},
				},
				{
					ID: "n_check_refs", Type: "condition", Position: store.Position{X: 740, Y: 250},
					Data: store.FlowNodeData{Label: "Рефералов >= 3?", Check: "min_referrals", MinReferrals: 3},
				},
				{
					ID: "n_reward", Type: "delivery", Position: store.Position{X: 1120, Y: 180},
					Data: store.FlowNodeData{
						Label:        "Выдача приза за друзей",
						DeliveryMode: "reusable",
						DeliveryText: "🏆 <b>Условие выполнено!</b>\nДержи обещанный VIP-бонус: <code>https://drendor.com/vip-pack</code>",
					},
				},
				{
					ID: "n_not_yet", Type: "message", Position: store.Position{X: 1120, Y: 340},
					Data: store.FlowNodeData{
						Label: "Пока мало рефералов",
						Text:  "⏳ У вас пока <b>{referrals}</b> приглашённых друзей (нужно минимум 3).\nОтправьте вашу реф-ссылку друзьям и нажмите кнопку снова!",
						Buttons: []store.FlowButton{
							{ID: "b_back", Text: "⬅️ Назад", Kind: "next"},
						},
					},
				},
			},
			Edges: []store.FlowEdge{
				edge("e1", "n_start", "out", "n_menu", "#e11d48", "Старт", true),
				edge("e2", "n_menu", "btn:b_link", "n_ref_card", "#0ea5e9", "Ссылка", false),
				edge("e3", "n_menu", "btn:b_claim", "n_check_refs", "#f59e0b", "Проверка", true),
				edge("e4", "n_check_refs", "yes", "n_reward", "#10b981", ">= 3 друзей", true),
				edge("e5", "n_check_refs", "no", "n_not_yet", "#ef4444", "< 3 друзей", false),
				edge("e6", "n_not_yet", "btn:b_back", "n_menu", "#64748b", "Назад", false),
			},
		},
	}
}

func CourseWarmupPreset() store.Preset {
	return store.Preset{
		ID:           "course_warmup",
		Name:         "🎓 Автоворонка онлайн-курса с таймером дожима",
		Badge:        "ИНФОБИЗ • ТАЙМЕР + ОПЛАТА",
		Icon:         "🎓",
		Category:     "funnels",
		Description:  "Выдаёт бесплатный вводный урок, включает живую паузу с индикатором «печатает...», отправляет спецпредложение со скидкой и принимает оплату курса.",
		MonetizeHint: "Автоматический прогрев холодного трафика в покупку без отдела продаж",
		DefaultFlow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{ID: "n_start", Type: "start", Position: store.Position{X: 60, Y: 190}, Data: store.FlowNodeData{Label: "Старт воронки", Trigger: "/start"}},
				{
					ID: "n_lesson", Type: "message", Position: store.Position{X: 350, Y: 160},
					Data: store.FlowNodeData{
						Label: "Бесплатный урок №1",
						Text:  "🎓 <b>Привет, {first_name}!</b>\n\nВот обещанный урок «Как запустить прибыльного бота за вечер»:\n👉 https://drendor.com\n\nНажми кнопку ниже, когда посмотришь:",
						Buttons: []store.FlowButton{
							{ID: "b_watched", Text: "🔥 Урок посмотрел, что дальше?", Kind: "next"},
						},
					},
				},
				{
					ID: "n_delay", Type: "delay", Position: store.Position{X: 720, Y: 160},
					Data: store.FlowNodeData{Label: "Пауза прогрева (4 сек)", DelaySeconds: 4, ShowTyping: true},
				},
				{
					ID: "n_offer", Type: "message", Position: store.Position{X: 1060, Y: 150},
					Data: store.FlowNodeData{
						Label: "Оффер со скидкой -50%",
						Text:  "⚡ <b>Спецпредложение на 24 часа!</b>\nЗабери полный практикум + 18 шаблонов со скидкой 50% прямо сейчас:",
						Buttons: []store.FlowButton{
							{ID: "b_buy", Text: "💳 Оплатить практикум (149 ⭐)", Kind: "next"},
						},
					},
				},
				{
					ID: "n_pay", Type: "payment", Position: store.Position{X: 1420, Y: 150},
					Data: store.FlowNodeData{
						Label:        "Касса курса 149 ⭐",
						ProductTitle: "Полный практикум + Закрытый чат",
						ProductDesc:  "Мгновенный доступ ко всем материалам",
						StarsAmount:  149,
						RubAmount:    299,
					},
				},
				{
					ID: "n_access", Type: "delivery", Position: store.Position{X: 1780, Y: 150},
					Data: store.FlowNodeData{
						Label:        "Выдача доступа к курсу",
						DeliveryMode: "reusable",
						DeliveryText: "🎉 <b>Поздравляем! Доступ к полному курсу открыт:</b>\n<code>https://t.me/+CourseStudentAccess</code>",
					},
				},
			},
			Edges: []store.FlowEdge{
				edge("e1", "n_start", "out", "n_lesson", "#e11d48", "Старт", true),
				edge("e2", "n_lesson", "btn:b_watched", "n_delay", "#f59e0b", "Прогрев", true),
				edge("e3", "n_delay", "out", "n_offer", "#a855f7", "Оффер", true),
				edge("e4", "n_offer", "btn:b_buy", "n_pay", "#10b981", "Покупка", true),
				edge("e5", "n_pay", "paid", "n_access", "#10b981", "Оплачено", true),
			},
		},
	}
}

func ServiceBookingPreset() store.Preset {
	return store.Preset{
		ID:           "service_booking",
		Name:         "📅 Онлайн-запись на услуги / Салон / Консультации",
		Badge:        "УСЛУГИ • АНКЕТА + БД",
		Icon:         "📅",
		Category:     "services",
		Description:  "Знакомит клиента с прайсом, собирает желаемое время и телефон, сохраняет запись в таблицу БД bookings и мгновенно присылает карточку лида мастеру в ЛС.",
		MonetizeHint: "Круглосуточная запись клиентов без потери заявок в переписках",
		DefaultFlow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{ID: "n_start", Type: "start", Position: store.Position{X: 60, Y: 180}, Data: store.FlowNodeData{Label: "Старт /start", Trigger: "/start"}},
				{
					ID: "n_menu", Type: "message", Position: store.Position{X: 350, Y: 150},
					Data: store.FlowNodeData{
						Label: "Выбор услуги и прайс",
						Text:  "📅 <b>Онлайн-запись к специалисту</b>\n\nПривет, <b>{first_name}</b>! Выберите услугу или задайте вопрос:",
						Buttons: []store.FlowButton{
							{ID: "b_book", Text: "✍️ Записаться на удобное время", Kind: "next"},
							{ID: "b_my", Text: "🗄 Мои записи", Kind: "next"},
						},
					},
				},
				{
					ID: "n_ask", Type: "input", Position: store.Position{X: 720, Y: 60},
					Data: store.FlowNodeData{
						Label:      "Сбор даты и контакта",
						PromptText: "✍️ <b>Напишите услугу, желаемую дату/время и ваш телефон:</b>\n(например: Консультация, завтра в 18:00, +7999...)",
						Variable:   "booking_info",
						InputKind:  "text",
					},
				},
				{
					ID: "n_db", Type: "db_action", Position: store.Position{X: 1080, Y: 60},
					Data: store.FlowNodeData{
						Label:        "Сохранение в БД bookings",
						DBTable:      "bookings",
						DBOp:         "insert",
						DBFieldKey:   "slot",
						DBFieldValue: "{user_answer}",
					},
				},
				{
					ID: "n_lead", Type: "webhook", Position: store.Position{X: 1440, Y: 60},
					Data: store.FlowNodeData{
						Label:        "Уведомление мастеру в ЛС",
						NotifyOwner:  true,
						NoteTemplate: "📅 Новая запись!\nКлиент: {first_name} (@{username})\nДетали: {user_answer}",
					},
				},
				{
					ID: "n_ok", Type: "message", Position: store.Position{X: 1780, Y: 60},
					Data: store.FlowNodeData{
						Label: "Подтверждение клиенту",
						Text:  "✅ <b>Вы успешно записаны!</b>\nВаша заявка сохранена, администратор свяжется для подтверждения.",
					},
				},
				{
					ID: "n_read", Type: "db_action", Position: store.Position{X: 720, Y: 280},
					Data: store.FlowNodeData{Label: "Чтение записей клиента", DBTable: "bookings", DBOp: "find_latest", OnlyMyRows: true, ResultVar: "db_result"},
				},
				{
					ID: "n_show", Type: "message", Position: store.Position{X: 1080, Y: 280},
					Data: store.FlowNodeData{Label: "Показ записей", Text: "📅 <b>Ваши заявки:</b>\n\n{db_result}"},
				},
			},
			Edges: []store.FlowEdge{
				edge("e1", "n_start", "out", "n_menu", "#e11d48", "Старт", true),
				edge("e2", "n_menu", "btn:b_book", "n_ask", "#e11d48", "Запись", true),
				edge("e3", "n_ask", "out", "n_db", "#0ea5e9", "В БД", true),
				edge("e4", "n_db", "out", "n_lead", "#f59e0b", "Алерт", false),
				edge("e5", "n_lead", "out", "n_ok", "#10b981", "Готово", false),
				edge("e6", "n_menu", "btn:b_my", "n_read", "#6366f1", "Мои слоты", false),
				edge("e7", "n_read", "out", "n_show", "#10b981", "Найдено", false),
				edge("e8", "n_read", "empty", "n_show", "#64748b", "Пусто", false),
			},
		},
	}
}

func HRAnketaPreset() store.Preset {
	return store.Preset{
		ID:           "hr_anketa",
		Name:         "📋 HR-Анкета набора в команду / Сбор заявок",
		Badge:        "HR & ЛИДЫ • АНКЕТА В БД",
		Icon:         "📋",
		Category:     "services",
		Description:  "Проводит кандидата или лида по вопросам анкеты, складывает ответы в таблицу БД candidates с выгрузкой в CSV и мгновенно шлёт анкету руководителю.",
		MonetizeHint: "Автоматический отбор кандидатов и квалификация B2B-заявок",
		DefaultFlow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{ID: "n_start", Type: "start", Position: store.Position{X: 60, Y: 180}, Data: store.FlowNodeData{Label: "Старт анкеты", Trigger: "/start"}},
				{
					ID: "n_intro", Type: "message", Position: store.Position{X: 350, Y: 160},
					Data: store.FlowNodeData{
						Label: "Описание вакансий",
						Text:  "📋 <b>Набор в команду открыт!</b>\n\nЗаполните короткую анкету за 1 минуту — мы рассмотрим отклик сегодня:",
						Buttons: []store.FlowButton{
							{ID: "b_apply", Text: "🚀 Заполнить анкету", Kind: "next"},
						},
					},
				},
				{
					ID: "n_q1", Type: "input", Position: store.Position{X: 700, Y: 160},
					Data: store.FlowNodeData{
						Label:      "Опыт и портфолио",
						PromptText: "1️⃣ Расскажите коротко о вашем опыте, навыках и прикрепите ссылку на портфолио:",
						Variable:   "resume",
					},
				},
				{
					ID: "n_save", Type: "db_action", Position: store.Position{X: 1060, Y: 160},
					Data: store.FlowNodeData{Label: "Запись в БД candidates", DBTable: "candidates", DBOp: "insert", DBFieldKey: "resume", DBFieldValue: "{user_answer}"},
				},
				{
					ID: "n_hr", Type: "webhook", Position: store.Position{X: 1420, Y: 160},
					Data: store.FlowNodeData{Label: "Отправка HR в ЛС", NotifyOwner: true, NoteTemplate: "📋 Новая HR-анкета от {first_name} (@{username}):\n\n{user_answer}"},
				},
				{
					ID: "n_thanks", Type: "message", Position: store.Position{X: 1760, Y: 160},
					Data: store.FlowNodeData{Label: "Финал анкеты", Text: "🎉 <b>Спасибо, {first_name}!</b> Анкета сохранена в базу и передана HR-команде."},
				},
			},
			Edges: []store.FlowEdge{
				edge("e1", "n_start", "out", "n_intro", "#e11d48", "Старт", true),
				edge("e2", "n_intro", "btn:b_apply", "n_q1", "#e11d48", "Отклик", true),
				edge("e3", "n_q1", "out", "n_save", "#0ea5e9", "В БД", true),
				edge("e4", "n_save", "out", "n_hr", "#f59e0b", "HR алерт", false),
				edge("e5", "n_hr", "out", "n_thanks", "#10b981", "Готово", false),
			},
		},
	}
}

func ReviewsChannelPreset() store.Preset {
	return store.Preset{
		ID:           "reviews_channel",
		Name:         "⭐ Книга отзывов + Публикация в @канал",
		Badge:        "ОТЗЫВЫ • БД + КАНАЛ",
		Icon:         "⭐",
		Category:     "channels",
		Description:  "Собирает отзывы покупателей, сохраняет в базу данных reviews, начисляет бонусные баллы за отзыв и выводит проверенные отзывы прямо в ваш Telegram-канал!",
		MonetizeHint: "Социальное доказательство повышает конверсию продаж на +35%",
		DefaultFlow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{ID: "n_start", Type: "start", Position: store.Position{X: 60, Y: 180}, Data: store.FlowNodeData{Label: "Старт /start", Trigger: "/start"}},
				{
					ID: "n_menu", Type: "message", Position: store.Position{X: 350, Y: 150},
					Data: store.FlowNodeData{
						Label: "Меню книги отзывов",
						Text:  "⭐ <b>Книга отзывов и репутации</b>\n\nОставьте честный отзыв и получите <b>+25 бонусных баллов</b>, или почитайте отзывы клиентов:",
						Buttons: []store.FlowButton{
							{ID: "b_write", Text: "✍️ Оставить отзыв (+25 баллов)", Kind: "next"},
							{ID: "b_read", Text: "📖 Читать свежие отзывы", Kind: "next"},
						},
					},
				},
				{
					ID: "n_in", Type: "input", Position: store.Position{X: 720, Y: 50},
					Data: store.FlowNodeData{Label: "Текст отзыва", PromptText: "⭐ Напишите ваш отзыв о покупке или сервисе одним сообщением:", Variable: "review_text"},
				},
				{
					ID: "n_db", Type: "db_action", Position: store.Position{X: 1080, Y: 50},
					Data: store.FlowNodeData{Label: "Сохранение в БД reviews", DBTable: "reviews", DBOp: "insert", DBFieldKey: "review", DBFieldValue: "{user_answer}"},
				},
				{
					ID: "n_chan", Type: "channel_post", Position: store.Position{X: 1440, Y: 50},
					Data: store.FlowNodeData{
						Label:             "Модерация в канал отзывов",
						ChannelTarget:     "@drendor_news",
						PostMode:          "moderation",
						PostTemplate:      "⭐ <b>Новый отзыв клиента!</b>\n\n«{user_answer}»\n\n👤 Покупатель: {first_name} (@{username})",
						AnonTemplate:      "⭐ <b>Новый отзыв покупателя:</b>\n\n«{user_answer}»",
						ChannelButtonText: "✍️ Оставить свой отзыв",
					},
				},
				{
					ID: "n_bonus", Type: "tag_crm", Position: store.Position{X: 1780, Y: 50},
					Data: store.FlowNodeData{Label: "+25 баллов за отзыв", AddTag: "reviewer", PointsDelta: 25},
				},
				{
					ID: "n_list", Type: "db_action", Position: store.Position{X: 720, Y: 280},
					Data: store.FlowNodeData{Label: "Чтение БД reviews", DBTable: "reviews", DBOp: "find_latest", OnlyMyRows: false, ResultVar: "db_result"},
				},
				{
					ID: "n_show", Type: "message", Position: store.Position{X: 1080, Y: 280},
					Data: store.FlowNodeData{Label: "Лента отзывов", Text: "📖 <b>Последние отзывы из базы:</b>\n\n{db_result}"},
				},
			},
			Edges: []store.FlowEdge{
				edge("e1", "n_start", "out", "n_menu", "#e11d48", "Старт", true),
				edge("e2", "n_menu", "btn:b_write", "n_in", "#f59e0b", "Отзыв", true),
				edge("e3", "n_in", "out", "n_db", "#0ea5e9", "В БД", true),
				edge("e4", "n_db", "out", "n_chan", "#10b981", "В канал", true),
				edge("e5", "n_chan", "out", "n_bonus", "#a855f7", "+25 б.", false),
				edge("e6", "n_menu", "btn:b_read", "n_list", "#6366f1", "Лента", false),
				edge("e7", "n_list", "out", "n_show", "#10b981", "Показать", false),
				edge("e8", "n_list", "empty", "n_show", "#64748b", "Пусто", false),
			},
		},
	}
}

func ClassifiedsBoardPreset() store.Preset {
	return store.Preset{
		ID:           "classifieds_board",
		Name:         "📌 Доска объявлений / Барахолка в канал",
		Badge:        "МАРКЕТПЛЕЙС • БД + КАНАЛ",
		Icon:         "📌",
		Category:     "channels",
		Description:  "Принимает бесплатные и платные VIP-объявления от участников, складывает в БД ads и публикует в городской или тематический Telegram-канал.",
		MonetizeHint: "Монетизация на платных VIP-закрепах и срочных объявлениях за Stars",
		DefaultFlow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{ID: "n_start", Type: "start", Position: store.Position{X: 60, Y: 180}, Data: store.FlowNodeData{Label: "Старт /start", Trigger: "/start"}},
				{
					ID: "n_menu", Type: "message", Position: store.Position{X: 350, Y: 150},
					Data: store.FlowNodeData{
						Label: "Меню барахолки",
						Text:  "📌 <b>Доска объявлений канала</b>\n\nРазместите ваше объявление о продаже/покупке или посмотрите свежие лоты:",
						Buttons: []store.FlowButton{
							{ID: "b_free", Text: "📢 Подать объявление (модерация)", Kind: "next"},
							{ID: "b_vip", Text: "🔥 Срочное VIP-объявление (49 ⭐)", Kind: "next"},
							{ID: "b_feed", Text: "🗄 Свежие лоты в БД", Kind: "next"},
						},
					},
				},
				{
					ID: "n_in", Type: "input", Position: store.Position{X: 740, Y: 40},
					Data: store.FlowNodeData{Label: "Текст объявления", PromptText: "✍️ Укажите название товара, описание, цену и контакт для связи:", Variable: "ad_text"},
				},
				{
					ID: "n_db", Type: "db_action", Position: store.Position{X: 1100, Y: 40},
					Data: store.FlowNodeData{Label: "Запись в БД ads", DBTable: "ads", DBOp: "insert", DBFieldKey: "listing", DBFieldValue: "{user_answer}"},
				},
				{
					ID: "n_mod", Type: "channel_post", Position: store.Position{X: 1460, Y: 40},
					Data: store.FlowNodeData{
						Label:             "Публикация в @канал",
						ChannelTarget:     "@drendor_news",
						PostMode:          "moderation",
						PostTemplate:      "📌 <b>Новое объявление:</b>\n\n{user_answer}\n\n📩 Продавец: @{username}",
						ChannelButtonText: "➕ Подать объявление",
					},
				},
				{
					ID: "n_vip_pay", Type: "payment", Position: store.Position{X: 740, Y: 220},
					Data: store.FlowNodeData{Label: "Оплата VIP-размещения", ProductTitle: "Срочный VIP-пост на доске", ProductDesc: "Приоритетная публикация без очереди", StarsAmount: 49, RubAmount: 99},
				},
				{
					ID: "n_feed", Type: "db_action", Position: store.Position{X: 740, Y: 400},
					Data: store.FlowNodeData{Label: "Чтение БД ads", DBTable: "ads", DBOp: "find_latest", OnlyMyRows: false, ResultVar: "db_result"},
				},
				{
					ID: "n_feed_msg", Type: "message", Position: store.Position{X: 1100, Y: 400},
					Data: store.FlowNodeData{Label: "Список объявлений", Text: "📌 <b>Свежие объявления из БД:</b>\n\n{db_result}"},
				},
			},
			Edges: []store.FlowEdge{
				edge("e1", "n_start", "out", "n_menu", "#e11d48", "Старт", true),
				edge("e2", "n_menu", "btn:b_free", "n_in", "#0ea5e9", "Обычное", false),
				edge("e3", "n_in", "out", "n_db", "#0ea5e9", "В БД", true),
				edge("e4", "n_db", "out", "n_mod", "#10b981", "В канал", true),
				edge("e5", "n_menu", "btn:b_vip", "n_vip_pay", "#f59e0b", "VIP 49⭐", true),
				edge("e6", "n_vip_pay", "paid", "n_in", "#10b981", "Оплачено", true),
				edge("e7", "n_menu", "btn:b_feed", "n_feed", "#6366f1", "База", false),
				edge("e8", "n_feed", "out", "n_feed_msg", "#10b981", "Найдено", false),
				edge("e9", "n_feed", "empty", "n_feed_msg", "#64748b", "Пусто", false),
			},
		},
	}
}

func StreamerDonatesPreset() store.Preset {
	return store.Preset{
		ID:           "streamer_donates",
		Name:         "☕ Донаты за Stars + Вывод сообщения в @канал",
		Badge:        "КРИЭЙТОРАМ • ДОНАТ В КАНАЛ",
		Icon:         "☕",
		Category:     "shops",
		Description:  "Подписчик пишет сообщение или вопрос блогеру/стримеру, оплачивает донат в Telegram Stars, а бот автоматически публикует красивый пост доната в канал!",
		MonetizeHint: "Мгновенная монетизация аудитории блогеров и авторов каналов без комиссий площадок",
		DefaultFlow: store.FlowGraph{
			Nodes: []store.FlowNode{
				{ID: "n_start", Type: "start", Position: store.Position{X: 60, Y: 180}, Data: store.FlowNodeData{Label: "Старт донатов", Trigger: "/start"}},
				{
					ID: "n_welcome", Type: "message", Position: store.Position{X: 350, Y: 160},
					Data: store.FlowNodeData{
						Label:    "Поддержать автора",
						Text:     "☕ <b>Поддержать автора + Сообщение на стену канала!</b>\n\nНапишите ваше сообщение — сразу после доната оно появится в нашем канале:",
						EffectID: "5159385139981059251",
						Buttons: []store.FlowButton{
							{ID: "b_don", Text: "🔥 Отправить донат-сообщение (50 ⭐)", Kind: "next"},
						},
					},
				},
				{
					ID: "n_msg", Type: "input", Position: store.Position{X: 720, Y: 160},
					Data: store.FlowNodeData{Label: "Текст доната", PromptText: "✍️ Напишите сообщение или вопрос, который увидят все подписчики:", Variable: "donate_msg"},
				},
				{
					ID: "n_pay", Type: "payment", Position: store.Position{X: 1080, Y: 160},
					Data: store.FlowNodeData{Label: "Донат 50 ⭐", ProductTitle: "Донат автору с публикацией", ProductDesc: "Ваше сообщение публикуется в канале!", StarsAmount: 50, RubAmount: 100},
				},
				{
					ID: "n_post", Type: "channel_post", Position: store.Position{X: 1440, Y: 160},
					Data: store.FlowNodeData{
						Label:             "Прямой пост доната в @канал",
						ChannelTarget:     "@drendor_news",
						PostMode:          "direct",
						PostTemplate:      "🔥 <b>Донат 50 ⭐ от {first_name}!</b>\n\n💬 «{user_answer}»",
						ChannelButtonText: "☕ Отправить донат",
					},
				},
				{
					ID: "n_ty", Type: "message", Position: store.Position{X: 1780, Y: 160},
					Data: store.FlowNodeData{Label: "Благодарность", Text: "❤️ <b>Огромное спасибо за поддержку, {first_name}!</b> Ваше сообщение отправлено!"},
				},
			},
			Edges: []store.FlowEdge{
				edge("e1", "n_start", "out", "n_welcome", "#e11d48", "Старт", true),
				edge("e2", "n_welcome", "btn:b_don", "n_msg", "#e11d48", "Текст", true),
				edge("e3", "n_msg", "out", "n_pay", "#f59e0b", "50 ⭐", true),
				edge("e4", "n_pay", "paid", "n_post", "#10b981", "Оплачено", true),
				edge("e5", "n_post", "out", "n_ty", "#ec4899", "Готово", false),
				edge("e6", "n_post", "err", "n_ty", "#64748b", "Сохранено", false),
			},
		},
	}
}
