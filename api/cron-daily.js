// Vercel Cron: daily tarot card email for subscribers.
// Schedule (see vercel.json): "0 0 * * *" UTC = 08:00 Beijing time.
//
// Flow:
//   1. Verify CRON_SECRET (Vercel sends `Authorization: Bearer <CRON_SECRET>`).
//   2. Read all subscribers from Supabase (PostgREST) when configured.
//   3. Pick ONE card of the day — deterministic by UTC date, so every
//      subscriber gets the same daily card (seeded from the date string).
//   4. Send via Resend when RESEND_API_KEY + RESEND_FROM are configured,
//      per-subscriber language (zh / en). Without Resend: log only, no error.

const MAJOR_ARCANA = [
  { n: 0, en: "The Fool", zh: "愚者", up: "新的开始、冒险、天真、自发性", rev: "鲁莽、犹豫、错失机会", upEn: "New beginnings, adventure, innocence, spontaneity", revEn: "Recklessness, hesitation, missed chances" },
  { n: 1, en: "The Magician", zh: "魔术师", up: "意志力、创造力、行动力、资源", rev: "操纵、欺骗、犹豫不决", upEn: "Willpower, creativity, action, resourcefulness", revEn: "Manipulation, deception, indecision" },
  { n: 2, en: "The High Priestess", zh: "女祭司", up: "直觉、神秘、内在智慧、静观", rev: "压抑直觉、表浅、忽视内心", upEn: "Intuition, mystery, inner wisdom, stillness", revEn: "Suppressed intuition, superficiality, ignoring your inner voice" },
  { n: 3, en: "The Empress", zh: "女皇", up: "丰盛、母性、自然、感官之美", rev: "创造力受阻、依赖、忽视自我", upEn: "Abundance, nurturing, nature, sensual beauty", revEn: "Blocked creativity, dependence, self-neglect" },
  { n: 4, en: "The Emperor", zh: "皇帝", up: "权威、结构、掌控、父亲形象", rev: "专制、僵化、失控", upEn: "Authority, structure, control, stability", revEn: "Domination, rigidity, loss of control" },
  { n: 5, en: "The Hierophant", zh: "教皇", up: "传统、信仰、师者、精神指引", rev: "教条、反叛、非常规", upEn: "Tradition, faith, mentorship, spiritual guidance", revEn: "Dogma, rebellion, unconventional paths" },
  { n: 6, en: "The Lovers", zh: "恋人", up: "爱情、结合、选择、价值观一致", rev: "失衡、错误选择、关系紧张", upEn: "Love, union, choice, shared values", revEn: "Imbalance, wrong choices, strained relationships" },
  { n: 7, en: "The Chariot", zh: "战车", up: "胜利、意志、自律、前进", rev: "失控、方向迷失、急躁", upEn: "Victory, willpower, discipline, momentum", revEn: "Loss of control, lost direction, impatience" },
  { n: 8, en: "Strength", zh: "力量", up: "勇气、耐心、柔克刚、内在力量", rev: "自我怀疑、软弱、情绪失控", upEn: "Courage, patience, gentle strength, resilience", revEn: "Self-doubt, weakness, emotional overwhelm" },
  { n: 9, en: "The Hermit", zh: "隐者", up: "独处、内省、寻找真理、指引", rev: "孤立、迷失、拒绝帮助", upEn: "Solitude, introspection, truth-seeking, guidance", revEn: "Isolation, feeling lost, refusing help" },
  { n: 10, en: "Wheel of Fortune", zh: "命运之轮", up: "转机、命运、循环、好运", rev: "厄运、抗拒改变、循环卡住", upEn: "Turning point, destiny, cycles, good luck", revEn: "Bad luck, resisting change, a stuck cycle" },
  { n: 11, en: "Justice", zh: "正义", up: "公正、真相、因果、责任", rev: "不公、偏见、逃避责任", upEn: "Fairness, truth, cause and effect, accountability", revEn: "Injustice, bias, avoiding responsibility" },
  { n: 12, en: "The Hanged Man", zh: "倒吊人", up: "换位思考、牺牲、等待、新视角", rev: "拖延、无谓牺牲", upEn: "New perspective, surrender, waiting, seeing differently", revEn: "Stalling, needless sacrifice" },
  { n: 13, en: "Death", zh: "死神", up: "结束、蜕变、重生、放下", rev: "抗拒改变、停滞、恐惧", upEn: "Endings, transformation, rebirth, letting go", revEn: "Resisting change, stagnation, fear" },
  { n: 14, en: "Temperance", zh: "节制", up: "平衡、节制、调和、耐心", rev: "失衡、极端、急功近利", upEn: "Balance, moderation, harmony, patience", revEn: "Imbalance, extremes, rushing" },
  { n: 15, en: "The Devil", zh: "恶魔", up: "执念、束缚、欲望、阴影", rev: "解脱、打破束缚、觉醒", upEn: "Attachment, bondage, desire, shadow", revEn: "Release, breaking free, awakening" },
  { n: 16, en: "The Tower", zh: "高塔", up: "剧变、崩塌、真相揭露、重建", rev: "逃避灾难、延迟的剧变", upEn: "Upheaval, collapse, revelation, rebuilding", revEn: "Avoiding disaster, delayed upheaval" },
  { n: 17, en: "The Star", zh: "星星", up: "希望、治愈、灵感、平静", rev: "失望、迷茫、希望渺茫", upEn: "Hope, healing, inspiration, calm", revEn: "Disappointment, feeling lost, fading hope" },
  { n: 18, en: "The Moon", zh: "月亮", up: "幻象、不安、潜意识、迷惑", rev: "拨云见日、真相浮现", upEn: "Illusion, unease, the subconscious, confusion", revEn: "Clarity emerging, truth surfacing" },
  { n: 19, en: "The Sun", zh: "太阳", up: "喜悦、成功、活力、光明", rev: "短暂阴霾、过度乐观", upEn: "Joy, success, vitality, light", revEn: "Temporary clouds, over-optimism" },
  { n: 20, en: "Judgement", zh: "审判", up: "觉醒、召唤、宽恕、重生", rev: "自我怀疑、拒绝召唤", upEn: "Awakening, calling, forgiveness, rebirth", revEn: "Self-doubt, refusing the call" },
  { n: 21, en: "The World", zh: "世界", up: "圆满、完成、整合、庆祝", rev: "未完成、停滞、缺一角", upEn: "Completion, wholeness, integration, celebration", revEn: "Unfinished business, stagnation, something missing" },
];

