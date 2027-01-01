import { phoneDbRequest, readJson, sendJson } from "./_shared.js";
import { escapeHtml, getTelegramConfig, saveTelegramConfig, tgCall } from "./_telegram.js";

function extractOrderId(text = "") {
  const match = String(text).match(/\b(ORD-[A-Z0-9-]+)\b/i);
  return match ? match[1].toUpperCase() : null;
}

async function sendOrderChatHistory(chatId, orderId, botToken) {
  const rows = await phoneDbRequest(`/messages?order_id=${encodeURIComponent(orderId)}`);
  if (!Array.isArray(rows) || rows.length === 0) {
    return tgCall(
      "sendMessage",
      {
        chat_id: chatId,
        text: `<b>Order Chat</b> <code>[${escapeHtml(orderId)}]</code>\n\nNo messages yet.`,
        parse_mode: "HTML",
        reply_markup: {
          inline_keyboard: [[{ text: "💬 Reply", callback_data: `reply:${orderId}` }]],
        },
      },
      botToken
    );
  }

  const recent = rows.slice(-15);
  const formatted = recent
    .map((m) => {
      const who = m.sender === "system" ? "🤖 Auto-Delivery" : m.sender === "admin" ? "🛡 You" : `👤 ${escapeHtml(m.sender_name || "Customer")}`;
      return `<b>${who}:</b>\n${escapeHtml(String(m.body || "").slice(0, 500))}`;
    })
    .join("\n\n");

  return tgCall(
    "sendMessage",
    {
      chat_id: chatId,
      text: `<b>Order Chat</b> <code>[${escapeHtml(orderId)}]</code>\n\n${formatted}`,
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [[{ text: "💬 Reply", callback_data: `reply:${orderId}` }]],
      },
    },
    botToken
  );
}

async function postAdminReply(orderId, replyText, chatId, botToken) {
  const clean = String(replyText || "").trim();
  if (!clean) return;

  await phoneDbRequest("/messages", {
    method: "POST",
    body: JSON.stringify({
      order_id: orderId,
      sender: "admin",
      sender_name: "Premium Hub Support",
      body: clean.slice(0, 2000),
    }),
  });

  return tgCall(
    "sendMessage",
    {
      chat_id: chatId,
      text: `✅ Sent to <code>[${escapeHtml(orderId)}]</code>`,
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [
          [
            { text: "💬 Send Another", callback_data: `reply:${orderId}` },
            { text: "📋 History", callback_data: `chat:${orderId}` },
          ],
        ],
      },
    },
    botToken
  );
}

