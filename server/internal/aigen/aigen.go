package aigen

import (
	"context"
	"encoding/json"
	"fmt"
	"regexp"
	"strconv"
	"strings"

	"drendor/server/internal/config"
	"drendor/server/internal/engine"
	"drendor/server/internal/store"
)

const (
	PriceStars = 99
	PriceRub   = 199.0
)

type ArchitectResult struct {
	SuggestedName string                 `json:"suggested_name"`
	Summary       string                 `json:"summary"`
	Flow          store.FlowGraph        `json:"flow"`
	Triggers      []store.KeywordTrigger `json:"triggers"`
}

var (
	reChannel  = regexp.MustCompile(`@([A-Za-z0-9_]{4,32})`)
	reQuoted   = regexp.MustCompile(`(?:«([^»]{2,45})»|"([^"]{2,45})")`)
	reStarsAmt = regexp.MustCompile(`(?i)(\d{1,5})\s*(?:⭐|stars|старс|звезд|звёзд)`)
	reRubAmt   = regexp.MustCompile(`(?i)(\d{2,6})\s*(?:₽|руб)`)
	rePercent  = regexp.MustCompile(`(\d{1,2})\s*%`)
)

// Generate constructs a bespoke 8-11 block FlowGraph, styled smoothstep edges, and KeywordTriggers from a natural-language prompt.
func Generate(ctx context.Context, cfg *config.Config, prompt string, defaultMiniAppURL string) ArchitectResult {
	cleanPrompt := strings.TrimSpace(prompt)
	if cleanPrompt == "" {
		cleanPrompt = "Универсальный бот автопродаж цифровых товаров с проверкой подписки, оплатой Stars, автовыдачей ключей, рефералкой и ИИ-консультантом"
	}

	if cfg != nil && cfg.OpenAIAPIKey != "" && cfg.OpenAIAPIURL != "" {
		if llmRes, err := tryOpenAIArchitect(ctx, cfg, cleanPrompt, defaultMiniAppURL); err == nil && isValidGeneratedGraph(llmRes.Flow) {
			return llmRes
		}
	}

	return buildDeterministicArchitectFlow(cleanPrompt, defaultMiniAppURL)
}