function pickDailyCard(dateStr) {
  // Deterministic pseudo-random pick seeded by the date: same card all day.
  let hash = 0;
  for (let i = 0; i < dateStr.length; i++) hash = (hash * 31 + dateStr.charCodeAt(i)) >>> 0;
  const card = MAJOR_ARCANA[hash % MAJOR_ARCANA.length];
  const reversed = hash % 5 === 0; // ~20% reversed days
  return { card, reversed };
}

function buildEmail(sub, dateStr, { card, reversed }) {
  const zh = sub.lang === "zh";
  if (zh) {
    const meaning = reversed ? card.rev : card.up;
    return {
      subject: `今日塔罗 · ${card.zh}${reversed ? "（逆位）" : ""} — ${dateStr}`,
      text: `早上好，这是你的每日塔罗（${dateStr}）。\n\n今日牌：${card.zh} ${card.en}${reversed ? "（逆位）" : "（正位）"}\n牌义：${meaning}\n\n愿这张牌陪你看清今天最重要的一件事。\n— Lumina Tarot`,
      html: `<div style="font-family:Georgia,serif;max-width:520px;margin:0 auto;padding:24px;color:#2b2430"><h2 style="margin:0 0 8px">今日塔罗 · ${dateStr}</h2><p style="font-size:20px;margin:16px 0 4px">${card.zh} <span style="color:#8a7a5b">${card.en}</span>${reversed ? "（逆位）" : "（正位）"}</p><p style="line-height:1.7">${meaning}</p><p style="color:#777;margin-top:24px">愿这张牌陪你看清今天最重要的一件事。<br>— Lumina Tarot</p></div>`,
    };
  }
  const meaning = reversed ? card.revEn : card.upEn;
  return {
    subject: `Your Daily Tarot · ${card.en}${reversed ? " (Reversed)" : ""} — ${dateStr}`,
    text: `Good morning — here is your daily tarot for ${dateStr}.\n\nCard of the day: ${card.en}${reversed ? " (Reversed)" : " (Upright)"}\nMeaning: ${meaning}\n\nMay this card help you see the one thing that matters most today.\n— Lumina Tarot`,
    html: `<div style="font-family:Georgia,serif;max-width:520px;margin:0 auto;padding:24px;color:#2b2430"><h2 style="margin:0 0 8px">Your Daily Tarot · ${dateStr}</h2><p style="font-size:20px;margin:16px 0 4px">${card.en}${reversed ? " (Reversed)" : " (Upright)"}</p><p style="line-height:1.7">${meaning}</p><p style="color:#777;margin-top:24px">May this card help you see the one thing that matters most today.<br>— Lumina Tarot</p></div>`,
  };
}

