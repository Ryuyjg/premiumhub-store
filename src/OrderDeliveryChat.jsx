import { useEffect, useRef, useState } from "react";
import "./OrderDeliveryChat.css";

function parseCredentialLines(body = "") {
  const emailMatch = body.match(/Email:\s*(.+)/i);
  const passMatch = body.match(/Password:\s*(.+)/i);
  if (!emailMatch && !passMatch) return null;
  const blocks = body.split(/\n\s*\n/).filter(Boolean);
  const accounts = [];
  for (const block of blocks) {
    const em = block.match(/Email:\s*(.+)/i);
    const pw = block.match(/Password:\s*(.+)/i);
    const loginMatch = block.match(/Login:\s*(.+)/i);
    if (em || pw) {
      const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
      const titleLine = lines.find((l) => /^\d+\.\s/.test(l)) || "Subscription Account";
      const notesMatch = block.match(/Profile\s*\/\s*PIN:\s*(.+)/i) || block.match(/Notes:\s*(.+)/i);
      const rulesIdx = lines.findIndex((l) => /^Rules:/i.test(l));
      const rulesText = rulesIdx >= 0 ? lines.slice(rulesIdx + 1).join("\n") : "";
      accounts.push({
        title: titleLine.replace(/^\d+\.\s*/, ""),
        email: em ? em[1].trim() : "",
        password: pw ? pw[1].trim() : "",
        loginMode: loginMatch ? loginMatch[1].trim() : "",
        notes: notesMatch ? notesMatch[1].trim() : "",
        rules: rulesText,
      });
    }
  }
  return accounts.length ? accounts : null;
}

export function OrderChatModal({ orderId, user, isAdminMode = false, onClose, title = "Order Delivery Chat" }) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [copiedKey, setCopiedKey] = useState("");
  const [error, setError] = useState("");
  const bottomRef = useRef(null);

  const loadMessages = async () => {
    try {
      const params = new URLSearchParams({ orderId });
      if (!isAdminMode && user?.uid) params.set("uid", user.uid);
      const res = await fetch(`/api/chat?${params.toString()}`, {
        credentials: isAdminMode ? "include" : "same-origin",
        cache: "no-store",
      });
      if (!res.ok) return;
      const rows = await res.json();
      if (Array.isArray(rows)) setMessages(rows);
    } catch {
      // ignore transient network glitches during polling
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!orderId) return undefined;
    loadMessages();
    const timer = setInterval(loadMessages, 3000);
    return () => clearInterval(timer);
  }, [orderId, user?.uid, isAdminMode]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length]);

  const sendMessage = async (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    setError("");
    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: isAdminMode ? "include" : "same-origin",
        body: JSON.stringify({
          orderId,
          message: text,
          senderName: isAdminMode ? "Premium Hub Support" : (user?.displayName || user?.email || "Customer"),
          uid: user?.uid || "",
        }),
      });
      if (!res.ok) throw new Error("Failed to send");
      setDraft("");
      await loadMessages();
    } catch {
      setError("Could not send message. Please retry.");
    } finally {
      setSending(false);
    }
  };

  const copyText = (value, key) => {
    if (!value) return;
    navigator.clipboard?.writeText(value).catch(() => {});
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 1600);
  };

  return (
    <div className="ph-chat-overlay" role="dialog" aria-modal="true" aria-label={title}>
      <div className="ph-chat-shell">
        <header className="ph-chat-head">
          <div className="ph-chat-head-info">
            <span className="ph-chat-status-dot" aria-hidden="true" />
            <div>
              <strong>{title}</strong>
              <small>{orderId}</small>
            </div>
          </div>
          <button type="button" className="ph-chat-close" onClick={onClose} aria-label="Close chat">
            &times;
          </button>
        </header>

        <div className="ph-chat-body">
          {loading ? (
            <p className="ph-chat-empty">Loading order chat...</p>
          ) : messages.length === 0 ? (
            <p className="ph-chat-empty">
              Your verified order chat is ready. If credentials are still preparing, they will appear right here automatically.
            </p>
          ) : (
            messages.map((msg) => {
              const isSystem = msg.sender === "system";
              const isOwn = isAdminMode ? msg.sender === "admin" : msg.sender === "customer";
              const parsedAccounts = isSystem ? parseCredentialLines(msg.body) : null;

              if (isSystem && parsedAccounts) {
                return (
                  <div key={msg.id} className="ph-chat-msg system-delivery">
                    <div className="ph-chat-msg-label">Auto-Delivery &middot; Payment Verified</div>
                    <p className="ph-delivery-intro">Your order credentials are ready below:</p>
                    {parsedAccounts.map((acc, i) => (
                      <div key={i} className="ph-cred-card">
                        <strong>{acc.title}</strong>
                        {acc.email && (
                          <div className="ph-cred-row">
                            <span>Email</span>
                            <code>{acc.email}</code>
                            <button type="button" onClick={() => copyText(acc.email, `${msg.id}-${i}-e`)}>
                              {copiedKey === `${msg.id}-${i}-e` ? "Copied" : "Copy"}
                            </button>
                          </div>
                        )}
                        {acc.password && (
                          <div className="ph-cred-row">
                            <span>Password</span>
                            <code>{acc.password}</code>
                            <button type="button" onClick={() => copyText(acc.password, `${msg.id}-${i}-p`)}>
                              {copiedKey === `${msg.id}-${i}-p` ? "Copied" : "Copy"}
                            </button>
                          </div>
                        )}
                        {acc.loginMode && (
                          <div className="ph-cred-row">
                            <span>Login</span>
                            <code>{acc.loginMode}</code>
                          </div>
                        )}
                        {acc.notes && <p className="ph-cred-notes"><strong>Profile / PIN:</strong> {acc.notes}</p>}
                        {acc.rules && <p className="ph-cred-notes" style={{ marginTop: 6, background: "#fef2f2", borderColor: "#fecaca", color: "#991b1b", whiteSpace: "pre-wrap" }}><strong>Rules:</strong>{"\n"}{acc.rules}</p>}
                      </div>
                    ))}
                    <small className="ph-chat-hint">Need help? Reply in this chat anytime.</small>
                  </div>
                );
              }

              return (
                <div key={msg.id} className={`ph-chat-msg ${isSystem ? "system" : isOwn ? "own" : "other"}`}>
                  <div className="ph-chat-msg-label">
                    {isSystem ? "Auto-Delivery" : msg.sender_name || (msg.sender === "admin" ? "Support" : "Customer")}
                  </div>
                  <div className="ph-chat-msg-text">{msg.body}</div>
                </div>
              );
            })
          )}
          <div ref={bottomRef} />
        </div>

        {error && <div className="ph-chat-error">{error}</div>}

        <form className="ph-chat-form" onSubmit={sendMessage}>
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={isAdminMode ? "Reply to customer..." : "Type a message..."}
            maxLength={1000}
          />
          <button type="submit" disabled={sending || !draft.trim()}>
            {sending ? "..." : "Send"}
          </button>
        </form>
      </div>
    </div>
  );
}