func buildDeterministicArchitectFlow(prompt string, miniAppURL string) ArchitectResult {
	lower := strings.ToLower(prompt)

	// 1. Extract custom parameters from prompt
	brand := extractBrandName(prompt)
	channel := "@drendor_news"
	if m := reChannel.FindStringSubmatch(prompt); len(m) >= 2 {
		channel = "@" + m[1]
	}

	starsPrice := 149
	if m := reStarsAmt.FindStringSubmatch(prompt); len(m) >= 2 {
		if v, err := strconv.Atoi(m[1]); err == nil && v > 0 {
			starsPrice = v
		}
	}
	rubPrice := starsPrice * 2
	if m := reRubAmt.FindStringSubmatch(prompt); len(m) >= 2 {
		if v, err := strconv.Atoi(m[1]); err == nil && v > 0 {
			rubPrice = v
			if !reStarsAmt.MatchString(prompt) {
				starsPrice = maxInt(10, v/2)
			}
		}
	}

	chance := 35
	if m := rePercent.FindStringSubmatch(prompt); len(m) >= 2 {
		if v, err := strconv.Atoi(m[1]); err == nil && v >= 1 && v <= 99 {
			chance = v
		}
	}

	// 2. Detect requested modules & domain flavor
	wantChannelPost := containsAny(lower, "предложк", "пост в канал", "новост", "объявлен", "публикац", "модерац")
	wantCustomDB := containsAny(lower, "база данных", "базу данных", "бд", "таблиц", "реестр", "отзыв") || wantChannelPost
	wantShop := containsAny(lower, "автопродаж", "ключ", "товар", "магазин", "оплат", "stars", "купить", "vpn", "аккаунт", "курс", "гайд", "прайс") || (!wantChannelPost && strings.Contains(lower, "подписк") && !strings.Contains(lower, "подписки на"))
	wantLeadForm := containsAny(lower, "заявк", "брон", "анкет", "телефон", "контакт", "консультац", "услуг", "салон", "клиник", "недвижим", "онлайн-запис", "запись в салон", "запись на") || (!wantCustomDB && strings.Contains(lower, "запис"))
	wantRoulette := containsAny(lower, "рулетк", "розыгрыш", "конкурс", "колесо", "приз", "рандом", "удач", "лотере", "скидк")
	wantRef := containsAny(lower, "реферал", "друз", "партнер", "партнёр", "балл", "лояльн", "приглас")
	wantAnon := containsAny(lower, "аноним", "деанон", "признан", "тайны")
	wantMiniApp := containsAny(lower, "mini app", "miniapp", "мини-апп", "мини апп", "веб-апп", "витрин")
	// Only add mandatory channel gate if user explicitly asks for subscription check ("проверк... подписк", "за подписку", "оп "), not merely mentioning a target channel for posting!
	wantSubGate := containsAny(lower, "проверк", "за подписку", "оп ", "лид-магнит") || (strings.Contains(lower, "подписк") && !wantChannelPost)

	// Ensure rich composition (at least 3 active feature branches so total nodes = 8..11)
	if !wantShop && !wantLeadForm && !wantRoulette && !wantAnon && !wantChannelPost {
		wantShop = true
	}
	if !wantRef && !wantRoulette {
		wantRef = true
	}

	productTitle, productDesc, stockSamples := detectProductProfile(lower, brand)
	if brand == "" {
		brand = suggestBotTitle(lower, wantShop, wantLeadForm, wantRoulette, wantAnon)
	}

	var nodes []store.FlowNode
	var edges []store.FlowEdge
	var summaryParts []string

	// Node 1: Start
	nodes = append(nodes, store.FlowNode{
		ID:       "n_start",
		Type:     "start",
		Position: store.Position{X: 60, Y: 240},
		Data: store.FlowNodeData{
			Label:   "Старт / Вход",
			Trigger: "/start",
		},
	})
	summaryParts = append(summaryParts, "Старт")

	menuX := 380.0
	if wantSubGate {
		menuX = 720.0
		nodes = append(nodes,
			store.FlowNode{
				ID:       "n_sub_check",
				Type:     "condition",
				Position: store.Position{X: 360, Y: 220},
				Data: store.FlowNodeData{
					Label:           "Проверка подписки " + channel,
					Check:           "sub_channel",
					ChannelUsername: channel,
				},
			},
			store.FlowNode{
				ID:       "n_sub_ask",
				Type:     "message",
				Position: store.Position{X: 360, Y: 470},
				Data: store.FlowNodeData{
					Label: "Экран подписки на канал",
					Text:  fmt.Sprintf("🔒 <b>Доступ открывается подписчикам канала %s!</b>\n\nПодпишитесь за 2 секунды и нажмите кнопку проверки ниже:", channel),
					Buttons: []store.FlowButton{
						{ID: "b_sub_url", Text: "📢 Подписаться на " + channel, Kind: "url", URL: "https://t.me/" + strings.TrimPrefix(channel, "@")},
						{ID: "b_sub_recheck", Text: "🔄 Я подписался — проверить", Kind: "next"},
					},
				},
			},
		)
		edges = append(edges,
			styledEdge("e_start_sub", "n_start", "out", "n_sub_check", "#6366f1", "Старт", true),
			styledEdge("e_sub_yes", "n_sub_check", "yes", "n_menu", "#10b981", "Подписан ✓", true),
			styledEdge("e_sub_no", "n_sub_check", "no", "n_sub_ask", "#ef4444", "Нет подписки", false),
			styledEdge("e_sub_loop", "n_sub_ask", "btn:b_sub_recheck", "n_sub_check", "#0ea5e9", "Повтор", false),
		)
		summaryParts = append(summaryParts, "Проверка канала "+channel)
	} else {
		edges = append(edges, styledEdge("e_start_menu", "n_start", "out", "n_menu", "#e11d48", "Запуск", true))
	}

	// Prepare Main Menu buttons dynamically
	var menuButtons []store.FlowButton
	branchX := menuX + 380.0
	leafX := branchX + 380.0
	curY := 30.0

	if wantShop {
		menuButtons = append(menuButtons, store.FlowButton{
			ID:   "b_buy",
			Text: fmt.Sprintf("🛍 %s (%d ⭐)", productTitle, starsPrice),
			Kind: "next",
		})
	}
	if wantChannelPost {
		menuButtons = append(menuButtons, store.FlowButton{
			ID:   "b_chan_sug",
			Text: "📢 Предложить пост в канал",
			Kind: "next",
		})
	}
	if wantCustomDB {
		menuButtons = append(menuButtons, store.FlowButton{
			ID:   "b_db_view",
			Text: "🗄 Записи из БД бота",
			Kind: "next",
		})
	}
	if wantLeadForm {
		menuButtons = append(menuButtons, store.FlowButton{
			ID:   "b_lead",
			Text: "📝 Оставить заявку / Запись",
			Kind: "next",
		})
	}
	if wantRoulette {
		menuButtons = append(menuButtons, store.FlowButton{
			ID:   "b_spin",
			Text: "🎰 Испытать удачу (Приз)",
			Kind: "next",
		})
	}
	if wantAnon {
		menuButtons = append(menuButtons, store.FlowButton{
			ID:   "b_anon",
			Text: "🕵️ Анонимный вопрос",
			Kind: "next",
		})
	}
	if wantRef {
		menuButtons = append(menuButtons, store.FlowButton{
			ID:   "b_ref",
			Text: "🎁 Рефералы и баллы",
			Kind: "next",
		})
	}
	menuButtons = append(menuButtons, store.FlowButton{
		ID:   "b_ai",
		Text: "🤖 ИИ-Консультант 24/7",
		Kind: "next",
	})
	if wantMiniApp || miniAppURL != "" {
		menuButtons = append(menuButtons, store.FlowButton{
			ID:   "b_webapp",
			Text: "📱 Открыть Mini App",
			Kind: "webapp",
			URL:  miniAppURL,
		})
	}

	nodes = append(nodes, store.FlowNode{
		ID:       "n_menu",
		Type:     "message",
		Position: store.Position{X: menuX, Y: 220},
		Data: store.FlowNodeData{
			Label:    "Главное меню: " + brand,
			Text:     fmt.Sprintf("<tg-emoji emoji-id=\"5368324170671202286\">🔥</tg-emoji> <b>Добро пожаловать в %s, {first_name}!</b>\n\n⭐ Ваши бонусные баллы: <b>{points}</b>\nВыберите нужный раздел в меню ниже:", brand),
			EffectID: "5104841245755180586",
			Buttons:  menuButtons,
		},
	})
	summaryParts = append(summaryParts, "Главное меню")

	// Branch A: Native Stars Payment + Auto-Delivery + Stock Empty Alert
	if wantShop {
		payY := curY
		curY += 230

		nodes = append(nodes,
			store.FlowNode{
				ID:       "n_pay",
				Type:     "payment",
				Position: store.Position{X: branchX, Y: payY},
				Data: store.FlowNodeData{
					Label:        "Оплата: " + productTitle,
					ProductTitle: productTitle,
					ProductDesc:  productDesc,
					StarsAmount:  starsPrice,
					RubAmount:    rubPrice,
				},
			},
			store.FlowNode{
				ID:       "n_delivery",
				Type:     "delivery",
				Position: store.Position{X: leafX, Y: payY - 20},
				Data: store.FlowNodeData{
					Label:        "Автовыдача ключей / доступа",
					DeliveryMode: "stock_list",
					StockItems:   stockSamples,
					DeliveryText: fmt.Sprintf("🎉 <b>Оплата прошла успешно, {first_name}!</b>\n\nВаш индивидуальный код для <b>%s</b>:\n<code>{item}</code>\n\nСохраните его — сообщение защищено от пересылки.", productTitle),
				},
			},
			store.FlowNode{
				ID:       "n_stock_alert",
				Type:     "webhook",
				Position: store.Position{X: leafX, Y: payY + 150},
				Data: store.FlowNodeData{
					Label:        "Алерт владельцу (склад 0)",
					NotifyOwner:  true,
					NoteTemplate: "⚠️ Внимание! В боте @{bot_username} закончились коды автовыдачи после оплаты от {first_name} (@{username})!",
				},
			},
		)
		edges = append(edges,
			styledEdge("e_menu_pay", "n_menu", "btn:b_buy", "n_pay", "#e11d48", "Покупка", true),
			styledEdge("e_pay_ok", "n_pay", "paid", "n_delivery", "#10b981", "Оплачено ⭐", true),
			styledEdge("e_pay_cancel", "n_pay", "cancel", "n_menu", "#ef4444", "Отмена", false),
			styledEdge("e_deliv_empty", "n_delivery", "empty", "n_stock_alert", "#f59e0b", "Склад пуст", false),
		)
		summaryParts = append(summaryParts, "Оплата Stars", "Автовыдача кодов")
	}

	// Branch A2: Channel Submission + Custom DB Insert + Moderation
	if wantChannelPost {
		chY := curY
		curY += 210
		nodes = append(nodes,
			store.FlowNode{
				ID:       "n_sug_in",
				Type:     "input",
				Position: store.Position{X: branchX, Y: chY},
				Data: store.FlowNodeData{
					Label:      "Ввод поста подписчика",
					PromptText: "✍️ Отправьте новость, объявление или идею для публикации в канале " + channel + ":",
					Variable:   "suggested_post",
					InputKind:  "text",
				},
			},
			store.FlowNode{
				ID:       "n_sug_db",
				Type:     "db_action",
				Position: store.Position{X: leafX, Y: chY},
				Data: store.FlowNodeData{
					Label:        "Запись в БД submissions",
					DBTable:      "submissions",
					DBOp:         "insert",
					DBFieldKey:   "text",
					DBFieldValue: "{user_answer}",
				},
			},
			store.FlowNode{
				ID:       "n_sug_chan",
				Type:     "channel_post",
				Position: store.Position{X: leafX + 340, Y: chY},
				Data: store.FlowNodeData{
					Label:             "Модерация в " + channel,
					ChannelTarget:     channel,
					PostMode:          "moderation",
					ChannelButtonText: "✍️ Предложить новость",
				},
			},
			store.FlowNode{
				ID:       "n_sug_ok",
				Type:     "message",
				Position: store.Position{X: leafX + 680, Y: chY},
				Data: store.FlowNodeData{
					Label: "Отправлено на модерацию",
					Text:  "✅ <b>Пост сохранён в БД и передан модератору канала!</b>",
					Buttons: []store.FlowButton{
						{ID: "b_sug_home", Text: "⬅️ В меню", Kind: "next"},
					},
				},
			},
		)
		edges = append(edges,
			styledEdge("e_menu_sug", "n_menu", "btn:b_chan_sug", "n_sug_in", "#e11d48", "Предложка", true),
			styledEdge("e_sug_db", "n_sug_in", "out", "n_sug_db", "#0ea5e9", "Запись в БД", true),
			styledEdge("e_db_chan", "n_sug_db", "out", "n_sug_chan", "#10b981", "Модерация", true),
			styledEdge("e_chan_ok", "n_sug_chan", "out", "n_sug_ok", "#10b981", "Готово", false),
			styledEdge("e_sug_back", "n_sug_ok", "btn:b_sug_home", "n_menu", "#64748b", "Меню", false),
		)
		summaryParts = append(summaryParts, "БД + Предложка канала "+channel)
	}

	if wantCustomDB {
		dbY := curY
		curY += 190
		tableName := "submissions"
		if !wantChannelPost {
			tableName = "reviews"
		}
		nodes = append(nodes,
			store.FlowNode{
				ID:       "n_db_read",
				Type:     "db_action",
				Position: store.Position{X: branchX, Y: dbY},
				Data: store.FlowNodeData{
					Label:     "Чтение таблицы " + tableName,
					DBTable:   tableName,
					DBOp:      "find_latest",
					ResultVar: "db_result",
				},
			},
			store.FlowNode{
				ID:       "n_db_out",
				Type:     "message",
				Position: store.Position{X: leafX, Y: dbY},
				Data: store.FlowNodeData{
					Label: "Вывод строк БД",
					Text:  "🗄 <b>Последние записи из таблицы " + tableName + ":</b>\n\n{db_result}",
					Buttons: []store.FlowButton{
						{ID: "b_db_menu", Text: "⬅️ В меню", Kind: "next"},
					},
				},
			},
		)
		edges = append(edges,
			styledEdge("e_menu_db", "n_menu", "btn:b_db_view", "n_db_read", "#6366f1", "Чтение БД", false),
			styledEdge("e_db_show", "n_db_read", "out", "n_db_out", "#10b981", "Строки", false),
			styledEdge("e_db_empty", "n_db_read", "empty", "n_db_out", "#64748b", "Пусто", false),
			styledEdge("e_db_back", "n_db_out", "btn:b_db_menu", "n_menu", "#64748b", "Меню", false),
		)
		summaryParts = append(summaryParts, "Чтение таблицы БД")
	}

	// Branch B: Lead Capture + Typing Delay + Owner Lead Webhook
	if wantLeadForm {
		leadY := curY
		curY += 220

		nodes = append(nodes,
			store.FlowNode{
				ID:       "n_lead_input",
				Type:     "input",
				Position: store.Position{X: branchX, Y: leadY},
				Data: store.FlowNodeData{
					Label:          "Сбор контакта клиента",
					PromptText:     "📱 <b>Оставьте ваш телефон или напишите задачу одним сообщением:</b>\nМенеджер свяжется с вами в течение 5 минут.",
					Variable:       "client_contact",
					InputKind:      "contact",
					ForwardToOwner: true,
					AsTicket:       true,
				},
			},
			store.FlowNode{
				ID:       "n_lead_delay",
				Type:     "delay",
				Position: store.Position{X: leafX, Y: leadY},
				Data: store.FlowNodeData{
					Label:        "Пауза + Печатает...",
					DelaySeconds: 2,
					ShowTyping:   true,
				},
			},
			store.FlowNode{
				ID:       "n_lead_wh",
				Type:     "webhook",
				Position: store.Position{X: leafX + 340, Y: leadY},
				Data: store.FlowNodeData{
					Label:        "Лид-уведомление в CRM",
					NotifyOwner:  true,
					NoteTemplate: fmt.Sprintf("🔥 <b>Новый лид в %s!</b>\nИмя: {first_name} (@{username})\nКонтакт: <code>{client_contact}</code>", brand),
				},
			},
			store.FlowNode{
				ID:       "n_lead_ok",
				Type:     "message",
				Position: store.Position{X: leafX + 680, Y: leadY},
				Data: store.FlowNodeData{
					Label:    "Подтверждение клиенту",
					Text:     fmt.Sprintf("✅ <b>Заявка принята, {first_name}!</b>\nМы получили ваш контакт (<code>{client_contact}</code>) и свяжемся с вами в ближайшее время."),
					EffectID: "5046509860389126442",
					Buttons: []store.FlowButton{
						{ID: "b_lead_home", Text: "⬅️ В главное меню", Kind: "next"},
					},
				},
			},
		)
		edges = append(edges,
			styledEdge("e_menu_lead", "n_menu", "btn:b_lead", "n_lead_input", "#0ea5e9", "Заявка", false),
			styledEdge("e_lead_delay", "n_lead_input", "out", "n_lead_delay", "#0ea5e9", "Контакт получен", true),
			styledEdge("e_delay_wh", "n_lead_delay", "out", "n_lead_wh", "#10b981", "2 сек", false),
			styledEdge("e_wh_ok", "n_lead_wh", "out", "n_lead_ok", "#10b981", "Готово", false),
			styledEdge("e_lead_back", "n_lead_ok", "btn:b_lead_home", "n_menu", "#64748b", "Меню", false),
		)
		summaryParts = append(summaryParts, "Анкета + Таймер + Лид-вебхук")
	}

	// Branch C: Prize Roulette (random -> win promo delivery / lose consolation)
	if wantRoulette && len(nodes) <= 9 {
		spinY := curY
		curY += 220

		nodes = append(nodes,
			store.FlowNode{
				ID:       "n_random",
				Type:     "random",
				Position: store.Position{X: branchX, Y: spinY},
				Data: store.FlowNodeData{
					Label:         fmt.Sprintf("Рулетка удачи (%d%%)", chance),
					ChancePercent: chance,
				},
			},
			store.FlowNode{
				ID:       "n_win_promo",
				Type:     "delivery",
				Position: store.Position{X: leafX, Y: spinY - 40},
				Data: store.FlowNodeData{
					Label:        "Выдача призового промокода",
					DeliveryMode: "reusable",
					StockItems:   []string{"LUCKY-VIP-30"},
					DeliveryText: "🎉 <b>Джекпот, {first_name}! Вы выиграли приз!</b>\nАктивируйте ваш секретный промокод: <code>{item}</code>",
				},
			},
			store.FlowNode{
				ID:       "n_lose_msg",
				Type:     "message",
				Position: store.Position{X: leafX, Y: spinY + 95},
				Data: store.FlowNodeData{
					Label: "Утешительный ответ",
					Text:  "🎲 Чуть-чуть не хватило до главного приза! Пригласите друга в разделе рефералов и попробуйте снова.",
					Buttons: []store.FlowButton{
						{ID: "b_try_back", Text: "⬅️ В главное меню", Kind: "next"},
					},
				},
			},
		)
		edges = append(edges,
			styledEdge("e_menu_spin", "n_menu", "btn:b_spin", "n_random", "#f59e0b", "Рулетка", true),
			styledEdge("e_spin_win", "n_random", "win", "n_win_promo", "#10b981", "Выигрыш 🎉", true),
			styledEdge("e_spin_lose", "n_random", "lose", "n_lose_msg", "#64748b", "Мимо", false),
			styledEdge("e_lose_menu", "n_lose_msg", "btn:b_try_back", "n_menu", "#64748b", "Назад", false),
		)
		summaryParts = append(summaryParts, fmt.Sprintf("Рулетка %d%%", chance))
	}

	// Branch D: Anonymous Questions Hub (if requested)
	if wantAnon && len(nodes) <= 10 {
		anonY := curY
		curY += 180
		nodes = append(nodes, store.FlowNode{
			ID:       "n_anon",
			Type:     "anon_hub",
			Position: store.Position{X: branchX, Y: anonY},
			Data: store.FlowNodeData{
				Label:            "Анонимные вопросы (49 ⭐)",
				RevealPriceStars: 49,
				IntroText:        "🕵️ <b>Анонимные сообщения</b>\nНапишите любой вопрос — автор скрыт!\n\n🔗 Ваша личная ссылка:\n<code>{anon_link}</code>",
			},
		})
		edges = append(edges, styledEdge("e_menu_anon", "n_menu", "btn:b_anon", "n_anon", "#ec4899", "Анонимки", false))
		summaryParts = append(summaryParts, "Анонимки + Деанон")
	}

	// Branch E: CRM Tag + Referral Card
	if wantRef && len(nodes) <= 10 {
		refY := curY
		curY += 180
		nodes = append(nodes, store.FlowNode{
			ID:       "n_crm_ref",
			Type:     "tag_crm",
			Position: store.Position{X: branchX, Y: refY},
			Data: store.FlowNodeData{
				Label:            "CRM Реферальная программа",
				AddTag:           "партнёр",
				PointsDelta:      10,
				SendReferralCard: true,
			},
		})
		edges = append(edges, styledEdge("e_menu_ref", "n_menu", "btn:b_ref", "n_crm_ref", "#a855f7", "Рефералка", false))
		if wantShop {
			edges = append(edges, styledEdge("e_deliv_crm", "n_delivery", "out", "n_crm_ref", "#a855f7", "+Баллы", false))
		}
		summaryParts = append(summaryParts, "CRM + Рефералка")
	}

	// Branch F: AI Consultant 24/7 (always present!)
	aiY := curY
	nodes = append(nodes, store.FlowNode{
		ID:       "n_ai",
		Type:     "ai",
		Position: store.Position{X: branchX, Y: aiY},
		Data: store.FlowNodeData{
			Label:        "ИИ-Консультант: " + brand,
			SystemPrompt: fmt.Sprintf("Ты экспертный ИИ-ассистент проекта «%s». Помогай клиентам с выбором, оплатой и вопросами кратко и дружелюбно.", brand),
			KnowledgeBase: fmt.Sprintf(
				"Проект: %s.\nОсновное предложение: %s — %d ⭐ (или %d ₽), автоматическая выдача сразу после оплаты.\nКанал проекта: %s.\nРеферальная программа: +10 бонусных баллов за каждого приглашённого друга по личной ссылке.\nПоддержка: 24/7 прямо в этом чате.",
				brand, productTitle, starsPrice, rubPrice, channel,
			),
			ModelHint: "gpt-4o-mini",
		},
	})
	edges = append(edges, styledEdge("e_menu_ai", "n_menu", "btn:b_ai", "n_ai", "#6366f1", "ИИ 24/7", false))
	summaryParts = append(summaryParts, "ИИ-консультант")

	// Build tailored KeywordTriggers
	triggers := []store.KeywordTrigger{
		{
			ID:        "tr_1",
			Keyword:   "прайс",
			MatchMode: "contains",
			ReplyText: fmt.Sprintf("💎 <b>%s — актуальная стоимость:</b>\n• %s: <b>%d ⭐</b> (%d ₽)\nНажмите /start для мгновенной покупки!", brand, productTitle, starsPrice, rubPrice),
		},
		{
			ID:           "tr_2",
			Keyword:      "помощь",
			MatchMode:    "contains",
			TargetNodeID: "n_ai",
		},
	}
	if wantShop {
		triggers = append(triggers, store.KeywordTrigger{
			ID:           "tr_3",
			Keyword:      "купить",
			MatchMode:    "contains",
			TargetNodeID: "n_pay",
		})
	} else if wantLeadForm {
		triggers = append(triggers, store.KeywordTrigger{
			ID:           "tr_3",
			Keyword:      "заявка",
			MatchMode:    "contains",
			TargetNodeID: "n_lead_input",
		})
	}
	if wantRef {
		triggers = append(triggers, store.KeywordTrigger{
			ID:           "tr_4",
			Keyword:      "бонус",
			MatchMode:    "contains",
			TargetNodeID: "n_crm_ref",
		})
	}

	summary := fmt.Sprintf("Собран сценарий из %d блоков (%d связей): %s", len(nodes), len(edges), strings.Join(summaryParts, " → "))

	return ArchitectResult{
		SuggestedName: brand,
		Summary:       summary,
		Flow: store.FlowGraph{
			Nodes: nodes,
			Edges: edges,
		},
		Triggers: triggers,
	}
}