async function fetchSubscribers() {
  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!supabaseUrl || !serviceKey) return null;
  const base = supabaseUrl.replace(/\/+$/, "");
  const r = await fetch(`${base}/rest/v1/subscribers?select=email,lang&order=created_at.asc`, {
    headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}` },
  });
  if (!r.ok) throw new Error(`Supabase read failed ${r.status}: ${(await r.text().catch(() => "")).slice(0, 200)}`);
  return r.json();
}

export default async function handler(req, res) {
  // Vercel Cron invokes with GET; reject anything else.
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });

  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret) {
    const auth = req.headers.authorization || "";
    if (auth !== `Bearer ${cronSecret}`) return res.status(401).json({ error: "unauthorized" });
  } else {
    console.warn("[cron-daily] CRON_SECRET not set — running without auth check (configure it before production use)");
  }

  const dateStr = new Date().toISOString().slice(0, 10);
  const daily = pickDailyCard(dateStr);

  let subscribers;
  try {
    subscribers = await fetchSubscribers();
  } catch (e) {
    console.error(`[cron-daily] ${String(e).slice(0, 300)}`);
    return res.status(500).json({ ok: false, error: "subscriber fetch failed" });
  }

  if (!subscribers) {
    console.log(`[cron-daily] ${dateStr} card=${daily.card.en} reversed=${daily.reversed} — Supabase not configured, log-only, no sends`);
    return res.status(200).json({ ok: true, date: dateStr, card: daily.card.en, reversed: daily.reversed, subscribers: 0, sent: 0, note: "Supabase not configured (log-only)" });
  }

  const resendKey = process.env.RESEND_API_KEY;
  const resendFrom = process.env.RESEND_FROM;
  if (!resendKey || !resendFrom) {
    console.log(`[cron-daily] ${dateStr} card=${daily.card.en} reversed=${daily.reversed} subscribers=${subscribers.length} — Resend not configured, log-only, no sends`);
    return res.status(200).json({ ok: true, date: dateStr, card: daily.card.en, reversed: daily.reversed, subscribers: subscribers.length, sent: 0, note: "Resend not configured (log-only)" });
  }

  let sent = 0;
  let failed = 0;
  for (const sub of subscribers) {
    const mail = buildEmail(sub, dateStr, daily);
    try {
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: resendFrom, to: [sub.email], subject: mail.subject, html: mail.html, text: mail.text }),
      });
      if (r.ok) sent++;
      else {
        failed++;
        console.error(`[cron-daily] Resend failed for ${sub.email}: ${r.status} ${(await r.text().catch(() => "")).slice(0, 200)}`);
      }
    } catch (e) {
      failed++;
      console.error(`[cron-daily] Resend error for ${sub.email}: ${String(e).slice(0, 200)}`);
    }
  }

  console.log(`[cron-daily] ${dateStr} card=${daily.card.en} reversed=${daily.reversed} subscribers=${subscribers.length} sent=${sent} failed=${failed}`);
  return res.status(200).json({ ok: true, date: dateStr, card: daily.card.en, reversed: daily.reversed, subscribers: subscribers.length, sent, failed });
}
