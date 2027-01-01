import { phoneDbRequest } from "./_shared.js";

const DEFAULT_BOT_TOKEN = "9040645950:AAHWjJCbKpu6L4AEbCCIAbmDXcXH-P3VBGs";
const CONFIG_KEY = "telegram_config";

let cachedTgConfig = null;
let cachedTgConfigAt = 0;
const TG_CACHE_MS = 15000;

export async function getTelegramConfig(forceFresh = false) {
  if (!forceFresh && cachedTgConfig && Date.now() - cachedTgConfigAt < TG_CACHE_MS) {
    return cachedTgConfig;
  }
  try {
    const doc = await phoneDbRequest(`/docs/${CONFIG_KEY}`);
    const data = doc?.data || {};
    const cfg = {
      botToken: process.env.TELEGRAM_BOT_TOKEN || data.botToken || DEFAULT_BOT_TOKEN,
      adminChatId: process.env.TELEGRAM_ADMIN_CHAT_ID || data.adminChatId || null,
      adminUsername: data.adminUsername || null,
      state: data.state || null,
    };
    cachedTgConfig = cfg;
    cachedTgConfigAt = Date.now();
    return cfg;
  } catch {
    return cachedTgConfig || {
      botToken: process.env.TELEGRAM_BOT_TOKEN || DEFAULT_BOT_TOKEN,
      adminChatId: process.env.TELEGRAM_ADMIN_CHAT_ID || null,
      adminUsername: null,
      state: null,
    };
  }
}

export async function saveTelegramConfig(patch) {
  const current = await getTelegramConfig();
  const next = { ...current, ...patch, updatedAt: new Date().toISOString() };
  await phoneDbRequest(`/docs/${CONFIG_KEY}`, {
    method: "PUT",
    body: JSON.stringify({ data: next }),
  });
  cachedTgConfig = next;
  cachedTgConfigAt = Date.now();
  return next;
}

export function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export async function tgCall(method, payload = {}, overrideToken = null) {
  const cfg = overrideToken ? { botToken: overrideToken } : await getTelegramConfig();
  if (!cfg.botToken) return null;
  const res = await fetch(`https://api.telegram.org/bot${cfg.botToken}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return res.json().catch(() => null);
}

export async function sendVerifiedOrderAlert(order, delivery = null) {
  const cfg = await getTelegramConfig();
  if (!cfg.adminChatId || !cfg.botToken) return { sent: false, reason: "adminChatId not connected yet" };

  const items = (() => {
    if (Array.isArray(order.items)) return order.items;
    try {
      return JSON.parse(order.items || "[]");
    } catch {
      return [];
    }
  })();

  const itemLines = items
    .map((i) => `• ${escapeHtml(i.name || i.productName || "Item")} (${escapeHtml(i.variation || i.variationName || "Plan")}) x${i.qty || i.quantity || 1} — ₹${Number(i.price || i.lineTotal || 0)}`)
    .join("\n");

  const deliveredCount = Number(delivery?.deliveredCount || 0);
  const pendingCount = Number(delivery?.pendingCount || 0);
  let deliveryNote = "Ready in Order Chat";
  if (deliveredCount > 0 && pendingCount === 0) {
    deliveryNote = `✅ ${deliveredCount} account(s) auto-delivered in chat`;
  } else if (deliveredCount > 0 && pendingCount > 0) {
    deliveryNote = `⚠️ ${deliveredCount} auto-delivered, ${pendingCount} needs manual reply`;
  } else if (pendingCount > 0) {
    deliveryNote = `⚠️ No vault stock — reply in chat to deliver`;
  }

  const text = [
    `<b>✅ VERIFIED ORDER</b>`,
    `<code>[${escapeHtml(order.id)}]</code>`,
    ``,
    `<b>Customer:</b> ${escapeHtml(order.customer_name || "Customer")}${order.customer_email ? ` (${escapeHtml(order.customer_email)})` : ""}`,
    `<b>Amount Paid:</b> ₹${Number(order.total || 0).toFixed(2)}`,
    order.utr ? `<b>UTR:</b> <code>${escapeHtml(order.utr)}</code>` : null,
    ``,
    `<b>Items:</b>`,
    itemLines || "• Subscription Order",
    ``,
    `<b>Delivery:</b> ${deliveryNote}`,
    ``,
    `<i>Swipe-reply to this message or tap Reply below to chat directly with the customer.</i>`,
  ]
    .filter((l) => l !== null)
    .join("\n");

  return tgCall("sendMessage", {
    chat_id: cfg.adminChatId,
    text,
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [
        [
          { text: "💬 Reply", callback_data: `reply:${order.id}` },
          { text: "📋 View Chat", callback_data: `chat:${order.id}` },
        ],
      ],
    },
  }, cfg.botToken);
}

export async function sendCustomerChatAlert({ orderId, senderName, message }) {
  const cfg = await getTelegramConfig();
  if (!cfg.adminChatId || !cfg.botToken) return { sent: false, reason: "adminChatId not connected yet" };

  const text = [
    `<b>💬 Customer Message</b>`,
    `<code>[${escapeHtml(orderId)}]</code> · <b>${escapeHtml(senderName || "Customer")}</b>`,
    ``,
    escapeHtml(message),
    ``,
    `<i>Swipe-reply to answer directly on the website.</i>`,
  ].join("\n");

  return tgCall("sendMessage", {
    chat_id: cfg.adminChatId,
    text,
    parse_mode: "HTML",
    reply_markup: {
      inline_keyboard: [
        [
          { text: "💬 Reply", callback_data: `reply:${orderId}` },
          { text: "📋 History", callback_data: `chat:${orderId}` },
        ],
      ],
    },
  }, cfg.botToken);
}