func styledEdge(id, source, handle, target, color, label string, animated bool) store.FlowEdge {
	return store.FlowEdge{
		ID:           id,
		Source:       source,
		SourceHandle: handle,
		Target:       target,
		Color:        color,
		PathStyle:    "smoothstep",
		Animated:     animated,
		Label:        label,
		StrokeWidth:  2,
	}
}

func extractBrandName(prompt string) string {
	if m := reQuoted.FindStringSubmatch(prompt); len(m) >= 3 {
		if m[1] != "" {
			return strings.TrimSpace(m[1])
		}
		if m[2] != "" {
			return strings.TrimSpace(m[2])
		}
	}
	return ""
}

func suggestBotTitle(lower string, shop, lead, roulette, anon bool) string {
	switch {
	case strings.Contains(lower, "vpn"):
		return "TurboVPN AutoShop"
	case strings.Contains(lower, "ключ") || strings.Contains(lower, "steam") || strings.Contains(lower, "игр"):
		return "KeyStore 24/7"
	case strings.Contains(lower, "курс") || strings.Contains(lower, "обучен") || strings.Contains(lower, "школ"):
		return "Академия Онлайн"
	case strings.Contains(lower, "салон") || strings.Contains(lower, "запис"):
		return "Онлайн-Запись Pro"
	case roulette:
		return "Колесо Призов & Магазин"
	case anon:
		return "Анонимный Хаб 2.0"
	case lead:
		return "Центр Заявок и Клиентов"
	case shop:
		return "Цифровой Маркет Stars"
	default:
		return "Умный Бизнес-Бот"
	}
}

