import { timingSafeEqual } from "node:crypto";
import { phoneDbRequest, readCookie, readJson, sendJson, signSession } from "./_shared.js";

const COOKIE_NAME = "ph_phone_session";
const MAX_AGE_SEC = 60 * 60 * 24 * 90; // 90 days

function makePhoneCookie(digits) {
  const sig = signSession(`phone:${digits}`);
  const secure = process.env.VERCEL ? "Secure; " : "";
  return `${COOKIE_NAME}=${digits}.${sig}; HttpOnly; ${secure}SameSite=Lax; Path=/; Max-Age=${MAX_AGE_SEC}`;
}

function clearPhoneCookie() {
  const secure = process.env.VERCEL ? "Secure; " : "";
  return `${COOKIE_NAME}=; HttpOnly; ${secure}SameSite=Lax; Path=/; Max-Age=0`;
}

function verifyPhoneCookie(req) {
  const raw = readCookie(req, COOKIE_NAME);
  if (!raw || !raw.includes(".")) return null;
  const [digits, sig] = raw.split(".");
  if (!digits || !/^\d{10}$/.test(digits) || !sig) return null;
  const expected = signSession(`phone:${digits}`);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return digits;
}

export default async function handler(req, res) {
  try {
    // Check persisted phone OTP session
    if (req.method === "GET") {
      const digits = verifyPhoneCookie(req);
      if (!digits) return sendJson(res, { authenticated: false, user: null }, 200);
      const uid = `phone_${digits}`;
      const phone = `+91${digits}`;
      let profile = null;
      try {
        profile = await phoneDbRequest(`/customers/${encodeURIComponent(uid)}`);
      } catch {}
      return sendJson(
        res,
        {
          authenticated: true,
          user: {
            uid,
            phoneNumber: phone,
            displayName: profile?.display_name || phone,
            email: profile?.email || null,
            whatsapp: profile?.whatsapp || phone,
            cart: Array.isArray(profile?.cart) ? profile.cart : [],
            provider: "phone_otp",
          },
        },
        200
      );
    }

    if (req.method === "POST") {
      const body = await readJson(req);
      const action = body?.action || "";

      if (action === "logout") {
        return sendJson(res, { ok: true }, 200, { "Set-Cookie": clearPhoneCookie() });
      }

      if (action === "send") {
        const digits = String(body.phone || "").replace(/\D/g, "").slice(-10);
        if (digits.length !== 10) {
          return sendJson(res, { error: "Please enter a valid 10-digit mobile number." }, 400);
        }
        const data = await phoneDbRequest("/otp/send", {
          method: "POST",
          body: JSON.stringify({ phone: digits }),
        });
        return sendJson(res, data, 200);
      }

      if (action === "verify") {
        const digits = String(body.phone || "").replace(/\D/g, "").slice(-10);
        const code = String(body.code || "").replace(/\D/g, "").trim();
        if (digits.length !== 10 || code.length !== 6) {
          return sendJson(res, { error: "Enter a valid mobile number and 6-digit OTP." }, 400);
        }
        const data = await phoneDbRequest("/otp/verify", {
          method: "POST",
          body: JSON.stringify({ phone: digits, code }),
        });
        if (!data?.ok || !data?.user) {
          return sendJson(res, { error: data?.error || "Invalid OTP code." }, 400);
        }
        return sendJson(res, data, 200, { "Set-Cookie": makePhoneCookie(digits) });
      }

      return sendJson(res, { error: "Invalid action" }, 400);
    }

    return sendJson(res, { error: "Method not allowed" }, 405);
  } catch (err) {
    let message = err?.message || "OTP service error";
    let status = 500;
    try {
      const parsed = JSON.parse(message);
      if (parsed?.error) message = parsed.error;
      if (parsed?.code === "quota-exceeded" || /wait \d+s/i.test(message)) status = 429;
      else if (/invalid|expired|requested|attempts/i.test(message)) status = 400;
    } catch {}
    return sendJson(res, { error: message }, status);
  }
}