export function VaultAdmin({ store }) {
  const products = store.products || [];
  const [selectedProductId, setSelectedProductId] = useState(products[0]?.id || "");
  const selectedProduct = products.find((p) => p.id === selectedProductId) || products[0];
  const variations = selectedProduct?.variations || [];
  const [selectedVariationId, setSelectedVariationId] = useState(variations[0]?.id || "");

  const [bulkText, setBulkText] = useState("");
  const [singleEmail, setSingleEmail] = useState("");
  const [singlePassword, setSinglePassword] = useState("");
  const [singleNotes, setSingleNotes] = useState("");
  const [accounts, setAccounts] = useState([]);
  const [statusFilter, setStatusFilter] = useState("available");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const vars = selectedProduct?.variations || [];
    if (!vars.some((v) => v.id === selectedVariationId)) {
      setSelectedVariationId(vars[0]?.id || "");
    }
  }, [selectedProductId, selectedProduct]);

  const loadVault = async () => {
    try {
      const res = await fetch("/api/vault", { credentials: "include", cache: "no-store" });
      if (!res.ok) return;
      const rows = await res.json();
      if (Array.isArray(rows)) setAccounts(rows);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadVault();
  }, []);

  const flash = (msg) => {
    setNotice(msg);
    setTimeout(() => setNotice(""), 3200);
  };

  const addSingle = async (e) => {
    e.preventDefault();
    if (!selectedProduct || !selectedVariationId || !singleEmail.trim()) {
      flash("Select a product/plan and enter the email or username.");
      return;
    }
    const variation = variations.find((v) => v.id === selectedVariationId);
    setSaving(true);
    try {
      const res = await fetch("/api/vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          product_id: selectedProduct.id,
          variation_id: selectedVariationId,
          product_name: selectedProduct.name,
          variation_name: variation?.name || "",
          email: singleEmail.trim(),
          password: singlePassword.trim(),
          notes: singleNotes.trim(),
        }),
      });
      if (!res.ok) throw new Error("Failed");
      setSingleEmail("");
      setSinglePassword("");
      setSingleNotes("");
      flash("Account saved to Vault.");
      await loadVault();
    } catch {
      flash("Failed to save account.");
    } finally {
      setSaving(false);
    }
  };

  const addBulk = async () => {
    const lines = bulkText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (!selectedProduct || !selectedVariationId || !lines.length) {
      flash("Paste one account per line: email, email:password, or email::Profile/PIN");
      return;
    }
    const variation = variations.find((v) => v.id === selectedVariationId);
    const parsed = lines
      .map((line) => {
        const parts = line.split(":");
        const email = (parts[0] || "").trim();
        if (!email) return null;
        return {
          product_id: selectedProduct.id,
          variation_id: selectedVariationId,
          product_name: selectedProduct.name,
          variation_name: variation?.name || "",
          email,
          password: (parts[1] || "").trim(),
          notes: parts.slice(2).join(":").trim(),
        };
      })
      .filter(Boolean);

    if (!parsed.length) {
      flash("No valid account lines found.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/vault", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ accounts: parsed }),
      });
      if (!res.ok) throw new Error("Failed");
      const data = await res.json();
      setBulkText("");
      flash(`Loaded ${data.inserted || parsed.length} account(s) into Vault.`);
      await loadVault();
    } catch {
      flash("Bulk upload failed.");
    } finally {
      setSaving(false);
    }
  };

  const removeAccount = async (id) => {
    try {
      const res = await fetch(`/api/vault?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok) {
        flash("Removed unused account.");
        await loadVault();
      }
    } catch {
      flash("Could not delete account.");
    }
  };

  const availCount = accounts.filter((a) => a.status === "available").length;
  const assignedCount = accounts.filter((a) => a.status === "assigned").length;
  const visible = accounts.filter((a) => statusFilter === "all" || a.status === statusFilter);

  return (
    <section className="admin-editor">
      <div className="section-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
        <div>
          <h2>Auto-Delivery Account Vault</h2>
          <small style={{ color: "#64748b" }}>
            Accounts loaded here are automatically delivered inside the customer&apos;s Order Chat the instant payment is verified.
          </small>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <span className="ph-vault-pill green">{availCount} Available</span>
          <span className="ph-vault-pill gray">{assignedCount} Delivered</span>
        </div>
      </div>

      {notice && <div className="admin-status active" style={{ marginBottom: 14 }}>{notice}</div>}

      <div className="ph-vault-form-card">
        <div className="ph-vault-selectors">
          <label>
            <span>Product</span>
            <select value={selectedProductId} onChange={(e) => setSelectedProductId(e.target.value)}>
              {products.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Plan / Variation</span>
            <select value={selectedVariationId} onChange={(e) => setSelectedVariationId(e.target.value)}>
              {variations.map((v) => (
                <option key={v.id} value={v.id}>{v.name} (₹{v.price})</option>
              ))}
            </select>
          </label>
        </div>

        <form className="ph-vault-single" onSubmit={addSingle}>
          <input type="text" placeholder="Email / Username" value={singleEmail} onChange={(e) => setSingleEmail(e.target.value)} />
          <input type="text" placeholder="Password (leave blank for OTP)" value={singlePassword} onChange={(e) => setSinglePassword(e.target.value)} />
          <input type="text" placeholder="Profile / PIN / Notes (optional)" value={singleNotes} onChange={(e) => setSingleNotes(e.target.value)} />
          <button type="submit" disabled={saving}>+ Add Account</button>
        </form>

        <div className="ph-vault-bulk">
          <textarea
            rows={3}
            placeholder={"Bulk paste (one per line):\nnetflix1@gmail.com (OTP code mode — reply code in Telegram)\nnetflix2@gmail.com::Profile 2 PIN 4444\nuser@gmail.com:pass123:Profile 1 PIN 1234"}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
          />
          <button type="button" className="ghost" onClick={addBulk} disabled={saving || !bulkText.trim()}>
            Load Bulk Accounts
          </button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 6, margin: "18px 0 12px", flexWrap: "wrap" }}>
        {["available", "assigned", "all"].map((st) => (
          <button
            key={st}
            type="button"
            className={statusFilter === st ? "active" : "ghost"}
            onClick={() => setStatusFilter(st)}
            style={{ fontSize: 12.5, padding: "5px 12px", textTransform: "capitalize" }}
          >
            {st}
          </button>
        ))}
        <button type="button" className="ghost" onClick={loadVault} style={{ fontSize: 12.5, padding: "5px 12px" }}>
          Refresh
        </button>
      </div>

      {loading ? (
        <p style={{ padding: 18, color: "#64748b" }}>Loading vault...</p>
      ) : visible.length === 0 ? (
        <div style={{ padding: 28, textAlign: "center", background: "#f8fafc", border: "1px dashed #cbd5e1", borderRadius: 12, color: "#64748b", fontSize: 13 }}>
          No {statusFilter} accounts in vault yet.
        </div>
      ) : (
        <div className="ph-vault-list">
          {visible.map((acc) => (
            <div key={acc.id} className={`ph-vault-item ${acc.status}`}>
              <div>
                <strong>{acc.product_name || acc.product_id}</strong>
                <span> &middot; {acc.variation_name || acc.variation_id}</span>
                <div className="ph-vault-creds">
                  <code>{acc.email}</code> {acc.password ? <>/ <code>{acc.password}</code></> : <small style={{ color: "#2563eb", fontWeight: 700 }}>&middot; OTP Sign-in Code</small>}
                  {acc.notes ? <small> ({acc.notes})</small> : null}
                </div>
                {acc.assigned_order_id && (
                  <small style={{ color: "#64748b" }}>Delivered to {acc.assigned_order_id}</small>
                )}
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span className={`ph-vault-pill ${acc.status === "available" ? "green" : "gray"}`}>
                  {acc.status}
                </span>
                {acc.status === "available" && (
                  <button type="button" className="ghost" onClick={() => removeAccount(acc.id)} style={{ fontSize: 12, padding: "4px 9px", color: "#b91c1c" }}>
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