func detectProductProfile(lower, brand string) (title string, desc string, stock []string) {
	switch {
	case strings.Contains(lower, "vpn"):
		return "VPN Ключ (30 дней • Высокая скорость)",
			"Персональный VLESS/Outline ключ без лимита трафика с мгновенной выдачей",
			[]string{
				"vless://a1b2c3d4-fast-nl-01@nl.vpn.example:443#VIP-1",
				"vless://e5f6g7h8-fast-de-02@de.vpn.example:443#VIP-2",
				"vless://k9l0m1n2-fast-fi-03@fi.vpn.example:443#VIP-3",
				"vless://p3q4r5s6-fast-us-04@us.vpn.example:443#VIP-4",
				"vless://t7u8v9w0-fast-sg-05@sg.vpn.example:443#VIP-5",
			}
	case strings.Contains(lower, "курс") || strings.Contains(lower, "гайд") || strings.Contains(lower, "обучен"):
		return "Доступ к закрытому курсу + База шаблонов",
			"Полный видеокурс, чек-листы и приглашение в приватный чат учеников",
			[]string{
				"INVITE-COURSE-9012-ALPHA",
				"INVITE-COURSE-3456-BETA",
				"INVITE-COURSE-7890-GAMMA",
				"INVITE-COURSE-2345-DELTA",
				"INVITE-COURSE-6789-OMEGA",
			}
	default:
		prefix := "VIP-KEY"
		if brand != "" {
			prefix = "PRO"
		}
		return "Премиум подписка / Цифровой ключ",
			"Автоматическая выдача уникального лицензионного ключа сразу после оплаты в Stars",
			[]string{
				prefix + "-2026-X8K2-9910",
				prefix + "-2026-M4P7-4421",
				prefix + "-2026-Q9R3-7732",
				prefix + "-2026-L2W8-1184",
				prefix + "-2026-Z6N5-5509",
			}
	}
}