export default async function handler(req, res) {
  if (req.method === "GET") {
    const cfg = await getTelegramConfig();
    return sendJson(res, {
      ok: true,
      connected: Boolean(cfg.adminChatId),
      adminUsername: cfg.adminUsername || null,
    });
  }

  if (req.method !== "POST") {
    return sendJson(res, { error: "Method not allowed" }, 405);
  }

  try {
    const update = await readJson(req);
    const cfg = await getTelegramConfig();
    const botToken = cfg.botToken;

    // 1. Handle inline button presses
    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = String(cq.message?.chat?.id || "");
      const data = String(cq.data || "");

      await tgCall("answerCallbackQuery", { callback_query_id: cq.id }, botToken);

      if (cfg.adminChatId && chatId !== String(cfg.adminChatId)) {
        return sendJson(res, { ok: true, ignored: true });
      }

      if (data.startsWith("chat:")) {
        const orderId = data.slice(5);
        await sendOrderChatHistory(chatId, orderId, botToken);
        return sendJson(res, { ok: true });
      }

      if (data.startsWith("reply:")) {
        const orderId = data.slice(6);
        await tgCall(
          "sendMessage",
          {
            chat_id: chatId,
            text: `Reply to <code>[${escapeHtml(orderId)}]</code>\nSend your message below:`,
            parse_mode: "HTML",
            reply_markup: { force_reply: true, selective: true },
          },
          botToken
        );
        return sendJson(res, { ok: true });
      }

      return sendJson(res, { ok: true });
    }

    const msg = update.message;
    if (!msg || !msg.chat?.id) {
      return sendJson(res, { ok: true });
    }

    const chatId = String(msg.chat.id);
    const text = String(msg.text || "").trim();

    // 2. /start connects the admin chat ID automatically (first user or same admin)
    if (text.startsWith("/start")) {
      if (!cfg.adminChatId || chatId === String(cfg.adminChatId)) {
        await saveTelegramConfig({
          adminChatId: chatId,
          adminUsername: msg.from?.username || msg.from?.first_name || "Admin",
        });
        await tgCall(
          "sendMessage",
          {
            chat_id: chatId,
            text: [
              `<b>✅ Connected to Premium Hub!</b>`,
              ``,
              `You will receive:`,
              `• Instant alerts for <b>verified (paid) orders only</b>`,
              `• Live customer chat messages from the website`,
              ``,
              `<b>How to reply:</b>`,
              `• Simply <b>swipe-reply</b> to any order/chat alert, or tap <b>💬 Reply</b>`,
              ``,
              `<b>Commands:</b>`,
              `/orders — Recent verified orders`,
              `/chat ORD-... — View order chat history`,
              `/reply ORD-... message — Send reply directly`,
            ].join("\n"),
            parse_mode: "HTML",
          },
          botToken
        );
        return sendJson(res, { ok: true, connected: true });
      }
      return sendJson(res, { ok: true, ignored: "Already bound to another admin" });
    }

    // Security: only the connected admin chat may read/reply to orders
    if (!cfg.adminChatId || chatId !== String(cfg.adminChatId)) {
      return sendJson(res, { ok: true, ignored: "Unauthorized chat" });
    }

    // 3. /orders — list recent verified orders
    if (text === "/orders") {
      const orders = await phoneDbRequest("/orders?status=confirmed&limit=10");
      if (!Array.isArray(orders) || orders.length === 0) {
        await tgCall("sendMessage", { chat_id: chatId, text: "No verified orders yet." }, botToken);
        return sendJson(res, { ok: true });
      }

      const lines = orders.map(
        (o) => `• <code>${escapeHtml(o.id)}</code> — ₹${Number(o.total || 0).toFixed(2)} (${escapeHtml(o.customer_name || "Customer")})`
      );
      const buttons = orders.slice(0, 5).map((o) => [
        { text: `💬 ${o.id}`, callback_data: `chat:${o.id}` },
      ]);

      await tgCall(
        "sendMessage",
        {
          chat_id: chatId,
          text: `<b>✅ Recent Verified Orders</b>\n\n${lines.join("\n")}`,
          parse_mode: "HTML",
          reply_markup: { inline_keyboard: buttons },
        },
        botToken
      );
      return sendJson(res, { ok: true });
    }

    // 4. /chat ORD-...
    if (text.startsWith("/chat ")) {
      const orderId = extractOrderId(text);
      if (!orderId) {
        await tgCall("sendMessage", { chat_id: chatId, text: "Usage: /chat ORD-..." }, botToken);
        return sendJson(res, { ok: true });
      }
      await sendOrderChatHistory(chatId, orderId, botToken);
      return sendJson(res, { ok: true });
    }

    // 5. /reply ORD-... message
    if (text.startsWith("/reply ")) {
      const match = text.match(/^\/reply\s+(ORD-[A-Z0-9-]+)\s+([\s\S]+)/i);
      if (!match) {
        await tgCall("sendMessage", { chat_id: chatId, text: "Usage: /reply ORD-... your message" }, botToken);
        return sendJson(res, { ok: true });
      }
      await postAdminReply(match[1].toUpperCase(), match[2], chatId, botToken);
      return sendJson(res, { ok: true });
    }

    // 6. Swipe-reply directly to any alert or ForceReply prompt containing [ORD-...]
    if (msg.reply_to_message?.text) {
      const orderId = extractOrderId(msg.reply_to_message.text);
      if (orderId && text) {
        await postAdminReply(orderId, text, chatId, botToken);
        return sendJson(res, { ok: true });
      }
    }

    return sendJson(res, { ok: true });
  } catch (err) {
    console.error("Telegram webhook error:", err);
    return sendJson(res, { ok: true });
  }
}
