import { getCatalog, phoneDbRequest, readJson, saveCatalog, sendJson } from "./_shared.js";
import { escapeHtml, getTelegramConfig, saveTelegramConfig, sendVerifiedOrderAlert, tgCall } from "./_telegram.js";

const ALLOWED_ADMIN_USERNAME = "ogaveron";

function isAllowedAdmin(fromUser, chatId, cfg) {
  const username = String(fromUser?.username || "").toLowerCase();
  if (username === ALLOWED_ADMIN_USERNAME) return true;
  if (!username && cfg?.adminChatId && String(cfg.adminUsername || "").toLowerCase() === ALLOWED_ADMIN_USERNAME && String(chatId) === String(cfg.adminChatId)) {
    return true;
  }
  return false;
}

function extractOrderId(text = "") {
  const match = String(text).match(/\b(ORD-[A-Z0-9-]+)\b/i);
  return match ? match[1].toUpperCase() : null;
}

function slugify(value = "") {
  return String(value).toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}

function shortId(prefix) {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

async function editOrSend(chatId, messageId, text, reply_markup, botToken) {
  if (messageId) {
    const res = await tgCall(
      "editMessageText",
      { chat_id: chatId, message_id: messageId, text, parse_mode: "HTML", reply_markup },
      botToken
    );
    if (res?.ok) return res;
  }
  return tgCall(
    "sendMessage",
    { chat_id: chatId, text, parse_mode: "HTML", reply_markup },
    botToken
  );
}

const SHORTCUT_KEYBOARD = {
  keyboard: [
    [{ text: "🏠 Admin Panel" }, { text: "📦 Products" }],
    [{ text: "✅ Verified Orders" }, { text: "⏳ Pending Orders" }],
    [{ text: "🔐 Vault" }, { text: "🎟 Coupons" }],
  ],
  resize_keyboard: true,
  is_persistent: true,
};

async function sendShortcutBar(chatId, botToken, text = "⌨️ Quick shortcuts ready below:") {
  return tgCall(
    "sendMessage",
    {
      chat_id: chatId,
      text,
      reply_markup: SHORTCUT_KEYBOARD,
    },
    botToken
  );
}

async function showDashboard(chatId, botToken, messageId = null) {
  const [catalog, ordersRaw, vaultRaw] = await Promise.all([
    getCatalog(false),
    phoneDbRequest("/orders?limit=100").catch(() => []),
    phoneDbRequest("/vault?status=available").catch(() => []),
  ]);

  const orders = Array.isArray(ordersRaw) ? ordersRaw : [];
  const verifiedCount = orders.filter((o) => o.status === "confirmed").length;
  const pendingCount = orders.filter((o) => o.status === "pending").length;
  const products = Array.isArray(catalog.products) ? catalog.products : [];
  const outCount = products.filter(
    (p) => !(p.variations || []).some((v) => v.inStock !== false && (v.stock === undefined || v.stock === "" || Number(v.stock) > 0))
  ).length;
  const vaultAvail = Array.isArray(vaultRaw) ? vaultRaw.length : 0;
  const couponsCount = Array.isArray(catalog.coupons) ? catalog.coupons.filter((c) => c.active !== false).length : 0;
  const upiOn = catalog.settings?.enableUpiPayment !== false;

  const text = [
    `<b>👑 Premium Hub — Admin Panel</b>`,
    ``,
    `✅ Verified Orders: <b>${verifiedCount}</b>`,
    `⏳ Pending Orders: <b>${pendingCount}</b>`,
    `📦 Products: <b>${products.length}</b> (${outCount} out of stock)`,
    `🔐 Vault Stock: <b>${vaultAvail}</b> ready`,
    `🎟 Active Coupons: <b>${couponsCount}</b>`,
    `💳 UPI Gateway: <b>${upiOn ? "ON" : "OFF"}</b>`,
  ].join("\n");

  const reply_markup = {
    inline_keyboard: [
      [
        { text: "📦 Products", callback_data: "adm:prods:0" },
        { text: "➕ Add Product", callback_data: "adm:pnew" },
      ],
      [
        { text: `✅ Verified (${verifiedCount})`, callback_data: "adm:ords:confirmed" },
        { text: `⏳ Pending (${pendingCount})`, callback_data: "adm:ords:pending" },
      ],
      [
        { text: `🔐 Vault (${vaultAvail})`, callback_data: "adm:vault" },
        { text: `🎟 Coupons (${couponsCount})`, callback_data: "adm:coupons" },
      ],
      [
        { text: `UPI Gateway: ${upiOn ? "🟢 ON" : "🔴 OFF"}`, callback_data: "adm:upi:toggle" },
        { text: "🔄 Refresh", callback_data: "adm:home" },
      ],
    ],
  };

  return editOrSend(chatId, messageId, text, reply_markup, botToken);
}

async function showProductsList(chatId, botToken, page = 0, messageId = null) {
  const catalog = await getCatalog(false);
  const products = Array.isArray(catalog.products) ? [...catalog.products].sort((a, b) => (a.order || 0) - (b.order || 0)) : [];
  const perPage = 8;
  const totalPages = Math.max(1, Math.ceil(products.length / perPage));
  const safePage = Math.max(0, Math.min(totalPages - 1, Number(page) || 0));
  const slice = products.slice(safePage * perPage, safePage * perPage + perPage);

  const buttons = slice.map((p) => {
    const inStock = (p.variations || []).some((v) => v.inStock !== false && (v.stock === undefined || v.stock === "" || Number(v.stock) > 0));
    const badge = !p.active ? "🚫" : inStock ? "🟢" : "🔴";
    return [{ text: `${badge} ${p.name}`, callback_data: `adm:pedit:${p.id}` }];
  });

  const nav = [];
  if (safePage > 0) nav.push({ text: "◀ Prev", callback_data: `adm:prods:${safePage - 1}` });
  if (safePage < totalPages - 1) nav.push({ text: "Next ▶", callback_data: `adm:prods:${safePage + 1}` });
  if (nav.length) buttons.push(nav);

  buttons.push([
    { text: "➕ Add Product", callback_data: "adm:pnew" },
    { text: "🏠 Admin Home", callback_data: "adm:home" },
  ]);

  const text = `<b>📦 Products (${products.length})</b> — Page ${safePage + 1}/${totalPages}\nTap any product to edit price, stock, description, or rules:`;
  return editOrSend(chatId, messageId, text, { inline_keyboard: buttons }, botToken);
}

async function showProductDetail(chatId, botToken, productId, messageId = null) {
  const catalog = await getCatalog(false);
  const p = (catalog.products || []).find((x) => x.id === productId);
  if (!p) {
    return editOrSend(chatId, messageId, "Product not found.", {
      inline_keyboard: [[{ text: "◀ Back to Products", callback_data: "adm:prods:0" }]],
    }, botToken);
  }

  const cat = (catalog.categories || []).find((c) => c.id === p.categoryId)?.name || "Uncategorized";
  const vars = Array.isArray(p.variations) ? p.variations : [];
  const varLines = vars.map((v, i) => {
    const st = v.inStock === false || (v.stock !== undefined && v.stock !== "" && Number(v.stock) <= 0) ? "🔴 Out" : "🟢 In";
    return `${i + 1}. <b>${escapeHtml(v.name)}</b> — ₹${v.price} (${st})`;
  });

  const rules = Array.isArray(p.rules) ? p.rules.join("\n• ") : String(p.rules || "").trim();

  const text = [
    `<b>📦 ${escapeHtml(p.name)}</b>`,
    `Category: <b>${escapeHtml(cat)}</b> | Status: <b>${p.active === false ? "Hidden" : "Visible"}</b>`,
    ``,
    `<b>Description:</b> ${escapeHtml(p.description || p.shortDescription || "—")}`,
    rules ? `<b>Rules:</b>\n• ${escapeHtml(rules)}` : `<b>Rules:</b> Default category rules`,
    ``,
    `<b>Plans (${vars.length}):</b>`,
    ...(varLines.length ? varLines : ["No plans yet"]),
  ].join("\n");

  const planButtons = vars.map((v, idx) => [
    { text: `✏️ ${v.name} (₹${v.price})`, callback_data: `adm:vedit:${p.id}:${idx}` },
    {
      text: v.inStock === false ? "Mark In Stock" : "Mark Stock Out",
      callback_data: `adm:vtoggle:${p.id}:${idx}`,
    },
  ]);

  const buttons = [
    ...planButtons,
    [
      { text: "➕ Add Plan", callback_data: `adm:vnew:${p.id}` },
      { text: "✏️ Edit Name", callback_data: `adm:pfield:${p.id}:name` },
    ],
    [
      { text: "📝 Edit Description", callback_data: `adm:pfield:${p.id}:desc` },
      { text: "🛡 Edit Rules", callback_data: `adm:pfield:${p.id}:rules` },
    ],
    [
      { text: p.active === false ? "👁 Show on Store" : "🙈 Hide Product", callback_data: `adm:ptoggle:${p.id}` },
      { text: "🗑 Delete Product", callback_data: `adm:pdelconfirm:${p.id}` },
    ],
    [
      { text: "◀ Products", callback_data: "adm:prods:0" },
      { text: "🏠 Home", callback_data: "adm:home" },
    ],
  ];

  return editOrSend(chatId, messageId, text, { inline_keyboard: buttons }, botToken);
}

async function showOrdersList(chatId, botToken, status = "confirmed", messageId = null) {
  const rows = await phoneDbRequest(`/orders?status=${encodeURIComponent(status)}&limit=10`).catch(() => []);
  const orders = Array.isArray(rows) ? rows : [];
  if (!orders.length) {
    return editOrSend(
      chatId,
      messageId,
      `No <b>${escapeHtml(status)}</b> orders right now.`,
      {
        inline_keyboard: [
          [
            { text: "✅ Verified", callback_data: "adm:ords:confirmed" },
            { text: "⏳ Pending", callback_data: "adm:ords:pending" },
          ],
          [{ text: "🏠 Admin Home", callback_data: "adm:home" }],
        ],
      },
      botToken
    );
  }

  const lines = orders.map((o) => {
    const wa = o.customer_whatsapp || String(o.customer_name || "").match(/(\+?\d{10,13})/)?.[1] || "";
    const mail = o.customer_email || "";
    const contact = [wa, mail].filter(Boolean).join(" | ") || "—";
    return `• <code>${escapeHtml(o.id)}</code> — <b>₹${Number(o.total || 0).toFixed(2)}</b>\n  ${escapeHtml(contact)}`;
  });

  const buttons = orders.slice(0, 6).map((o) => {
    if (status === "pending") {
      return [
        { text: `✅ Confirm ${o.id.slice(-4)}`, callback_data: `adm:oact:${o.id}:confirmed` },
        { text: `❌ Reject ${o.id.slice(-4)}`, callback_data: `adm:oact:${o.id}:rejected` },
      ];
    }
    return [
      { text: `💬 Chat ${o.id}`, callback_data: `chat:${o.id}` },
    ];
  });

  buttons.push([
    { text: "✅ Verified", callback_data: "adm:ords:confirmed" },
    { text: "⏳ Pending", callback_data: "adm:ords:pending" },
    { text: "🏠 Home", callback_data: "adm:home" },
  ]);

  const title = status === "confirmed" ? "✅ Verified Orders" : "⏳ Pending Orders";
  return editOrSend(chatId, messageId, `<b>${title}</b>\n\n${lines.join("\n\n")}`, { inline_keyboard: buttons }, botToken);
}

async function showVaultMenu(chatId, botToken, messageId = null) {
  const [availRaw, assignedRaw] = await Promise.all([
    phoneDbRequest("/vault?status=available").catch(() => []),
    phoneDbRequest("/vault?status=assigned").catch(() => []),
  ]);
  const avail = Array.isArray(availRaw) ? availRaw : [];
  const assigned = Array.isArray(assignedRaw) ? assignedRaw : [];

  const counts = {};
  for (const a of avail) {
    const key = `${a.product_name || a.product_id} (${a.variation_name || a.variation_id})`;
    counts[key] = (counts[key] || 0) + 1;
  }
  const summaryLines = Object.entries(counts).map(([k, n]) => `• ${escapeHtml(k)}: <b>${n}</b>`);

  const text = [
    `<b>🔐 Account Vault</b>`,
    `Available: <b>${avail.length}</b> | Delivered: <b>${assigned.length}</b>`,
    ``,
    ...(summaryLines.length ? summaryLines : ["No unused accounts loaded yet."]),
  ].join("\n");

  const buttons = [
    [{ text: "➕ Add Vault Account", callback_data: "adm:vltpick:0" }],
    [{ text: "🔄 Refresh", callback_data: "adm:vault" }, { text: "🏠 Home", callback_data: "adm:home" }],
  ];
  return editOrSend(chatId, messageId, text, { inline_keyboard: buttons }, botToken);
}

async function showCouponsMenu(chatId, botToken, messageId = null) {
  const catalog = await getCatalog(false);
  const coupons = Array.isArray(catalog.coupons) ? catalog.coupons : [];
  const lines = coupons.map((c) => {
    const label = c.discountType === "percent" ? `${c.value}% OFF` : `₹${c.value} OFF`;
    return `• <b>${escapeHtml(c.code)}</b> — ${label} (${c.active !== false ? "🟢 ON" : "🔴 OFF"})`;
  });
  const buttons = coupons.slice(0, 6).map((c) => [
    { text: `${c.active !== false ? "Disable" : "Enable"} ${c.code}`, callback_data: `adm:ctog:${c.code}` },
    { text: `🗑 ${c.code}`, callback_data: `adm:cdel:${c.code}` },
  ]);
  buttons.push([
    { text: "➕ Add Coupon", callback_data: "adm:cnew" },
    { text: "🏠 Home", callback_data: "adm:home" },
  ]);

  const text = `<b>🎟 Promo Coupons</b>\n\n${lines.length ? lines.join("\n") : "No coupons yet."}`;
  return editOrSend(chatId, messageId, text, { inline_keyboard: buttons }, botToken);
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
          inline_keyboard: [[{ text: "💬 Reply", callback_data: `reply:${orderId}` }, { text: "🏠 Admin", callback_data: "adm:home" }]],
        },
      },
      botToken
    );
  }

  const recent = rows.slice(-12);
  const formatted = recent
    .map((m) => {
      const who = m.sender === "system" ? "🤖 Auto-Delivery" : m.sender === "admin" ? "🛡 You" : `👤 ${escapeHtml(m.sender_name || "Customer")}`;
      return `<b>${who}:</b>\n${escapeHtml(String(m.body || "").slice(0, 450))}`;
    })
    .join("\n\n");

  return tgCall(
    "sendMessage",
    {
      chat_id: chatId,
      text: `<b>Order Chat</b> <code>[${escapeHtml(orderId)}]</code>\n\n${formatted}`,
      parse_mode: "HTML",
      reply_markup: {
        inline_keyboard: [[{ text: "💬 Reply", callback_data: `reply:${orderId}` }, { text: "🏠 Admin", callback_data: "adm:home" }]],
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

    // ── Handle Inline Button Callbacks ──
    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = String(cq.message?.chat?.id || "");
      const messageId = cq.message?.message_id || null;
      const data = String(cq.data || "");

      // Non-blocking callback ack so the bot responds instantly
      tgCall("answerCallbackQuery", { callback_query_id: cq.id }, botToken).catch(() => {});

      if (!isAllowedAdmin(cq.from, chatId, cfg)) {
        return sendJson(res, { ok: true, ignored: "Unauthorized user" });
      }

      if (data === "adm:home") {
        if (cfg.state) await saveTelegramConfig({ state: null });
        await showDashboard(chatId, botToken, messageId);
        return sendJson(res, { ok: true });
      }

      if (data.startsWith("adm:prods:")) {
        if (cfg.state) await saveTelegramConfig({ state: null });
        await showProductsList(chatId, botToken, Number(data.slice(10)) || 0, messageId);
        return sendJson(res, { ok: true });
      }

      if (data.startsWith("adm:pedit:")) {
        if (cfg.state) await saveTelegramConfig({ state: null });
        await showProductDetail(chatId, botToken, data.slice(10), messageId);
        return sendJson(res, { ok: true });
      }

      if (data.startsWith("adm:ords:")) {
        await showOrdersList(chatId, botToken, data.slice(9) || "confirmed", messageId);
        return sendJson(res, { ok: true });
      }

      if (data.startsWith("adm:oact:")) {
        const [, , orderId, status] = data.split(":");
        if (orderId && ["confirmed", "rejected"].includes(status)) {
          await phoneDbRequest(`/orders/${encodeURIComponent(orderId)}`, {
            method: "PATCH",
            body: JSON.stringify({ status }),
          });
          if (status === "confirmed") {
            const deliv = await phoneDbRequest(`/orders/${encodeURIComponent(orderId)}/deliver`, { method: "POST" }).catch(() => null);
            const ord = await phoneDbRequest(`/orders?id=${encodeURIComponent(orderId)}`).catch(() => null);
            if (ord) await sendVerifiedOrderAlert({ ...ord, status: "confirmed" }, deliv).catch(() => {});
          }
        }
        await showOrdersList(chatId, botToken, status === "confirmed" ? "confirmed" : "pending", messageId);
        return sendJson(res, { ok: true });
      }

      if (data === "adm:upi:toggle") {
        const catalog = await getCatalog(true);
        const nextVal = !(catalog.settings?.enableUpiPayment !== false);
        await saveCatalog({ ...catalog, settings: { ...catalog.settings, enableUpiPayment: nextVal } });
        await showDashboard(chatId, botToken, messageId);
        return sendJson(res, { ok: true });
      }

      if (data.startsWith("adm:ptoggle:")) {
        const productId = data.slice(12);
        const catalog = await getCatalog(true);
        const nextProducts = (catalog.products || []).map((p) =>
          p.id === productId ? { ...p, active: p.active === false ? true : false } : p
        );
        await saveCatalog({ ...catalog, products: nextProducts });
        await showProductDetail(chatId, botToken, productId, messageId);
        return sendJson(res, { ok: true });
      }

      if (data.startsWith("adm:vtoggle:")) {
        const [, , productId, idxStr] = data.split(":");
        const idx = Number(idxStr);
        const catalog = await getCatalog(true);
        const nextProducts = (catalog.products || []).map((p) => {
          if (p.id !== productId) return p;
          const vars = (p.variations || []).map((v, i) =>
            i === idx ? { ...v, inStock: v.inStock === false ? true : false, stock: v.inStock === false ? 10 : 0 } : v
          );
          return { ...p, variations: vars, inStock: vars.some((v) => v.inStock !== false) };
        });
        await saveCatalog({ ...catalog, products: nextProducts });
        await showProductDetail(chatId, botToken, productId, messageId);
        return sendJson(res, { ok: true });
      }

      if (data.startsWith("adm:pdelconfirm:")) {
        const productId = data.slice(16);
        await editOrSend(chatId, messageId, `<b>⚠️ Delete this product permanently?</b>`, {
          inline_keyboard: [
            [
              { text: "🗑 Yes, Delete", callback_data: `adm:pdel:${productId}` },
              { text: "Cancel", callback_data: `adm:pedit:${productId}` },
            ],
          ],
        }, botToken);
        return sendJson(res, { ok: true });
      }

      if (data.startsWith("adm:pdel:")) {
        const productId = data.slice(9);
        const catalog = await getCatalog(true);
        await saveCatalog({ ...catalog, products: (catalog.products || []).filter((p) => p.id !== productId) });
        await showProductsList(chatId, botToken, 0, messageId);
        return sendJson(res, { ok: true });
      }

      // Guided text prompts stored in state
      if (data.startsWith("adm:pfield:")) {
        const [, , productId, field] = data.split(":");
        await saveTelegramConfig({ state: { action: "edit_product", productId, field } });
        const promptMap = {
          name: "Send the new <b>Product Name</b>:",
          desc: "Send the new <b>Description</b>:",
          rules: "Send the new <b>Rules</b> (one rule per line):",
        };
        await tgCall("sendMessage", {
          chat_id: chatId,
          text: `${promptMap[field] || "Send new value:"}\n\n<i>Send /cancel to abort.</i>`,
          parse_mode: "HTML",
        }, botToken);
        return sendJson(res, { ok: true });
      }

      if (data.startsWith("adm:vedit:")) {
        const [, , productId, idxStr] = data.split(":");
        const idx = Number(idxStr);
        await saveTelegramConfig({ state: { action: "edit_plan", productId, idx } });
        await tgCall("sendMessage", {
          chat_id: chatId,
          text: `Send new plan details as:\n<code>Name | Price | Stock</code>\nExample: <code>1 Month | 99 | 10</code>\nOr just send a number like <code>149</code> to update price only.\n\n<i>Send /cancel to abort.</i>`,
          parse_mode: "HTML",
        }, botToken);
        return sendJson(res, { ok: true });
      }

      if (data.startsWith("adm:vnew:")) {
        const productId = data.slice(9);
        await saveTelegramConfig({ state: { action: "add_plan", productId } });
        await tgCall("sendMessage", {
          chat_id: chatId,
          text: `Send new plan as:\n<code>Plan Name | Price | Stock</code>\nExample: <code>3 Months | 249 | 10</code>\n\n<i>Send /cancel to abort.</i>`,
          parse_mode: "HTML",
        }, botToken);
        return sendJson(res, { ok: true });
      }

      if (data === "adm:pnew") {
        const catalog = await getCatalog(true);
        const cats = Array.isArray(catalog.categories) ? catalog.categories : [];
        const buttons = cats.map((c) => [{ text: c.name, callback_data: `adm:pnewcat:${c.id}` }]);
        buttons.push([{ text: "Cancel", callback_data: "adm:home" }]);
        await editOrSend(chatId, messageId, "<b>➕ Add New Product</b>\nStep 1: Choose category:", { inline_keyboard: buttons }, botToken);
        return sendJson(res, { ok: true });
      }

      if (data.startsWith("adm:pnewcat:")) {
        const categoryId = data.slice(12);
        await saveTelegramConfig({ state: { action: "new_product", categoryId } });
        await tgCall("sendMessage", {
          chat_id: chatId,
          text: [
            `<b>➕ Add New Product — Step 2</b>`,
            `Send product details in one message:`,
            `<code>Name | Plan Name | Price | Description</code>`,
            ``,
            `Example:`,
            `<code>Prime Video | 1 Month | 69 | 4K UHD private profile</code>`,
            ``,
            `<i>Send /cancel to abort.</i>`,
          ].join("\n"),
          parse_mode: "HTML",
        }, botToken);
        return sendJson(res, { ok: true });
      }

      if (data === "adm:vault") {
        await showVaultMenu(chatId, botToken, messageId);
        return sendJson(res, { ok: true });
      }

      if (data.startsWith("adm:vltpick:")) {
        const catalog = await getCatalog(true);
        const prods = (catalog.products || []).slice(0, 12);
        const buttons = prods.map((p) => [{ text: p.name, callback_data: `adm:vltprod:${p.id}` }]);
        buttons.push([{ text: "◀ Back", callback_data: "adm:vault" }]);
        await editOrSend(chatId, messageId, "<b>➕ Add Vault Account</b>\nPick product:", { inline_keyboard: buttons }, botToken);
        return sendJson(res, { ok: true });
      }

      if (data.startsWith("adm:vltprod:")) {
        const productId = data.slice(12);
        const catalog = await getCatalog(true);
        const p = (catalog.products || []).find((x) => x.id === productId);
        if (!p) return sendJson(res, { ok: true });
        const buttons = (p.variations || []).map((v) => [
          { text: `${v.name} (₹${v.price})`, callback_data: `adm:vltadd:${p.id}:${v.id}` },
        ]);
        buttons.push([{ text: "◀ Back", callback_data: "adm:vault" }]);
        await editOrSend(chatId, messageId, `Pick plan for <b>${escapeHtml(p.name)}</b>:`, { inline_keyboard: buttons }, botToken);
        return sendJson(res, { ok: true });
      }

      if (data.startsWith("adm:vltadd:")) {
        const [, , productId, variationId] = data.split(":");
        await saveTelegramConfig({ state: { action: "add_vault", productId, variationId } });
        await tgCall("sendMessage", {
          chat_id: chatId,
          text: [
            `Send account(s) (one per line):`,
            `<code>email:password:Profile/PIN</code>`,
            `For Netflix OTP mode, leave password blank:`,
            `<code>netflix@gmail.com::Profile 2 PIN 4444</code>`,
            ``,
            `<i>Send /cancel to abort.</i>`,
          ].join("\n"),
          parse_mode: "HTML",
        }, botToken);
        return sendJson(res, { ok: true });
      }

      if (data === "adm:coupons") {
        await showCouponsMenu(chatId, botToken, messageId);
        return sendJson(res, { ok: true });
      }

      if (data === "adm:cnew") {
        await saveTelegramConfig({ state: { action: "new_coupon" } });
        await tgCall("sendMessage", {
          chat_id: chatId,
          text: `Send new coupon as:\n<code>CODE | percent/flat | value</code>\nExample: <code>SAVE20 | flat | 20</code>\n\n<i>Send /cancel to abort.</i>`,
          parse_mode: "HTML",
        }, botToken);
        return sendJson(res, { ok: true });
      }

      if (data.startsWith("adm:ctog:")) {
        const code = data.slice(9);
        const catalog = await getCatalog(true);
        const nextCoupons = (catalog.coupons || []).map((c) =>
          c.code === code ? { ...c, active: c.active === false ? true : false } : c
        );
        await saveCatalog({ ...catalog, coupons: nextCoupons });
        await showCouponsMenu(chatId, botToken, messageId);
        return sendJson(res, { ok: true });
      }

      if (data.startsWith("adm:cdel:")) {
        const code = data.slice(9);
        const catalog = await getCatalog(true);
        await saveCatalog({ ...catalog, coupons: (catalog.coupons || []).filter((c) => c.code !== code) });
        await showCouponsMenu(chatId, botToken, messageId);
        return sendJson(res, { ok: true });
      }

      if (data.startsWith("chat:")) {
        await sendOrderChatHistory(chatId, data.slice(5), botToken);
        return sendJson(res, { ok: true });
      }

      if (data.startsWith("reply:")) {
        const orderId = data.slice(6);
        await tgCall("sendMessage", {
          chat_id: chatId,
          text: `Reply to <code>[${escapeHtml(orderId)}]</code>\nSend your message below:`,
          parse_mode: "HTML",
          reply_markup: { force_reply: true, selective: true },
        }, botToken);
        return sendJson(res, { ok: true });
      }

      return sendJson(res, { ok: true });
    }

    const msg = update.message;
    if (!msg || !msg.chat?.id) return sendJson(res, { ok: true });

    const chatId = String(msg.chat.id);
    const text = String(msg.text || "").trim();

    // ── Strict private access: ONLY @ogaveron is allowed ──
    if (!isAllowedAdmin(msg.from, chatId, cfg)) {
      await tgCall(
        "sendMessage",
        {
          chat_id: chatId,
          text: "Access denied. This bot is private.",
        },
        botToken
      );
      return sendJson(res, { ok: true, ignored: "Unauthorized user" });
    }

    // ── /start binds @ogaveron chat ID and sends persistent shortcut keyboard + dashboard ──
    if (text.startsWith("/start")) {
      await saveTelegramConfig({
        adminChatId: chatId,
        adminUsername: "ogaveron",
        state: null,
      });
      await sendShortcutBar(chatId, botToken, "👑 Welcome to Premium Hub Admin! Quick buttons are pinned below:");
      await showDashboard(chatId, botToken);
      return sendJson(res, { ok: true, connected: true });
    }

    if (text === "/cancel") {
      await saveTelegramConfig({ state: null });
      await showDashboard(chatId, botToken);
      return sendJson(res, { ok: true });
    }

    if (text === "/admin" || text === "/menu" || text === "🏠 Admin Panel") {
      await saveTelegramConfig({ state: null });
      await showDashboard(chatId, botToken);
      return sendJson(res, { ok: true });
    }

    if (text === "/products" || text === "📦 Products") {
      await saveTelegramConfig({ state: null });
      await showProductsList(chatId, botToken, 0);
      return sendJson(res, { ok: true });
    }

    if (text === "/orders" || text === "✅ Verified Orders") {
      await saveTelegramConfig({ state: null });
      await showOrdersList(chatId, botToken, "confirmed");
      return sendJson(res, { ok: true });
    }

    if (text === "⏳ Pending Orders") {
      await saveTelegramConfig({ state: null });
      await showOrdersList(chatId, botToken, "pending");
      return sendJson(res, { ok: true });
    }

    if (text === "/vault" || text === "🔐 Vault") {
      await saveTelegramConfig({ state: null });
      await showVaultMenu(chatId, botToken);
      return sendJson(res, { ok: true });
    }

    if (text === "/coupons" || text === "🎟 Coupons") {
      await saveTelegramConfig({ state: null });
      await showCouponsMenu(chatId, botToken);
      return sendJson(res, { ok: true });
    }

    if (text.startsWith("/chat ")) {
      const orderId = extractOrderId(text);
      if (orderId) await sendOrderChatHistory(chatId, orderId, botToken);
      return sendJson(res, { ok: true });
    }

    if (text.startsWith("/reply ")) {
      const match = text.match(/^\/reply\s+(ORD-[A-Z0-9-]+)\s+([\s\S]+)/i);
      if (match) await postAdminReply(match[1].toUpperCase(), match[2], chatId, botToken);
      return sendJson(res, { ok: true });
    }

    // ── Swipe-reply to any alert or ForceReply prompt ──
    if (msg.reply_to_message?.text) {
      const orderId = extractOrderId(msg.reply_to_message.text);
      if (orderId && text) {
        await postAdminReply(orderId, text, chatId, botToken);
        return sendJson(res, { ok: true });
      }
    }

    // ── Process guided admin state inputs ──
    const st = cfg.state;
    if (st && text) {
      const catalog = await getCatalog(true);

      if (st.action === "edit_product") {
        const nextProducts = (catalog.products || []).map((p) => {
          if (p.id !== st.productId) return p;
          if (st.field === "name") return { ...p, name: text, slug: slugify(text) || p.slug };
          if (st.field === "desc") return { ...p, description: text, shortDescription: text };
          if (st.field === "rules") {
            const list = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
            return { ...p, rules: list };
          }
          return p;
        });
        await saveCatalog({ ...catalog, products: nextProducts });
        await saveTelegramConfig({ state: null });
        await tgCall("sendMessage", { chat_id: chatId, text: "✅ Product updated live!" }, botToken);
        await showProductDetail(chatId, botToken, st.productId);
        return sendJson(res, { ok: true });
      }

      if (st.action === "edit_plan") {
        const parts = text.split("|").map((s) => s.trim());
        const nextProducts = (catalog.products || []).map((p) => {
          if (p.id !== st.productId) return p;
          const vars = (p.variations || []).map((v, i) => {
            if (i !== st.idx) return v;
            if (parts.length === 1 && !isNaN(Number(parts[0]))) {
              return { ...v, price: Number(parts[0]) };
            }
            return {
              ...v,
              name: parts[0] || v.name,
              price: parts[1] !== undefined && !isNaN(Number(parts[1])) ? Number(parts[1]) : v.price,
              stock: parts[2] !== undefined && !isNaN(Number(parts[2])) ? Number(parts[2]) : v.stock,
              inStock: parts[2] !== undefined && !isNaN(Number(parts[2])) ? Number(parts[2]) > 0 : v.inStock,
            };
          });
          return { ...p, variations: vars, inStock: vars.some((v) => v.inStock !== false) };
        });
        await saveCatalog({ ...catalog, products: nextProducts });
        await saveTelegramConfig({ state: null });
        await tgCall("sendMessage", { chat_id: chatId, text: "✅ Plan updated live!" }, botToken);
        await showProductDetail(chatId, botToken, st.productId);
        return sendJson(res, { ok: true });
      }

      if (st.action === "add_plan") {
        const [name, priceStr, stockStr] = text.split("|").map((s) => s.trim());
        const price = Number(priceStr);
        const stock = stockStr !== undefined && stockStr !== "" ? Number(stockStr) : 10;
        if (!name || isNaN(price)) {
          await tgCall("sendMessage", { chat_id: chatId, text: "Format: <code>Plan Name | Price | Stock</code>", parse_mode: "HTML" }, botToken);
          return sendJson(res, { ok: true });
        }
        const nextProducts = (catalog.products || []).map((p) => {
          if (p.id !== st.productId) return p;
          const newVar = { id: shortId("var"), name, price, originalPrice: "", stock, inStock: stock > 0, active: true, shortDescription: "" };
          return { ...p, variations: [...(p.variations || []), newVar], inStock: true };
        });
        await saveCatalog({ ...catalog, products: nextProducts });
        await saveTelegramConfig({ state: null });
        await tgCall("sendMessage", { chat_id: chatId, text: "✅ New plan added live!" }, botToken);
        await showProductDetail(chatId, botToken, st.productId);
        return sendJson(res, { ok: true });
      }

      if (st.action === "new_product") {
        const [name, planName, priceStr, desc] = text.split("|").map((s) => s.trim());
        const price = Number(priceStr);
        if (!name || isNaN(price)) {
          await tgCall("sendMessage", { chat_id: chatId, text: "Format: <code>Name | Plan | Price | Description</code>", parse_mode: "HTML" }, botToken);
          return sendJson(res, { ok: true });
        }
        const id = shortId("product");
        const newProd = {
          id,
          name,
          slug: slugify(name),
          categoryId: st.categoryId,
          image: "/logo-icon.png",
          shortDescription: desc || `${name} subscription`,
          description: desc || `${name} subscription`,
          features: [],
          rules: [],
          active: true,
          featured: false,
          inStock: true,
          stock: 10,
          order: (catalog.products || []).length + 1,
          variations: [{ id: shortId("var"), name: planName || "1 Month", price, originalPrice: "", stock: 10, inStock: true, active: true, shortDescription: "" }],
        };
        await saveCatalog({ ...catalog, products: [...(catalog.products || []), newProd] });
        await saveTelegramConfig({ state: null });
        await tgCall("sendMessage", { chat_id: chatId, text: `✅ Product <b>${escapeHtml(name)}</b> added live!`, parse_mode: "HTML" }, botToken);
        await showProductDetail(chatId, botToken, id);
        return sendJson(res, { ok: true });
      }

      if (st.action === "add_vault") {
        const prod = (catalog.products || []).find((x) => x.id === st.productId);
        const vari = prod?.variations?.find((v) => v.id === st.variationId);
        const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
        const accounts = lines.map((line) => {
          const parts = line.split(":");
          const email = (parts[0] || "").trim();
          if (!email) return null;
          return {
            product_id: st.productId,
            variation_id: st.variationId,
            product_name: prod?.name || "",
            variation_name: vari?.name || "",
            email,
            password: (parts[1] || "").trim(),
            notes: parts.slice(2).join(":").trim(),
          };
        }).filter(Boolean);

        const r = await phoneDbRequest("/vault", { method: "POST", body: JSON.stringify({ accounts }) });
        await saveTelegramConfig({ state: null });
        await tgCall("sendMessage", { chat_id: chatId, text: `✅ Loaded <b>${r?.inserted || accounts.length}</b> account(s) into Vault!`, parse_mode: "HTML" }, botToken);
        await showVaultMenu(chatId, botToken);
        return sendJson(res, { ok: true });
      }

      if (st.action === "new_coupon") {
        const [rawCode, rawType, rawVal] = text.split("|").map((s) => s.trim());
        const code = (rawCode || "").toUpperCase();
        const discountType = /percent/i.test(rawType || "") ? "percent" : "flat";
        const value = Number(rawVal);
        if (!code || isNaN(value) || value <= 0) {
          await tgCall("sendMessage", { chat_id: chatId, text: "Format: <code>CODE | flat/percent | value</code>", parse_mode: "HTML" }, botToken);
          return sendJson(res, { ok: true });
        }
        const nextCoupons = [...(catalog.coupons || []).filter((c) => c.code !== code), { id: shortId("coupon"), code, discountType, value, active: true }];
        await saveCatalog({ ...catalog, coupons: nextCoupons });
        await saveTelegramConfig({ state: null });
        await tgCall("sendMessage", { chat_id: chatId, text: `✅ Coupon <b>${escapeHtml(code)}</b> added!`, parse_mode: "HTML" }, botToken);
        await showCouponsMenu(chatId, botToken);
        return sendJson(res, { ok: true });
      }
    }

    // Default helper if admin sends plain text outside a prompt
    await showDashboard(chatId, botToken);
    return sendJson(res, { ok: true });
  } catch (err) {
    console.error("Telegram webhook error:", err);
    return sendJson(res, { ok: true });
  }
}
