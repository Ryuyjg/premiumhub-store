import { createHmac, timingSafeEqual } from "node:crypto";
import { seedData } from "../src/storeData.js";

const CATALOG_KEY = "catalog";
const LARGE_DATA_IMAGE_LENGTH = 60000;

export function sendJson(res, response, status = 200, headers = {}) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json");
  if (!headers["Cache-Control"]) {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0, s-maxage=0");
    res.setHeader("CDN-Cache-Control", "no-store");
    res.setHeader("Vercel-CDN-Cache-Control", "no-store");
    res.setHeader("Pragma", "no-cache");
    res.setHeader("Expires", "0");
  }
  for (const [key, value] of Object.entries(headers)) {
    res.setHeader(key, value);
  }
  res.end(JSON.stringify(response));
}

export async function readJson(req) {
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string") return JSON.parse(req.body || "{}");

  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks).toString("utf8");
  return body ? JSON.parse(body) : {};
}

export function readCookie(req, name) {
  const header = req.headers.cookie || "";
  return header
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

export function signSession(value) {
  const secret = process.env.ADMIN_SESSION_SECRET || "local-development-secret";
  return createHmac("sha256", secret).update(value).digest("hex");
}

export function isAdmin(request) {
  const token = readCookie(request, "premium_hub_admin");
  if (!token) return false;
  const expected = signSession("admin");
  const tokenBuffer = Buffer.from(token);
  const expectedBuffer = Buffer.from(expected);
  return tokenBuffer.length === expectedBuffer.length && timingSafeEqual(tokenBuffer, expectedBuffer);
}

export function adminCookie() {
  const secure = process.env.VERCEL ? "Secure; " : "";
  return `premium_hub_admin=${signSession("admin")}; HttpOnly; ${secure}SameSite=Lax; Path=/; Max-Age=604800`;
}

export function clearAdminCookie() {
  const secure = process.env.VERCEL ? "Secure; " : "";
  return `premium_hub_admin=; HttpOnly; ${secure}SameSite=Lax; Path=/; Max-Age=0`;
}

export async function phoneDbRequest(path, options = {}) {
  const baseUrl = (process.env.PHONE_DB_URL || "https://s21fe-phone-vps.taila02813.ts.net:8443").replace(/\/$/, "");
  const apiKey = process.env.PHONE_DB_KEY || "ph_vps_9f8e7d6c5b4a3210";

  const response = await fetch(`${baseUrl}${path}`, {
    ...options,
    headers: {
      "x-api-key": apiKey,
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(await response.text());
  }

  if (response.status === 204) return null;
  return response.json();
}

let memoryCatalog = null;
let memoryCatalogTime = 0;
const MEMORY_CACHE_MS = 30000;

export async function getCatalog(forceFresh = false) {
  const now = Date.now();
  if (!forceFresh && memoryCatalog && (now - memoryCatalogTime < MEMORY_CACHE_MS)) {
    return memoryCatalog;
  }
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const doc = await phoneDbRequest("/docs/catalog");
      if (doc?.data) {
        const data = doc.data;
        memoryCatalog = data;
        memoryCatalogTime = Date.now();
        return data;
      }
    } catch {
      if (attempt === 0) await new Promise((r) => setTimeout(r, 400));
    }
  }
  return memoryCatalog || seedData;
}

function compactImage(value, label = "Premium Hub") {
  if (typeof value !== "string") return value;
  if (!value.startsWith("data:image/") || value.length <= LARGE_DATA_IMAGE_LENGTH) return value;
  const text = String(label || "Premium Hub").trim().slice(0, 16) || "Premium Hub";
  const hue = [...text].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 360;
  const background = `hsl(${hue} 72% 38%)`;
  const safeText = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
  return `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160"><rect width="160" height="160" rx="28" fill="${background}"/><text x="80" y="84" text-anchor="middle" dominant-baseline="middle" font-family="Arial, Helvetica, sans-serif" font-size="22" font-weight="800" fill="#fff">${safeText}</text></svg>`)}`;
}

export function publicCatalog(data) {
  return {
    ...data,
    settings: {
      ...data.settings,
      logoImage: compactImage(data.settings?.logoImage, data.settings?.siteName),
    },
    categories: Array.isArray(data.categories)
      ? data.categories.map((category) => ({ ...category, image: compactImage(category.image, category.name) }))
      : [],
    products: Array.isArray(data.products)
      ? data.products.map((product) => ({ ...product }))
      : [],
    offers: Array.isArray(data.offers)
      ? data.offers.map((offer) => ({ ...offer, image: compactImage(offer.image, offer.itemName || offer.title) }))
      : [],
    coupons: Array.isArray(data.coupons)
      ? data.coupons
      : [],
  };
}

export async function saveCatalog(data) {
  const savedDoc = await phoneDbRequest("/docs/catalog", {
    method: "PUT",
    body: JSON.stringify({ data }),
  });
  const saved = savedDoc?.data || data;
  memoryCatalog = saved;
  memoryCatalogTime = Date.now();
  return saved;
}