func containsAny(haystack string, needles ...string) bool {
	for _, n := range needles {
		if strings.Contains(haystack, n) {
			return true
		}
	}
	return false
}

func maxInt(a, b int) int {
	if a > b {
		return a
	}
	return b
}

// --- Optional OpenAI Structured Architect ---

func tryOpenAIArchitect(ctx context.Context, cfg *config.Config, prompt, miniAppURL string) (ArchitectResult, error) {
	sys := `Ты главный архитектор Telegram-ботов Drendor v3. По описанию пользователя верни СТРОГО валидный JSON объекта ArchitectResult:
{
  "suggested_name": "...",
  "summary": "...",
  "flow": { "nodes": [...], "edges": [...] },
  "triggers": [ { "id": "tr_1", "keyword": "...", "match_mode": "contains", "target_node_id": "..." } ]
}
Допустимые node.type (используй от 8 до 11 блоков): "start", "message", "input", "condition", "delay", "payment", "delivery", "tag_crm", "random", "webhook", "ai", "anon_hub", "db_action", "channel_post".
Каждый edge обязан иметь pathStyle: "smoothstep", color (hex вроде "#e11d48", "#10b981", "#6366f1"), strokeWidth: 2, label.
Располагай блоки слева направо по колонкам x: 60 -> 380 -> 760 -> 1140 с шагом y по 200px без наложений.`

	creds := engine.ResolveUserAICredentials(nil, nil, cfg)
	if !creds.IsRealLLM {
		return ArchitectResult{}, fmt.Errorf("llm not configured")
	}

	raw, err := engine.CallChatCompletion(ctx, creds, []engine.ChatMessage{
		{Role: "system", Content: sys},
		{Role: "user", Content: fmt.Sprintf("Запрос: %s\nMiniApp URL: %s", prompt, miniAppURL)},
	}, 0.4, 2800, true)
	if err != nil {
		return ArchitectResult{}, err
	}

	var out ArchitectResult
	if err := json.Unmarshal([]byte(extractJSONBlock(raw)), &out); err != nil {
		return ArchitectResult{}, err
	}
	normalizeGeneratedFlow(&out.Flow)
	if needsBFSLayout(out.Flow) {
		layoutFlowBFS(&out.Flow)
	}
	return out, nil
}

func isValidGeneratedGraph(fg store.FlowGraph) bool {
	if len(fg.Nodes) < 6 || len(fg.Nodes) > 16 || len(fg.Edges) < 5 {
		return false
	}
	ids := make(map[string]bool, len(fg.Nodes))
	hasStart := false
	for _, n := range fg.Nodes {
		if n.ID == "" || n.Type == "" {
			return false
		}
		if n.Type == "start" {
			hasStart = true
		}
		ids[n.ID] = true
	}
	if !hasStart {
		return false
	}
	for _, e := range fg.Edges {
		if !ids[e.Source] || !ids[e.Target] {
			return false
		}
	}
	return true
}
