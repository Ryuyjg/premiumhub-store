import { Component, useEffect, useMemo, useState } from "react";
import { logo, seedData, getProductRules } from "./storeData";
import "./App.css";
import "./upi.css";
import "./AdminTheme.css";
import QRCode from "qrcode";
import { PhonePeLogo, GPayLogo, PaytmLogo, BhimLogo, UpiLogo } from "./UpiLogos";
import { playSuccessChime, triggerPaymentConfetti } from "./celebration";
import { Catalog, DescriptionFeaturesBox, Icon, StoreHeader, StoreHome, StoreOffers, StoreProductCard } from "./Storefront";
import { money, stockNumber, stockLimit, isAvailable, stockText, hasAvailableVariation, whatsappUrl } from "./storefrontUtils";
import { onAuthChange, signInWithGoogle, signOutUser } from "./firebase";
import { OrderChatModal, VaultAdmin } from "./OrderDeliveryChat";

const STORE_KEY = "premium-hub-store-v2";
const CART_KEY = "premium-hub-cart-v1";

const uid = (prefix) => `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 7)}`;
const slugify = (value) => value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const isBlank = (value) => value === "" || value === null || value === undefined;
const productStockText = (product) => hasAvailableVariation(product) ? "In Stock" : "Stock Out";
const whatsappGroupUrl = (settings) => settings.whatsappGroupLink?.trim();
const setSavedStore = (data) => {
  try {
    // Store with a timestamp so we know when admin last saved locally
    localStorage.setItem(STORE_KEY, JSON.stringify({ ...data, _savedAt: Date.now() }));
  } catch {
    // Uploaded images can exceed browser storage; database saving should still continue.
  }
};

function loadCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_KEY) || "[]");
    return Array.isArray(saved) ? saved.filter(item => item && typeof item.productId === "string" && typeof item.variationId === "string" && Number.isFinite(Number(item.quantity)) && Number(item.quantity) >= 1).map(item => ({ ...item, quantity: Math.floor(Number(item.quantity)) })) : [];
  } catch {
    return [];
  }
}

function loadStore() {
  try {
    localStorage.removeItem("premium-hub-store-v1");
  } catch { }
  try {
    const saved = localStorage.getItem(STORE_KEY);
    if (!saved) return seedData;
    const { _savedAt, ...parsed } = JSON.parse(saved);
    if (!Array.isArray(parsed.categories) || !Array.isArray(parsed.products) || !Array.isArray(parsed.offers)) return seedData;
    const settings = { ...seedData.settings, ...parsed.settings };
    if (!settings.logoImage || settings.logoImage.startsWith("data:image")) {
      settings.logoImage = "/logo-icon.png";
    }
    const coupons = Array.isArray(parsed.coupons) ? parsed.coupons : seedData.coupons;
    return { ...seedData, ...parsed, settings, coupons };
  } catch {
    return seedData;
  }
}

function currentRoute() {
  if (location.hash.startsWith("#/")) {
    const path = location.hash.slice(1);
    history.replaceState(null, "", path);
    return path;
  }
  return location.pathname || "/";
}

function App() {
  const hasLocalStore = useMemo(() => {
    try {
      const saved = localStorage.getItem(STORE_KEY);
      if (!saved) return false;
      const parsed = JSON.parse(saved);
      return Array.isArray(parsed?.products) && parsed.products.length > 0;
    } catch {
      return false;
    }
  }, []);

  const [store, setStore] = useState(loadStore);
  const [cart, setCart] = useState([]);
  const [cartLoadedUid, setCartLoadedUid] = useState(null);
  const [route, setRoute] = useState(currentRoute);
  const [adminAuthed, setAdminAuthed] = useState(false);
  const [dataStatus, setDataStatus] = useState(() => hasLocalStore ? "Refreshing catalog..." : "Loading catalog...");
  const [saveStatus, setSaveStatus] = useState("");
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authMode, setAuthMode] = useState("google"); // "google" | "phone"
  const [phoneInput, setPhoneInput] = useState("");
  const [otpInput, setOtpInput] = useState("");
  const [otpConfirmation, setOtpConfirmation] = useState(null);
  const [otpSentTo, setOtpSentTo] = useState("");
  const [otpQuotaExhausted, setOtpQuotaExhausted] = useState(false);
  const [customerWhatsapp, setCustomerWhatsapp] = useState("");
  const [profileLoading, setProfileLoading] = useState(false);
  const [whatsappInput, setWhatsappInput] = useState("");
  const [whatsappError, setWhatsappError] = useState("");
  const [showSplash, setShowSplash] = useState(() => !currentRoute().startsWith("/admin"));
  const [splashFading, setSplashFading] = useState(false);
  const [timerTick, setTimerTick] = useState(() => Date.now());
  const isCatalogLoading = dataStatus === "Loading catalog...";

  useEffect(() => {
    if (!showSplash) return undefined;
    const fadeTimer = setTimeout(() => setSplashFading(true), 2550);
    const doneTimer = setTimeout(() => setShowSplash(false), 3000);
    return () => {
      clearTimeout(fadeTimer);
      clearTimeout(doneTimer);
    };
  }, [showSplash]);

  useEffect(() => {
    let active = true;
    const unsub = onAuthChange((u) => {
      if (!active) return;
      if (u?.uid) {
        setUser(u);
        setProfileLoading(true);
        setAuthLoading(false);
        fetch(`/api/customer?uid=${encodeURIComponent(u.uid)}`, { cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((profile) => {
            if (!active) return;
            if (profile?.display_name && !/^\+?\d{10,13}$/.test(profile.display_name.trim())) {
              setUser((prev) => (prev ? { ...prev, displayName: profile.display_name } : prev));
            }
            const wa = u.phoneNumber || profile?.whatsapp || "";
            setCustomerWhatsapp(wa);
            setWhatsappInput(wa.replace(/^\+91/, ""));
            const remoteCart = Array.isArray(profile?.cart) ? profile.cart : [];
            setCart(
              remoteCart
                .filter((item) => item && typeof item.productId === "string" && typeof item.variationId === "string" && Number.isFinite(Number(item.quantity)) && Number(item.quantity) >= 1)
                .map((item) => ({ ...item, quantity: Math.floor(Number(item.quantity)) }))
            );
            setCartLoadedUid(u.uid);
          })
          .catch(() => {
            if (!active) return;
            setCustomerWhatsapp(u.phoneNumber || "");
            setCart([]);
            setCartLoadedUid(u.uid);
          })
          .finally(() => {
            if (active) setProfileLoading(false);
          });
      } else {
        // Check free SIM OTP persisted session cookie before showing login gate
        fetch("/api/otp", { credentials: "include", cache: "no-store" })
          .then((r) => (r.ok ? r.json() : null))
          .then((sess) => {
            if (!active) return;
            if (sess?.authenticated && sess.user?.uid) {
              setUser(sess.user);
              setCustomerWhatsapp(sess.user.whatsapp || sess.user.phoneNumber || "");
              const remoteCart = Array.isArray(sess.user.cart) ? sess.user.cart : [];
              setCart(
                remoteCart
                  .filter((item) => item && typeof item.productId === "string" && typeof item.variationId === "string" && Number.isFinite(Number(item.quantity)) && Number(item.quantity) >= 1)
                  .map((item) => ({ ...item, quantity: Math.floor(Number(item.quantity)) }))
              );
              setCartLoadedUid(sess.user.uid);
            } else {
              setUser(null);
              setCustomerWhatsapp("");
              setCart([]);
              setCartLoadedUid(null);
            }
          })
          .catch(() => {
            if (!active) return;
            setUser(null);
            setCustomerWhatsapp("");
            setCart([]);
            setCartLoadedUid(null);
          })
          .finally(() => {
            if (active) {
              setProfileLoading(false);
              setAuthLoading(false);
            }
          });
      }
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const handleGoogleSignIn = async () => {
    setAuthError("");
    setAuthBusy(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      const code = err?.code || "";
      if (code === "auth/popup-closed-by-user") {
        setAuthError("Sign-in window was closed. Please try again.");
      } else if (code === "auth/popup-blocked") {
        setAuthError("Popup was blocked by your browser. Please allow popups and try again.");
      } else {
        setAuthError("Could not sign in with Google. Please try again.");
      }
      console.warn("Google sign-in cancelled or failed:", err?.message || err);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignOut = async () => {
    try {
      await fetch("/api/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "logout" }),
      }).catch(() => {});
      await signOutUser().catch(() => {});
      setUser(null);
      setCustomerWhatsapp("");
      setCart([]);
      setCartLoadedUid(null);
      setOtpConfirmation(null);
      setOtpInput("");
      setAuthMode("google");
    } catch (err) {
      console.warn("Sign out error:", err?.message || err);
    }
  };

  const handleSendOtp = async (e) => {
    e?.preventDefault();
    setAuthError("");
    const digits = phoneInput.replace(/\D/g, "").slice(-10);
    if (digits.length !== 10) {
      setAuthError("Enter a valid 10-digit mobile number.");
      return;
    }
    setAuthBusy(true);
    try {
      const res = await fetch("/api/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "send", phone: digits }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (res.status === 429 && /daily/i.test(data?.error || "")) {
          setOtpQuotaExhausted(true);
          setAuthMode("google");
        }
        setAuthError(data?.error || "Could not send OTP. Please try again.");
        return;
      }
      setOtpConfirmation({ phone: digits });
      setOtpSentTo(data.phone || `+91${digits}`);
      setOtpInput("");
    } catch {
      setAuthError("Could not reach OTP service. Please try Google sign-in.");
    } finally {
      setAuthBusy(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e?.preventDefault();
    if (!otpConfirmation?.phone) return;
    setAuthError("");
    const clean = otpInput.replace(/\D/g, "");
    if (clean.length !== 6) {
      setAuthError("Enter the 6-digit OTP code.");
      return;
    }
    setAuthBusy(true);
    try {
      const res = await fetch("/api/otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ action: "verify", phone: otpConfirmation.phone, code: clean }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.user) {
        setAuthError(data?.error || "Invalid OTP code. Please check and try again.");
        return;
      }
      setUser(data.user);
      setCustomerWhatsapp(data.user.whatsapp || data.user.phoneNumber || "");
      const remoteCart = Array.isArray(data.user.cart) ? data.user.cart : [];
      setCart(
        remoteCart
          .filter((item) => item && typeof item.productId === "string" && typeof item.variationId === "string" && Number.isFinite(Number(item.quantity)) && Number(item.quantity) >= 1)
          .map((item) => ({ ...item, quantity: Math.floor(Number(item.quantity)) }))
      );
      setCartLoadedUid(data.user.uid);
      setOtpConfirmation(null);
      setOtpInput("");
      setPhoneInput("");
    } catch {
      setAuthError("Could not verify OTP. Please try again.");
    } finally {
      setAuthBusy(false);
    }
  };

  useEffect(() => {
    if (!user?.uid || cartLoadedUid !== user.uid) return undefined;
    const timer = setTimeout(() => {
      fetch("/api/customer", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uid: user.uid,
          email: user.email || null,
          displayName: user.displayName || null,
          cart,
        }),
      }).catch(() => {});
    }, 250);
    return () => clearTimeout(timer);
  }, [cart, user?.uid, cartLoadedUid]);
  useEffect(() => {
    let active = true;
    const fetchFreshCatalog = () => {
      fetch(`/api/catalog?t=${Date.now()}`, {
        cache: "no-store",
        headers: {
          "Cache-Control": "no-cache",
          "Pragma": "no-cache",
        },
      })
        .then((response) => (response.ok ? response.json() : Promise.reject(new Error("Catalog API failed"))))
        .then((data) => {
          if (!active) return;
          if (data && Array.isArray(data.products)) {
            if (!data.settings?.logoImage || data.settings.logoImage.startsWith("data:image")) {
              data.settings = { ...data.settings, logoImage: "/logo-icon.png" };
            }
            setStore(data);
            setSavedStore(data);
          }
          setDataStatus("Database connected");
        })
        .catch(() => {
          if (active) setDataStatus("Using local data");
        });
    };

    fetchFreshCatalog();

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        fetchFreshCatalog();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("focus", onVisibilityChange);

    return () => {
      active = false;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", onVisibilityChange);
    };
  }, []);
  useEffect(() => {
    fetch("/api/session")
      .then((response) => response.ok ? response.json() : { authenticated: false })
      .then((data) => setAdminAuthed(Boolean(data.authenticated)))
      .catch(() => setAdminAuthed(false));
  }, []);
  useEffect(() => {
    if (!saveStatus) return undefined;
    const timer = setTimeout(() => setSaveStatus(""), 2600);
    return () => clearTimeout(timer);
  }, [saveStatus]);
  useEffect(() => {
    const onPop = () => {
      setRoute(currentRoute());
      const position = history.state?.shopScroll || 0;
      requestAnimationFrame(() => requestAnimationFrame(() => scrollTo({ top: position, behavior: "instant" })));
    };
    addEventListener("popstate", onPop);
    return () => removeEventListener("popstate", onPop);
  }, []);
  useEffect(() => {
    const timer = setInterval(() => setTimerTick(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    try {
      localStorage.removeItem("premium-hub-currency-v1");
    } catch { }
  }, []);

  const ctx = useMemo(() => buildContext(store, timerTick), [store, timerTick]);
  const cartLines = useMemo(() => hydrateCart(cart, ctx), [cart, ctx]);
  const cartCount = cartLines.reduce((sum, item) => sum + item.quantity, 0);
  const cartTotal = cartLines.reduce((sum, item) => sum + item.lineTotal, 0);
  const showStickyCart = cartCount > 0 && !route.startsWith("/cart") && !route.startsWith("/admin");
  const navigate = (path) => {
    if (path === route) { scrollTo({ top: 0, behavior: "instant" }); return; }
    history.replaceState({ ...history.state, shopScroll: window.scrollY }, "");
    history.pushState({ shopNavigation: true, shopScroll: 0 }, "", path);
    setRoute(path);
    scrollTo({ top: 0, behavior: "instant" });
  };
  const goBack = () => {
    if (history.state?.shopNavigation) history.back();
    else navigate("/");
  };
  const updateStore = async (next, successMessage = "✓ Changes saved successfully", _errorMessage = "✕ Failed to save changes. Please try again.") => {
    const updated = typeof next === "function" ? next(store) : next;
    setSaveStatus("Saving...");
    // Apply changes locally first so admin edits are not lost if the network drops.
    setStore(updated);
    setSavedStore(updated);
    try {
      const response = await fetch("/api/catalog", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify(updated),
      });
      if (!response.ok) {
        const error = new Error("Save failed");
        error.status = response.status;
        throw error;
      }
      const saved = await response.json();
      setStore(saved);
      setSavedStore(saved);
      setSaveStatus(successMessage);
    } catch (error) {
      // Keep the local changes, but make it clear that Vercel/catalog sync did not finish.
      setSaveStatus(error?.status === 401 || error?.status === 403
        ? "Admin session expired. Log in again, then press Save once more."
        : "Saved on this device only. Cloud save failed — press Save again to retry."
      );
    }
  };
  const addToCart = (productId, variationId, quantity = 1, unitPrice) => {
    const product = ctx.productById[productId];
    const variation = product?.variations.find((item) => item.id === variationId);
    if (!product?.active || !isAvailable(variation)) return false;
    const maxStock = stockLimit(variation);
    const currentQuantity = cart.find(item => item.productId === productId && item.variationId === variationId)?.quantity || 0;
    if (currentQuantity >= maxStock) return false;
    const price = unitPrice === undefined ? variation.price : Number(unitPrice);
    setCart((items) => {
      const found = items.find((item) => item.productId === productId && item.variationId === variationId);
      if (found) return items.map((item) => item === found ? { ...item, quantity: Math.min(maxStock, item.quantity + quantity), unitPrice: unitPrice === undefined ? item.unitPrice : price } : item);
      return [...items, { productId, variationId, quantity: Math.min(maxStock, Math.max(1, quantity)), unitPrice: price }];
    });
    return true;
  };
  const handleUpdateProfileName = async (newName) => {
    const clean = String(newName || "").trim().slice(0, 60);
    if (!clean || !user?.uid) return;
    setUser((prev) => (prev ? { ...prev, displayName: clean } : prev));
    const res = await fetch("/api/customer", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        uid: user.uid,
        email: user.email || null,
        displayName: clean,
        whatsapp: customerWhatsapp || user.phoneNumber || null,
      }),
    });
    if (!res.ok) throw new Error("Failed to save name");
  };

  const handleSaveWhatsapp = async (e) => {
    e.preventDefault();
    setWhatsappError("");
    const digits = whatsappInput.replace(/\D/g, "");
    if (digits.length !== 10) {
      setWhatsappError("Please enter a valid 10-digit WhatsApp number.");
      return;
    }
    const formatted = `+91${digits}`;
    try {
      if (user?.uid) localStorage.setItem(`ph-wa-${user.uid}`, formatted);
    } catch {}
    setCustomerWhatsapp(formatted);
    if (user?.uid) {
      fetch("/api/customer", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uid: user.uid,
          email: user.email || null,
          displayName: user.displayName || null,
          whatsapp: formatted,
        }),
      }).catch(() => {});
    }
  };

  const props = { store, ctx, cartLines, cart, setCart, addToCart, navigate, goBack, updateStore, adminAuthed, setAdminAuthed, dataStatus, saveStatus, setSaveStatus, setDataStatus, timerTick, isCatalogLoading, user, customerWhatsapp, onSignIn: handleGoogleSignIn, onSignOut: handleGoogleSignOut };

  const availableMarqueeItems = useMemo(
    () =>
      ctx.products
        .filter((p) => p.active && hasAvailableVariation(p))
        .map((p) => ({
          id: p.id,
          name: (p.name || "").trim(),
          image: p.image || "",
        })),
    [ctx.products]
  );

  const brandLogo = "/logo-icon-transparent.png";
  const brandName = store.settings?.siteName || "Premium Hub";

  if (!route.startsWith("/admin")) {
    if (showSplash || authLoading) {
      return (
        <div className={`ph-splash ${splashFading && !authLoading ? "is-fading" : ""}`} role="status" aria-label={`Loading ${brandName}`}>
          <div className="ph-splash-inner">
            <div className="ph-splash-glow" aria-hidden="true" />
            <img src={brandLogo} alt={brandName} className="ph-splash-logo" width="120" height="120" />
            <SplashTypewriter text="More Than Just Subscriptions" />
          </div>
        </div>
      );
    }

    if (!user) {
      return (
        <div className="ph-login-screen">
          <div className="ph-login-bg" aria-hidden="true" />
          <header className="ph-login-topbar">
            <div className="ph-login-brand">
              <img src={brandLogo} alt={brandName} width="32" height="32" />
              <span>{brandName}</span>
            </div>
          </header>

          <main className="ph-login-hero">
            <h1 className="ph-login-title">
              Your subscriptions.
              <span>All in one place.</span>
            </h1>
            <p className="ph-login-subtitle">
              Sign in with Google or mobile OTP to view your plans, track orders, and access your warranty.
            </p>

            {authMode === "google" ? (
              <div className="ph-login-methods">
                <button
                  type="button"
                  className="ph-login-google-btn"
                  onClick={handleGoogleSignIn}
                  disabled={authBusy}
                >
                  <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
                    <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                    <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                    <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                    <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                  </svg>
                  <span>{authBusy ? "Signing in..." : "Continue with Google"}</span>
                </button>
                {!otpQuotaExhausted && (
                  <>
                    <div className="ph-login-or" aria-hidden="true"><span>or</span></div>
                    <button
                      type="button"
                      className="ph-login-phone-toggle"
                      onClick={() => { setAuthError(""); setAuthMode("phone"); }}
                    >
                      Continue with Mobile OTP
                    </button>
                  </>
                )}
              </div>
            ) : (
              <div className="ph-login-methods">
                {!otpConfirmation ? (
                  <form className="ph-phone-form" onSubmit={handleSendOtp}>
                    <div className="ph-phone-input-wrap">
                      <span className="ph-phone-prefix">+91</span>
                      <input
                        type="tel"
                        inputMode="numeric"
                        placeholder="10-digit mobile number"
                        value={phoneInput}
                        onChange={(e) => setPhoneInput(e.target.value)}
                        maxLength={14}
                        autoFocus
                      />
                    </div>
                    <button type="submit" className="ph-login-otp-submit" disabled={authBusy}>
                      {authBusy ? "Sending OTP..." : "Send OTP"}
                    </button>
                  </form>
                ) : (
                  <form className="ph-phone-form" onSubmit={handleVerifyOtp}>
                    <p className="ph-otp-sent-note">Code sent to <strong>{otpSentTo}</strong></p>
                    <input
                      type="text"
                      inputMode="numeric"
                      className="ph-otp-input"
                      placeholder="Enter 6-digit OTP"
                      value={otpInput}
                      onChange={(e) => setOtpInput(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      maxLength={6}
                      autoFocus
                    />
                    <button type="submit" className="ph-login-otp-submit" disabled={authBusy}>
                      {authBusy ? "Verifying..." : "Verify & Sign In"}
                    </button>
                    <button
                      type="button"
                      className="ph-login-link-btn"
                      onClick={() => { setOtpConfirmation(null); setOtpInput(""); setAuthError(""); }}
                    >
                      Change mobile number
                    </button>
                  </form>
                )}
                <button
                  type="button"
                  className="ph-login-link-btn"
                  onClick={() => { setAuthMode("google"); setAuthError(""); }}
                >
                  &larr; Use Google Sign-In instead
                </button>
              </div>
            )}
            <div id="ph-recaptcha-container" />
            {authError && <p className="ph-login-error" role="alert">{authError}</p>}
          </main>

          {availableMarqueeItems.length > 0 && (
            <AvailableItemsMarquee items={availableMarqueeItems} />
          )}

          <footer className="ph-login-footer">
            <span>More Than Subscriptions</span>
            <span className="ph-dot" aria-hidden="true">·</span>
            <span>Secure Google Sign-In</span>
          </footer>
        </div>
      );
    }

    // Logged in with Google without a phone number -> ask for WhatsApp number once (synced across all devices!)
    if (user && !user.phoneNumber && !customerWhatsapp && !profileLoading) {
      return (
        <div className="ph-login-screen">
          <div className="ph-login-bg" aria-hidden="true" />
          <header className="ph-login-topbar">
            <div className="ph-login-brand">
              <img src={brandLogo} alt={brandName} width="32" height="32" />
              <span>{brandName}</span>
            </div>
            <button type="button" className="ph-login-link-btn" onClick={handleGoogleSignOut}>
              Sign out
            </button>
          </header>

          <main className="ph-login-hero">
            <h1 className="ph-login-title" style={{ fontSize: "clamp(30px, 6.2vw, 48px)" }}>
              Enter your
              <span>WhatsApp number.</span>
            </h1>
            <p className="ph-login-subtitle">
              Your credentials and order updates will be sent to this WhatsApp number, so please make sure you enter your correct WhatsApp number.
            </p>
            <div className="ph-login-methods">
              <form className="ph-phone-form" onSubmit={handleSaveWhatsapp}>
                <div className="ph-phone-input-wrap">
                  <span className="ph-phone-prefix">+91</span>
                  <input
                    type="tel"
                    inputMode="numeric"
                    placeholder="10-digit WhatsApp number"
                    value={whatsappInput}
                    onChange={(e) => setWhatsappInput(e.target.value.replace(/\D/g, "").slice(0, 10))}
                    maxLength={10}
                    autoFocus
                  />
                </div>
                <button type="submit" className="ph-login-otp-submit">
                  Save &amp; Continue
                </button>
              </form>
              {whatsappError && <p className="ph-login-error" role="alert">{whatsappError}</p>}
            </div>
          </main>
        </div>
      );
    }
  }

  return (
    <div className={route.startsWith("/admin") ? "admin-app" : "storefront"}>
      {!route.startsWith("/admin") && <TopAnnouncementBar settings={store.settings} />}
      <Header settings={store.settings} cartCount={cartCount} navigate={navigate} goBack={goBack} route={route} user={user} customerWhatsapp={customerWhatsapp} onSignIn={handleGoogleSignIn} onSignOut={handleGoogleSignOut} onUpdateName={handleUpdateProfileName} />
      <main className={showStickyCart ? "with-sticky-cart" : ""}>
        <RouteErrorBoundary route={route}>
          <div hidden={route !== "/"}><Home {...props} /></div>
          <div hidden={route !== "/products"}><Products {...props} /></div>
          {route.startsWith("/products/") && <Products {...props} slug={route.split("/")[2]} />}
          {route.startsWith("/categories") && <Categories {...props} slug={route.split("/")[2]} />}
          {route === "/offers" && <Offers {...props} />}
          {route === "/track" && <TrackOrder navigate={navigate} user={user} onSignIn={handleGoogleSignIn} />}
          {route.startsWith("/order/") && <OrderCompletedRoute orderId={route.split("/")[2]} navigate={navigate} user={user} />}
          {route === "/cart" && <Cart {...props} />}
          {route.startsWith("/admin") && <Admin {...props} />}
          {!(["/", "/products", "/categories", "/offers", "/track", "/cart"].includes(route) || route.startsWith("/products/") || route.startsWith("/categories/") || route.startsWith("/order/") || route.startsWith("/admin")) && <Empty title="Page not found" action={() => navigate("/")} />}
        </RouteErrorBoundary>
      </main>
      {showStickyCart && (
        <StickyCartButton count={cartCount} total={cartTotal} settings={store.settings} navigate={navigate} />
      )}
      {!route.startsWith("/admin") && <Footer settings={store.settings} />}
    </div>
  );
}

function SplashTypewriter({ text = "More Than Just Subscriptions" }) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    let intervalId;
    const startTimer = setTimeout(() => {
      intervalId = setInterval(() => {
        setCount((prev) => {
          if (prev >= text.length) {
            clearInterval(intervalId);
            return prev;
          }
          return prev + 1;
        });
      }, 46);
    }, 250);

    return () => {
      clearTimeout(startTimer);
      if (intervalId) clearInterval(intervalId);
    };
  }, [text]);

  return (
    <p className="ph-splash-tagline" aria-label={text}>
      <span className="ph-type-text">{text.slice(0, count)}</span>
      <span className="ph-type-caret" aria-hidden="true" />
    </p>
  );
}

function AvailableItemsMarquee({ items }) {
  const rowOneBase = items.filter((_, i) => i % 2 === 0);
  const rowTwoBase = items.filter((_, i) => i % 2 === 1);

  const ensureEnough = (arr) => {
    if (arr.length === 0) return [];
    let out = [...arr];
    while (out.length < 8) {
      out = out.concat(arr);
    }
    return out;
  };

  const row1 = ensureEnough(rowOneBase.length ? rowOneBase : items);
  const row2 = ensureEnough(rowTwoBase.length ? rowTwoBase : items);

  const renderPill = (item, key) => (
    <div className="ph-marquee-pill" key={key}>
      {item.image ? (
        <span className="ph-marquee-icon">
          <img src={item.image} alt={item.name} loading="eager" decoding="async" />
        </span>
      ) : (
        <span className="ph-marquee-icon ph-marquee-icon-fallback" aria-hidden="true">
          {item.name.slice(0, 1).toUpperCase()}
        </span>
      )}
      <span className="ph-marquee-name">{item.name}</span>
    </div>
  );

  return (
    <section className="ph-marquee-section" aria-label="Available subscriptions">
      <div className="ph-marquee-row">
        <div className="ph-marquee-track ph-marquee-left">
          {row1.map((item, idx) => renderPill(item, `r1a-${item.id}-${idx}`))}
          {row1.map((item, idx) => renderPill(item, `r1b-${item.id}-${idx}`))}
        </div>
      </div>
      <div className="ph-marquee-row">
        <div className="ph-marquee-track ph-marquee-right">
          {row2.map((item, idx) => renderPill(item, `r2a-${item.id}-${idx}`))}
          {row2.map((item, idx) => renderPill(item, `r2b-${item.id}-${idx}`))}
        </div>
      </div>
    </section>
  );
}

class RouteErrorBoundary extends Component {
  state = { failed: false, route: null };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  static getDerivedStateFromProps(props, state) {
    return props.route !== state.route ? { failed: false, route: props.route } : null;
  }

  render() {
    if (this.state.failed) {
      return (
        <section className="section page-top">
          <h1>Page needs attention</h1>
          <p className="muted">This page could not load one catalog item. Please refresh or check the admin data.</p>
        </section>
      );
    }
    return this.props.children;
  }
}

function parseDateBoundary(dateStr, isEnd = false) {
  if (!dateStr || typeof dateStr !== "string") return null;
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return new Date(trimmed + (isEnd ? "T23:59:59.999" : "T00:00:00.000"));
  }
  const d = new Date(trimmed);
  return isNaN(d.getTime()) ? null : d;
}

function buildContext(store, timestamp) {
  const now = new Date(timestamp);
  const categories = [...store.categories].filter((c) => c.active).sort((a, b) => a.order - b.order);
  const products = [...store.products]
    .filter((p) => p.active && categories.some((c) => c.id === p.categoryId))
    .sort((a, b) => {
      const aInStock = hasAvailableVariation(a);
      const bInStock = hasAvailableVariation(b);
      if (aInStock !== bInStock) return aInStock ? -1 : 1;
      return (a.order || 0) - (b.order || 0);
    });

  const activeOffers = store.offers.filter((offer) => {
    if (!offer.active) return false;
    const start = parseDateBoundary(offer.startDate, false);
    const end = parseDateBoundary(offer.endDate, true);
    if (start && start > now) return false;
    if (end && end < now) return false;
    return true;
  });

  return {
    categories,
    products,
    activeOffers,
    categoryById: Object.fromEntries(categories.map((c) => [c.id, c])),
    productById: Object.fromEntries(products.map((p) => [p.id, p])),
  };
}

function hydrateCart(cart, ctx) {
  return cart.map((item) => {
    const product = ctx.productById[item.productId];
    const variation = product?.variations.find((v) => v.id === item.variationId);
    if (!product || !variation) return null;
    const savedPrice = Number(item.unitPrice);
    const unitPrice = Number.isFinite(savedPrice) && savedPrice >= 0 ? savedPrice : Number(variation.price);
    const quantity = Math.min(Math.max(1, Number(item.quantity) || 1), stockLimit(variation));
    return {
      ...item,
      quantity,
      unitPrice,
      product,
      variation,
      lineTotal: unitPrice * quantity,
      purchasable: product.active && isAvailable(variation) && quantity <= stockLimit(variation)
    };
  }).filter(Boolean);
}


function TopAnnouncementBar({ settings }) {
  const [closed, setClosed] = useState(false);
  if (closed || settings?.showAnnouncement === false || !settings?.announcementText?.trim()) return null;
  return (
    <aside className="top-announcement-bar" role="banner">
      <div className="announcement-content">
        <span className="announcement-badge">FLASH SALE</span>
        <span className="announcement-text">{settings.announcementText}</span>
      </div>
      <button
        type="button"
        className="announcement-close-btn"
        onClick={() => setClosed(true)}
        aria-label="Dismiss banner"
      >
        ✕
      </button>
    </aside>
  );
}

function HowItWorks() {
  const steps = [
    {
      num: "01",
      icon: "📱",
      title: "Choose Your Plan",
      desc: "Select your favorite OTT, AI or digital tool subscription and choose your duration.",
    },
    {
      num: "02",
      icon: "⚡",
      title: "Fast UPI Payment",
      desc: "Pay in 5 seconds via PhonePe, GPay, Paytm or scan QR with zero extra fee.",
    },
    {
      num: "03",
      icon: "🚀",
      title: "Instant Delivery & Warranty",
      desc: "Receive login credentials directly on WhatsApp with 100% replacement guarantee.",
    },
  ];

  return (
    <section className="how-it-works-section">
      <div className="section-title-wrap">
        <span className="section-pill">HOW IT WORKS</span>
        <h2>Get Your Subscription in 3 Simple Steps</h2>
        <p>Zero complicated setups. Verified delivery directly to your WhatsApp.</p>
      </div>
      <div className="how-steps-grid">
        {steps.map((s) => (
          <div key={s.num} className="how-step-card">
            <div className="how-step-header">
              <span className="how-step-icon">{s.icon}</span>
              <span className="how-step-num">{s.num}</span>
            </div>
            <h3>{s.title}</h3>
            <p>{s.desc}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

function SmartFaq() {
  const [openIndex, setOpenIndex] = useState(null);

  // Structural FAQ container with minimal placeholder ready for user questions
  const faqs = [
    {
      q: "Frequently Asked Questions",
      a: "Our support team is available 24/7 on WhatsApp (+91 7012958322) to assist you with any questions about plans, delivery, or warranty.",
    },
  ];

  return (
    <section className="smart-faq-section" id="faq">
      <div className="section-title-wrap">
        <span className="section-pill">NEED HELP?</span>
        <h2>Frequently Asked Questions</h2>
        <p>Everything you need to know about our digital subscriptions.</p>
      </div>
      <div className="faq-accordion">
        {faqs.map((f, i) => {
          const isOpen = openIndex === i;
          return (
            <div key={i} className={`faq-item ${isOpen ? "open" : ""}`}>
              <button
                type="button"
                className="faq-question-btn"
                onClick={() => setOpenIndex(isOpen ? null : i)}
              >
                <span>{f.q}</span>
                <span className="faq-toggle-icon">{isOpen ? "−" : "+"}</span>
              </button>
              {isOpen && (
                <div className="faq-answer-content">
                  <p>{f.a}</p>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
function Header(props) {
  if (!props.route.startsWith("/admin")) return <StoreHeader {...props} />;
  return <header className="site-header"><button className="brand" onClick={() => props.navigate("/")}>{props.settings.siteName}</button></header>;
}

function StickyCartButton({ count, total, navigate }) {
  return <button className="sticky-cart-cta" onClick={() => navigate("/cart")}><span>View cart ({count}) <Icon name="arrow" size={17} /></span><strong>{money(total)}</strong></button>;
}

function Home(props) {
  return (
    <>
      <StoreHome {...props} />
      <div className="shop-container" style={{ paddingTop: 0 }}>
        <HowItWorks />
        <SmartFaq />
      </div>
    </>
  );
}
function CategoryGrid({ categories, navigate }) {
  return <div className="category-grid">{categories.map((category) => <button className="category-card" key={category.id} onClick={() => navigate(`/categories/${category.slug}`)}><img src={category.image} alt={category.name} loading="lazy" decoding="async" /><strong>{category.name}</strong><span>{category.description}</span></button>)}</div>;
}

function ProductGrid({ products, ctx, addToCart, cart, navigate }) {
  return <div className="shop-product-grid">{products.map((product) => <ProductCard key={product.id} product={product} category={ctx.categoryById[product.categoryId]} addToCart={addToCart} cart={cart} navigate={navigate} />)}</div>;
}

function ProductCard(props) {
  return <StoreProductCard {...props} />;
}

function Products({ store, ctx, slug, addToCart, cart, navigate, isCatalogLoading }) {
  if (slug) return isCatalogLoading ? <section className="section page-top"><ProductSkeletonGrid /></section> : <ProductDetails key={slug} product={ctx.products.find((p) => p.slug === slug)} ctx={ctx} addToCart={addToCart} cart={cart} navigate={navigate} />;
  return <Catalog page ctx={ctx} settings={store.settings} addToCart={addToCart} cart={cart} navigate={navigate} isCatalogLoading={isCatalogLoading} />;
}

function ProductDetails({ product, ctx, addToCart, cart = [], navigate }) {
  const [variationId, setVariationId] = useState(product?.variations.find((v) => isAvailable(v))?.id || product?.variations[0]?.id);
  const [quantity, setQuantity] = useState(1);
  const [added, setAdded] = useState(false);
  const [bundleAdded, setBundleAdded] = useState(false);

  // Smart 1-Click Frequently Bought Together Bundle
  const addonProduct = useMemo(() => {
    if (!product || !ctx.products) return null;
    const nameLower = (product.name || "").toLowerCase();
    const slugLower = (product.slug || "").toLowerCase();

    // If Netflix -> specifically recommend Spotify
    if (nameLower.includes("netflix") || slugLower.includes("netflix")) {
      const sp = ctx.products.find((p) => p.slug?.includes("spotify") || p.name?.toLowerCase().includes("spotify"));
      if (sp && sp.active && hasAvailableVariation(sp)) return sp;
    }
    // If Spotify -> recommend Netflix or YouTube
    if (nameLower.includes("spotify") || slugLower.includes("spotify")) {
      const nf = ctx.products.find((p) => (p.slug?.includes("netflix") || p.slug?.includes("youtube") || p.name?.toLowerCase().includes("netflix")) && hasAvailableVariation(p));
      if (nf && nf.active) return nf;
    }
    // If OTT -> recommend Spotify or YouTube
    if (product.categoryId === "ott") {
      const sp = ctx.products.find((p) => p.categoryId === "music" && p.id !== product.id && hasAvailableVariation(p));
      if (sp && sp.active) return sp;
    }
    // If AI (ChatGPT, Claude) -> recommend Canva Pro or another productivity tool
    if (product.categoryId === "ai") {
      const cv = ctx.products.find((p) => (p.slug?.includes("canva") || p.categoryId === "editing" || p.categoryId === "productivity") && p.id !== product.id && hasAvailableVariation(p));
      if (cv && cv.active) return cv;
    }
    // Default fallback: any active popular product in another category
    return ctx.products.find((p) => p.id !== product.id && p.active && hasAvailableVariation(p));
  }, [product, ctx.products]);

  const addonVariation = useMemo(() => {
    if (!addonProduct) return null;
    return lowestVariation(addonProduct) || addonProduct.variations?.[0];
  }, [addonProduct]);

  if (!product) return <Empty title="Product not found" action={() => navigate("/products")} />;
  const selected = product.variations.find((v) => v.id === variationId);
  const inCart = cart.find(item => item.productId === product.id && item.variationId === selected?.id)?.quantity || 0;
  const maxQuantity = Math.max(0, stockLimit(selected) - inCart);
  const canBuy = product.active && isAvailable(selected) && maxQuantity > 0;
  return (
    <section className="detail page-top">
      <div className="detail-image image-wrap">
        <img src={product.image} alt={`${product.name} logo`} decoding="async" fetchPriority="high" />
        {!hasAvailableVariation(product) && <span className="stock-badge">Stock Out</span>}
      </div>
      <div>
        <span className="pill">{ctx.categoryById[product.categoryId]?.name}</span><h1>{product.name}</h1>
        <span className={hasAvailableVariation(product) ? "stock detail-stock" : "stock out detail-stock"}>{productStockText(product)}</span>
        <DescriptionFeaturesBox product={product} rules={getProductRules(product)} />
        <h2>Choose a plan</h2>
        <div className="plans">{product.variations.map((v) => {
          const stocked = isAvailable(v);
          const isSelected = variationId === v.id;
          return (
            <button disabled={!stocked} className={isSelected ? "plan active" : "plan"} key={v.id} onClick={() => stocked && setVariationId(v.id)}>
              <span className="plan-radio" aria-hidden="true" />
              <div className="plan-meta">
                <span className="plan-name">{v.name}</span>
                {v.shortDescription && <small className="plan-desc">{v.shortDescription}</small>}
              </div>
              <div className="plan-pricing">
                <strong>{money(v.price)}</strong>
                <span className={stocked ? "plan-stock" : "plan-stock out"}>{stockText(v)}</span>
              </div>
            </button>
          );
        })}</div>
        <div className="quantity"><button onClick={() => setQuantity(Math.max(1, quantity - 1))}>-</button><b>{quantity}</b><button disabled={quantity >= maxQuantity} onClick={() => setQuantity(Math.min(maxQuantity, quantity + 1))}>+</button></div>
        <div className="actions"><button disabled={!canBuy} onClick={() => { if (addToCart(product.id, selected.id, quantity)) setAdded(true); }}>Add to cart</button>{cart.length > 0 && <button className="ghost" onClick={() => navigate("/cart")}>View cart</button>}</div>
        {added && <p className="detail-added" role="status">Added to cart. You can keep shopping or open your cart.</p>}

        {/* ── 1-Click Frequently Bought Together Bundle ── */}
        {addonProduct && addonVariation && (
          <div className="bundle-upsell-card">
            <div className="bundle-upsell-badge">🔥 Frequently Bought Together</div>
            <div className="bundle-upsell-content">
              <img src={addonProduct.image} alt={addonProduct.name} className="bundle-upsell-img" />
              <div className="bundle-upsell-text">
                <strong>Add {addonProduct.name} ({addonVariation.name})</strong>
                <span>Get it for just <strong>{money(addonVariation.price)}</strong> extra!</span>
              </div>
              <button
                type="button"
                className="bundle-upsell-btn"
                onClick={() => {
                  if (addToCart(addonProduct.id, addonVariation.id, 1)) {
                    setBundleAdded(true);
                    setTimeout(() => setBundleAdded(false), 2200);
                  }
                }}
              >
                {bundleAdded ? "✓ Added to Cart!" : `+ Add for ${money(addonVariation.price)}`}
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
function Categories({ ctx, slug, navigate, store, addToCart, cart, isCatalogLoading }) {
  const category = slug ? ctx.categories.find((c) => c.slug === slug) : null;
  if (category) return <section className="section page-top category-page"><div className="category-hero"><img src={category.image} alt={`${category.name} logo`} /><div><h1>{category.name}</h1><p>{category.description}</p></div></div>{isCatalogLoading ? <ProductSkeletonGrid /> : <ProductGrid products={ctx.products.filter((p) => p.categoryId === category.id)} ctx={ctx} settings={store.settings} addToCart={addToCart} cart={cart} navigate={navigate} />}</section>;
  return <section className="section page-top"><h1>Categories</h1><CategoryGrid categories={ctx.categories} navigate={navigate} /></section>;
}

function Offers({ ctx, store, timerTick, isCatalogLoading }) {
  return (
    <section className="section page-top offers-page">
      <div className="offers-hero">
        <div>
          <span>Limited deals</span>
          <h1>Today&apos;s best offers</h1>
          <p>Special bundles and discounted plans ready to order on WhatsApp.</p>
        </div>
        <strong>{ctx.activeOffers.length} live {ctx.activeOffers.length === 1 ? "offer" : "offers"}</strong>
      </div>
      {isCatalogLoading ? <ProductSkeletonGrid /> : <OfferGrid offers={ctx.activeOffers} settings={store.settings} timerTick={timerTick} />}
    </section>
  );
}

function ProductSkeletonGrid() {
  return <div className="shop-product-grid" aria-label="Loading products">{Array.from({ length: 6 }).map((_, index) => <div className="shop-product-skeleton" key={index} />)}</div>;
}

function OfferGrid({ offers, settings }) {
  if (!offers.length) return <Empty title="New deals are on the way" />;
  return <StoreOffers offers={offers} settings={settings} />;
}

const UPI_ID = "anshidop@upi";
const MERCHANT_NAME = "Premium Hub";
const SUPPORT_PHONE = "+917012958322";
const SUPPORT_PHONE_CLEAN = "917012958322";

function getUpiLink(app, amount, orderId) {
  const isAndroid = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
  const isIOS = typeof navigator !== "undefined" && /iPhone|iPad|iPod/i.test(navigator.userAgent);
  const amt = Number(amount).toFixed(2);
  const note = orderId ? `Order ${orderId}` : "Order";
  const base = `pa=${encodeURIComponent(UPI_ID)}&pn=${encodeURIComponent(MERCHANT_NAME)}&am=${encodeURIComponent(amt)}&cu=INR&tn=${encodeURIComponent(note)}`;

  if (isAndroid) {
    if (app === "phonepe") {
      return `intent://pay?${base}#Intent;scheme=upi;package=com.phonepe.app;end`;
    }
    if (app === "gpay") {
      return `intent://pay?${base}#Intent;scheme=upi;package=com.google.android.apps.nbu.paisa.user;end`;
    }
    if (app === "paytm") {
      return `intent://pay?${base}#Intent;scheme=upi;package=net.one97.paytm;end`;
    }
    if (app === "bhim") {
      return `intent://pay?${base}#Intent;scheme=upi;package=in.org.npci.upiapp;end`;
    }
    return `upi://pay?${base}`;
  }

  if (isIOS) {
    if (app === "phonepe") return `phonepe://pay?${base}`;
    if (app === "gpay") return `gpay://upi/pay?${base}`;
    if (app === "paytm") return `paytmmp://pay?${base}`;
    if (app === "bhim") return `bhim://upi/pay?${base}`;
    return `upi://pay?${base}`;
  }

  if (app === "phonepe") return `phonepe://pay?${base}`;
  if (app === "gpay") return `tez://upi/pay?${base}`;
  if (app === "paytm") return `paytmmp://pay?${base}`;
  if (app === "bhim") return `bhim://upi/pay?${base}`;
  return `upi://pay?${base}`;
}

function OrderCompletedClaimScreen({ orderId, items, total, onBackToStore, user }) {
  const [showReceiptModal, setShowReceiptModal] = useState(false);
  const [showOrderChat, setShowOrderChat] = useState(false);

  useEffect(() => {
    playSuccessChime();
    triggerPaymentConfetti();
  }, []);

  const itemsList = Array.isArray(items) ? items : [];
  const itemsText = itemsList
    .map(
      (i) =>
        `• ${i.product?.name || i.name} (${i.variation?.name || i.variation || "Plan"}) x${i.quantity || i.qty || 1} — ${money(i.lineTotal || i.price)}`
    )
    .join("\n");

  const waMessage = [
    `Hello Premium Hub!`,
    ``,
    `Payment Confirmed ✅`,
    `Order ID: ${orderId || "PAID"}`,
    ``,
    `Items:`,
    itemsText || "• Subscription Order",
    ``,
    `Total Paid: ${money(total)}`,
    `Status: Payment Verified`,
    ``,
    `Please send my subscription credentials here. Thank you!`,
  ].join("\n");

  const waUrl = `https://wa.me/${SUPPORT_PHONE_CLEAN}?text=${encodeURIComponent(waMessage)}`;

  return (
    <div className="claim-card">
      <span className="claim-icon">🎉</span>
      <h2 className="claim-title">Payment Confirmed & Verified!</h2>
      <p className="claim-subtitle">
        Your payment is verified. Tap the WhatsApp button below to receive your credentials immediately with your order details pre-filled.
      </p>

      <div className="claim-details-box">
        <div className="claim-order-header">
          <span className="claim-order-id">Order Ref: {orderId || "Verified"}</span>
          <span className="claim-verified-pill">PAID ✅</span>
        </div>

        {itemsList.map((item, idx) => (
          <div key={idx} className="claim-item-row">
            <span>
              <strong>{item.product?.name || item.name}</strong> &middot; {item.variation?.name || item.variation} x {item.quantity || item.qty || 1}
            </span>
            <strong>{money(item.lineTotal || item.price)}</strong>
          </div>
        ))}

        <div className="claim-total-row">
          <span>Total Paid</span>
          <span>{money(total)}</span>
        </div>
      </div>

      <a
        href={waUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="claim-wa-btn"
      >
        <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z" />
        </svg>
        <span>Get Credentials on WhatsApp</span>
      </a>

      {showOrderChat && orderId && (
        <OrderChatModal
          orderId={orderId}
          user={user}
          onClose={() => setShowOrderChat(false)}
          title="Order Chat"
        />
      )}

      {/* 📄 Official Warranty Receipt Button */}
      <button
        type="button"
        className="receipt-action-btn"
        onClick={() => setShowReceiptModal(true)}
      >
        📄 View & Download Official Warranty Receipt
      </button>

      <div className="claim-support-note">
        Support Number: <strong className="claim-support-phone">{SUPPORT_PHONE}</strong>
        <br />
        Your order ID, products, and verified payment total will be sent automatically.
      </div>

      {itemsList.length > 0 && (
        <div style={{ marginTop: 14, padding: "12px 14px", background: "#fffbeb", border: "1px solid #fde68a", borderRadius: 10, textAlign: "left" }}>
          <strong style={{ display: "block", fontSize: "13px", color: "#92400e", marginBottom: 6 }}>Important Rules</strong>
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: "12px", color: "#78350f", lineHeight: 1.55 }}>
            {[...new Set(itemsList.flatMap((i) => getProductRules(i.product || i)))].map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </div>
      )}

      {onBackToStore && (
        <button
          type="button"
          onClick={onBackToStore}
          className="ghost"
          style={{ marginTop: 16, fontSize: "0.88rem" }}
        >
          &larr; Continue Shopping
        </button>
      )}

      {/* ── Official Printable Warranty Receipt Modal ── */}
      {showReceiptModal && (
        <div className="receipt-modal-backdrop" onClick={() => setShowReceiptModal(false)}>
          <div className="receipt-paper" onClick={(e) => e.stopPropagation()}>
            <div className="receipt-header">
              <span>Official Warranty Certificate</span>
              <h3>PREMIUM HUB</h3>
              <small style={{ color: "#64748b" }}>Order & Warranty Receipt</small>
            </div>

            <div className="receipt-row">
              <span>Order Ref:</span>
              <strong>{orderId || "VERIFIED"}</strong>
            </div>
            <div className="receipt-row">
              <span>Date of Purchase:</span>
              <strong>{new Date().toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}</strong>
            </div>
            <div className="receipt-row">
              <span>Payment Status:</span>
              <strong style={{ color: "#16a34a" }}>PAID & VERIFIED ✅</strong>
            </div>

            <hr style={{ border: "none", borderTop: "1px dashed #e2e8f0", margin: "12px 0" }} />

            <div style={{ marginBottom: 12 }}>
              <span style={{ fontSize: "0.8rem", color: "#64748b", textTransform: "uppercase", fontWeight: 700, display: "block", marginBottom: 6 }}>
                Purchased Subscriptions:
              </span>
              {itemsList.map((item, idx) => (
                <div key={idx} className="receipt-row">
                  <span>{item.product?.name || item.name} ({item.variation?.name || item.variation}) x {item.quantity || item.qty || 1}</span>
                  <strong>{money(item.lineTotal || item.price)}</strong>
                </div>
              ))}
            </div>

            <div className="receipt-row" style={{ borderTop: "1.5px solid #0f172a", paddingTop: 8, fontSize: "1rem" }}>
              <strong>Total Paid</strong>
              <strong>{money(total)}</strong>
            </div>

            <div className="receipt-warranty-box">
              <h4>🛡️ 100% Replacement Warranty</h4>
              <p>
                This subscription is covered under our 100% replacement guarantee throughout the validity of your plan. In case of any credential or profile issue, instant replacement is guaranteed via WhatsApp (+91 7012958322).
              </p>
            </div>

            <button type="button" className="receipt-print-btn" onClick={() => window.print()}>
              🖨️ Print / Save as PDF
            </button>
            <button
              type="button"
              className="ghost"
              style={{ width: "100%", marginTop: 8 }}
              onClick={() => setShowReceiptModal(false)}
            >
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
const QR_EXPIRY_SECONDS = 120;

function UpiPaymentCheckout({ cartLines, total, user, onSuccess, onCancel }) {
  const [step, setStep] = useState("active");
  const [orderId, setOrderId] = useState(null);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState("");
  const [showQrOnMobile, setShowQrOnMobile] = useState(false);
  const [copiedVpa, setCopiedVpa] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [secondsLeft, setSecondsLeft] = useState(QR_EXPIRY_SECONDS);
  const [sessionNonce, setSessionNonce] = useState(0);

  // Subtract unique random paise (0.01 - 0.99) per session so amount is always LOWER than order total (e.g. ₹99 → ₹98.01–₹98.99)
  const payableTotal = useMemo(() => {
    const base = Number(total) || 0;
    if (base <= 1) return Number(base.toFixed(2));
    const paise = (Math.floor(Math.random() * 99) + 1) / 100;
    return Number((base - paise).toFixed(2));
  }, [total, sessionNonce]);

  const formatPayable = (amt) => `₹${Number(amt || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const isMobile = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod|webOS|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);

  // Register order session immediately (and whenever user regenerates expired QR)
  useEffect(() => {
    let active = true;
    fetch("/api/orders", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: cartLines.map((i) => ({
          productId: i.product.id,
          variationId: i.variation.id,
          name: i.product.name,
          variation: i.variation.name,
          qty: i.quantity,
          quantity: i.quantity,
          price: i.lineTotal,
        })),
        total: payableTotal,
        customerName: `${user?.displayName || user?.email || "Customer"}${user?.phoneNumber || (user?.uid && localStorage.getItem(`ph-wa-${user.uid}`)) ? ` (${user?.phoneNumber || localStorage.getItem(`ph-wa-${user.uid}`)})` : ""}`,
        customerEmail: user?.email || null,
        customerUid: user?.uid || null,
        upiApp: isMobile ? "mobile_upi" : "qr_scan",
      }),
    })
      .then((res) => res.json())
      .then((data) => {
        if (active && data.id) {
          setOrderId(data.id);
          try {
            localStorage.setItem("premium-hub-last-order", data.id);
          } catch { }
        }
      })
      .catch((err) => console.error("Auto order creation error:", err));

    return () => {
      active = false;
    };
  }, [sessionNonce, payableTotal]);

  // Generate dynamic QR code
  useEffect(() => {
    const note = orderId ? `Order ${orderId}` : "Order";
    const uri = `upi://pay?pa=${encodeURIComponent(UPI_ID)}&pn=${encodeURIComponent(MERCHANT_NAME)}&am=${encodeURIComponent(Number(payableTotal).toFixed(2))}&cu=INR&tn=${encodeURIComponent(note)}`;
    QRCode.toDataURL(uri, {
      width: 260,
      margin: 1,
      color: { dark: "#0f172a", light: "#ffffff" },
      errorCorrectionLevel: "M",
    })
      .then(setQrCodeDataUrl)
      .catch((err) => console.error("QR Code Error:", err));
  }, [payableTotal, orderId]);

  // 2-minute QR session timer
  useEffect(() => {
    if (step !== "active") return;
    if (secondsLeft <= 0) {
      setStep("expired");
      return;
    }
    const timer = setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [step, secondsLeft]);

  const regenerateQr = () => {
    setOrderId(null);
    setQrCodeDataUrl("");
    setSecondsLeft(QR_EXPIRY_SECONDS);
    setStep("active");
    setSessionNonce((n) => n + 1);
  };

  // Background poller
  useEffect(() => {
    if (step !== "active" || !orderId) return;
    let active = true;

    const poll = async () => {
      try {
        const res = await fetch(`/api/orders?id=${encodeURIComponent(orderId)}`, { cache: "no-store" });
        if (!res.ok) return;
        const data = await res.json();
        if (!active) return;
        if (data.status === "confirmed") {
          playSuccessChime();
          triggerPaymentConfetti();
          setStep("done");
          onSuccess({ id: orderId, items: cartLines, total: payableTotal });
        } else if (data.status === "rejected") {
          setStep("failed");
          setStatusMsg("Payment was declined or timed out. Please contact us on WhatsApp.");
        }
      } catch { }
    };

    poll();
    const interval = setInterval(poll, 3000);
    return () => {
      active = false;
      clearInterval(interval);
    };
  }, [step, orderId, onSuccess]);

  const handleAppClick = (app) => {
    const link = getUpiLink(app, payableTotal, orderId);
    window.location.href = link;
  };

  const copyVpa = () => {
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(UPI_ID);
      setCopiedVpa(true);
      setTimeout(() => setCopiedVpa(false), 2000);
    }
  };

  const formatTimer = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m.toString().padStart(2, "0")}:${s.toString().padStart(2, "0")}`;
  };

  if (step === "done") {
    return (
      <OrderCompletedClaimScreen
        orderId={orderId}
        items={cartLines}
        total={payableTotal}
        onBackToStore={onCancel}
        user={user}
      />
    );
  }

  if (step === "expired") {
    return (
      <div className="upi-result upi-failed">
        <span className="upi-result-icon">&#x23F1;</span>
        <h3>QR Code Expired (2 Min Limit)</h3>
        <p>For your security, this payment QR expired after 2 minutes. Generate a fresh QR code to pay, or return to cart.</p>
        <div style={{ display: "flex", gap: 10, justifyContent: "center", flexWrap: "wrap", marginTop: 14 }}>
          <button type="button" className="upi-toggle-btn" onClick={regenerateQr} style={{ background: "#2563eb", color: "#fff", borderColor: "#2563eb" }}>
            🔄 Generate New QR
          </button>
          <button type="button" className="upi-toggle-btn" onClick={onCancel}>
            &larr; Return to Cart
          </button>
        </div>
      </div>
    );
  }

  if (step === "failed") {
    return (
      <div className="upi-result upi-failed">
        <span className="upi-result-icon">&#x274C;</span>
        <h3>Payment Declined</h3>
        <p>{statusMsg || "We could not verify your payment. Please try again or reach out on WhatsApp."}</p>
        <button type="button" className="upi-toggle-btn" onClick={onCancel} style={{ marginTop: 12 }}>
          &larr; Return to Cart
        </button>
      </div>
    );
  }

  return (
    <div className="upi-checkout">
      <div className="upi-checkout-header">
        <h3>Fast UPI Payment</h3>
        <p>Auto-detecting payment &middot; Zero transaction fee</p>
        <div className="upi-amount-pill">
          <span>Amount:</span>
          <strong>{formatPayable(payableTotal)}</strong>
        </div>
      </div>

      <div style={{ textAlign: "center" }}>
        <div className="upi-live-status">
          <span className="upi-pulse-dot" />
          <span>Waiting for payment...</span>
        </div>
        <div className="upi-timer-badge">
          Session expires in <strong>{formatTimer(secondsLeft)}</strong>
        </div>
      </div>

      <div className="upi-qr-card">
        <div className="upi-qr-image-wrap">
          {qrCodeDataUrl ? (
            <img src={qrCodeDataUrl} alt="UPI QR Code" className="upi-qr-img" />
          ) : (
            <div style={{ width: 210, height: 210, display: "flex", alignItems: "center", justifyContent: "center" }}>
              <span>Generating secure QR...</span>
            </div>
          )}
          <span className="upi-qr-badge">{formatPayable(payableTotal)}</span>
        </div>

        <p className="upi-qr-hint">Scan with any UPI app to pay</p>
        <p className="upi-qr-subtext">PhonePe, Google Pay, Paytm, CRED or BHIM</p>

        <div className="upi-vpa-copy-row">
          <span>UPI ID: <strong>{UPI_ID}</strong></span>
          <button type="button" className="upi-vpa-copy-btn" onClick={copyVpa}>
            {copiedVpa ? "Copied!" : "Copy"}
          </button>
        </div>
      </div>

      {!isMobile && (
        <div>
          <div className="upi-apps-label">
            Or Pay Directly on this Device
          </div>
          <div className="upi-apps-grid">
            <button
              type="button"
              className="upi-app-btn"
              onClick={() => handleAppClick("phonepe")}
            >
              <PhonePeLogo size={32} />
              <span>PhonePe</span>
            </button>

            <button
              type="button"
              className="upi-app-btn"
              onClick={() => handleAppClick("gpay")}
            >
              <GPayLogo size={32} />
              <span>GPay</span>
            </button>

            <button
              type="button"
              className="upi-app-btn"
              onClick={() => handleAppClick("paytm")}
            >
              <PaytmLogo size={32} />
              <span>Paytm</span>
            </button>

            <button
              type="button"
              className="upi-app-btn"
              onClick={() => handleAppClick("bhim")}
            >
              <BhimLogo size={32} />
              <span>BHIM</span>
            </button>

            <button
              type="button"
              className="upi-app-btn"
              onClick={() => handleAppClick("upi")}
            >
              <UpiLogo size={32} />
              <span>Any UPI</span>
            </button>
          </div>
        </div>
      )}

      <p className="upi-auto-hint">
        Do not refresh or close this tab. Once paid, the screen confirms automatically.
      </p>

      {orderId && (
        <div style={{ textAlign: "center", marginTop: 4 }}>
          <small className="upi-order-ref">Session: {orderId}</small>
        </div>
      )}

      <button type="button" className="upi-cancel-btn" onClick={onCancel}>
        &larr; Cancel and return to cart
      </button>
    </div>
  );
}

function Cart({ cartLines, setCart, store, goBack, user }) {
  const [couponInput, setCouponInput] = useState("");
  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [couponError, setCouponError] = useState("");
  const [showUpi, setShowUpi] = useState(false);
  const [completedOrder, setCompletedOrder] = useState(null);

  const activeCoupons = useMemo(() => (Array.isArray(store.coupons) ? store.coupons.filter((c) => c.active) : []), [store.coupons]);
  const subtotal = cartLines.reduce((sum, item) => sum + item.lineTotal, 0);

  let discountAmount = 0;
  if (appliedCoupon) {
    if (appliedCoupon.discountType === "percent") {
      discountAmount = Math.round((subtotal * Number(appliedCoupon.value)) / 100);
    } else {
      discountAmount = Math.min(subtotal, Number(appliedCoupon.value) || 0);
    }
  }

  const total = Math.max(0, subtotal - discountAmount);
  const orderReady = cartLines.length > 0 && cartLines.every((item) => item.purchasable);

  const handleApplyCoupon = () => {
    const code = couponInput.trim().toUpperCase();
    if (!code) return;
    const coupons = Array.isArray(store.coupons) ? store.coupons : [];
    const found = coupons.find((c) => c.code?.toUpperCase() === code && c.active);
    if (!found) {
      setCouponError("Invalid or expired promo code.");
      return;
    }
    const minOrder = Number(found.minOrder) || 0;
    if (subtotal < minOrder) {
      setCouponError(`Order must be at least ${money(minOrder)} to use ${found.code}.`);
      return;
    }
    setAppliedCoupon(found);
    setCouponError("");
    setCouponInput("");
  };

  const discountLine = appliedCoupon ? `\nPromo Discount (${appliedCoupon.code}): -${money(discountAmount)}` : "";
  const message = `${store.settings.whatsappMessage}\n\nOrder Details:\n${cartLines.map((item, i) => `${i + 1}. ${item.product.name} - ${item.variation.name} x ${item.quantity} - ${money(item.lineTotal)}`).join("\n")}${discountLine}\n\nTotal: ${money(total)}\n\nPlease let me know the payment details and next steps.`;

  const updateQty = (productId, variationId, nextQty, maxStock) => {
    const validQty = Math.max(1, Math.min(Number.isFinite(maxStock) ? maxStock : Infinity, nextQty));
    setCart((cart) => cart.map((c) => c.productId === productId && c.variationId === variationId ? { ...c, quantity: validQty } : c));
  };

  const removeItem = (productId, variationId) => {
    setCart((cart) => cart.filter((c) => !(c.productId === productId && c.variationId === variationId)));
  };

  if (completedOrder) {
    return (
      <section className="section page-top cart-page">
        <OrderCompletedClaimScreen
          orderId={completedOrder.id}
          items={completedOrder.items}
          total={completedOrder.total}
          user={user}
          onBackToStore={() => {
            setCompletedOrder(null);
            goBack();
          }}
        />
      </section>
    );
  }

  if (showUpi && orderReady) {
    return (
      <section className="section page-top cart-page">
        <div className="section-head"><h1>Complete Payment</h1></div>
        <div className="upi-checkout-wrap">
          <UpiPaymentCheckout
            cartLines={cartLines}
            total={total}
            store={store}
            user={user}
            onSuccess={(orderData) => {
              setCart([]);
              setCompletedOrder(orderData);
              setShowUpi(false);
              if (orderData?.id) {
                navigate(`/order/${encodeURIComponent(orderData.id)}`);
              }
            }}
            onCancel={() => setShowUpi(false)}
          />
        </div>
      </section>
    );
  }

  return (
    <section className="section page-top cart-page">
      <div className="section-head"><h1>Your Cart</h1></div>
      {!cartLines.length ? (
        <Empty title="Your cart is empty" action={goBack} />
      ) : (
        <div className="cart-layout">
          <div className="cart-items-list">
            {cartLines.map((item) => {
              const maxStock = stockLimit(item.variation);
              return (
                <div className="cart-row" key={`${item.productId}-${item.variationId}`}>
                  <img src={item.product.image} alt={item.product.name} />
                  <div className="cart-item-info">
                    <strong>{item.product.name}</strong>
                    <span className="cart-item-variation">{item.variation.name}</span>
                    {item.variation.shortDescription && <small>{item.variation.shortDescription}</small>}
                    {!item.purchasable && <small className="danger">Currently out of stock</small>}
                  </div>
                  <div className="cart-qty-control">
                    <button type="button" className="qty-btn" disabled={item.quantity <= 1} onClick={() => updateQty(item.productId, item.variationId, item.quantity - 1, maxStock)}>-</button>
                    <span className="qty-val">{item.quantity}</span>
                    <button type="button" className="qty-btn" disabled={Number.isFinite(maxStock) && item.quantity >= maxStock} onClick={() => updateQty(item.productId, item.variationId, item.quantity + 1, maxStock)}>+</button>
                  </div>
                  <div className="cart-item-pricing">
                    <strong className="cart-item-total">{money(item.lineTotal)}</strong>
                    {item.quantity > 1 && <small className="cart-unit-hint">({money(item.unitPrice)} each)</small>}
                  </div>
                  <button type="button" className="cart-remove-btn" title="Remove item" onClick={() => removeItem(item.productId, item.variationId)}>x</button>
                </div>
              );
            })}
          </div>

          <aside className="summary cart-summary-card">
            <h3>Order Summary</h3>
            <div className="summary-line">
              <span>Items ({cartLines.reduce((s, i) => s + i.quantity, 0)})</span>
              <strong>{money(subtotal)}</strong>
            </div>

            {/* ── Promo Code Box (shown only when active promo codes exist) ── */}
            {activeCoupons.length > 0 && (
              <div className="coupon-box">
                {appliedCoupon ? (
                  <div className="coupon-applied-pill">
                    <div>
                      <strong>🏷️ {appliedCoupon.code}</strong>
                      <div style={{ fontSize: "0.78rem" }}>
                        {appliedCoupon.discountType === "percent" ? `${appliedCoupon.value}% OFF` : `₹${appliedCoupon.value} OFF`} applied!
                      </div>
                    </div>
                    <button
                      type="button"
                      className="coupon-remove-btn"
                      onClick={() => setAppliedCoupon(null)}
                    >
                      ✕ Remove
                    </button>
                  </div>
                ) : (
                  <div className="coupon-input-row">
                    <input
                      type="text"
                      placeholder="PROMO CODE"
                      value={couponInput}
                      onChange={(e) => {
                        setCouponInput(e.target.value.toUpperCase());
                        setCouponError("");
                      }}
                      className="coupon-input"
                    />
                    <button type="button" className="coupon-apply-btn" onClick={handleApplyCoupon}>
                      Apply
                    </button>
                  </div>
                )}
                {couponError && <p className="coupon-error-text">{couponError}</p>}
              </div>
            )}

            {appliedCoupon && (
              <div className="summary-line discount-line" style={{ color: "#16a34a" }}>
                <span>Discount ({appliedCoupon.code})</span>
                <strong>- {money(discountAmount)}</strong>
              </div>
            )}

            <div className="summary-line"><span>Delivery</span><span className="free-badge">Instant Digital</span></div>
            <hr className="summary-divider" />
            <div className="summary-line total-line"><span>Total</span><strong>{money(total)}</strong></div>

            {store.settings?.enableUpiPayment !== false ? (
              <button
                className={orderReady ? "order-btn full-btn" : "order-btn full-btn disabled"}
                disabled={!orderReady}
                onClick={() => orderReady && setShowUpi(true)}
                style={{ background: "linear-gradient(135deg, #5f259f 0%, #2563eb 100%)", border: "none", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 10 }}
              >
                <UpiLogo size={22} />
                <span>Pay with UPI</span>
              </button>
            ) : (
              <a
                className={orderReady ? "order-btn full-btn" : "order-btn full-btn disabled"}
                href={orderReady ? whatsappUrl(store.settings, message) : undefined}
                aria-disabled={!orderReady}
                tabIndex={orderReady ? 0 : -1}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(event) => { if (!orderReady) { event.preventDefault(); return; } setCart([]); }}
                style={{ textAlign: "center" }}
              >
                Order on WhatsApp 💬
              </a>
            )}
            <button className="continue-shopping" onClick={goBack}><Icon name="back" size={17} /> Continue shopping</button>
            <p className="summary-guarantee">
              {store.settings?.enableUpiPayment !== false
                ? "Secure UPI payment · Zero fees · Instant delivery"
                : "Review your plan with us on WhatsApp before payment."}
            </p>
          </aside>
        </div>
      )}
    </section>
  );
}
function OrderCompletedRoute({ orderId, navigate, user }) {
  const [order, setOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!orderId) {
      setError("Missing order ID.");
      setLoading(false);
      return;
    }
    let active = true;
    fetch(`/api/orders?id=${encodeURIComponent(orderId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("Order not found"))))
      .then((data) => {
        if (!active) return;
        setOrder(data);
      })
      .catch(() => {
        if (active) setError("Could not load this order. Please check your Order ID on Track Order.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [orderId]);

  const items = useMemo(() => {
    if (!order?.items) return [];
    if (Array.isArray(order.items)) return order.items;
    try { return JSON.parse(order.items); } catch { return []; }
  }, [order]);

  if (loading) {
    return (
      <section className="section page-top cart-page" style={{ textAlign: "center", padding: "48px 16px" }}>
        <p>Loading your order...</p>
      </section>
    );
  }

  if (error || !order) {
    return (
      <section className="section page-top cart-page" style={{ maxWidth: 560, textAlign: "center" }}>
        <h2>Order not found</h2>
        <p className="muted">{error || "We could not find this order."}</p>
        <button type="button" className="hero-primary-btn" onClick={() => navigate("/track")} style={{ marginTop: 12 }}>
          Go to Track Order
        </button>
      </section>
    );
  }

  return (
    <section className="section page-top cart-page">
      <OrderCompletedClaimScreen
        orderId={order.id}
        items={items}
        total={order.total || 0}
        user={user}
        onBackToStore={() => navigate("/")}
      />
    </section>
  );
}

function TrackOrder({ navigate, user, onSignIn }) {
  const [queryId, setQueryId] = useState(() => {
    try {
      return localStorage.getItem("premium-hub-last-order") || "";
    } catch {
      return "";
    }
  });
  const [order, setOrder] = useState(null);
  const [myOrders, setMyOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!user?.uid) {
      setMyOrders([]);
      return;
    }
    fetch(`/api/orders?uid=${encodeURIComponent(user.uid)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : []))
      .then((rows) => {
        if (Array.isArray(rows)) {
          const rank = (s) => (s === "confirmed" ? 0 : s === "pending" ? 1 : 2);
          const sorted = [...rows].sort(
            (a, b) => rank(a.status) - rank(b.status) || new Date(b.created_at) - new Date(a.created_at)
          );
          setMyOrders(sorted);
        }
      })
      .catch(() => { });
  }, [user?.uid]);

  const lookup = async (targetId) => {
    const clean = String(targetId || "").trim();
    if (!clean) {
      setError("Please enter your Order ID (e.g. ORD-...).");
      return;
    }
    setLoading(true);
    setError("");
    setOrder(null);
    try {
      const res = await fetch(`/api/orders?id=${encodeURIComponent(clean)}`, { cache: "no-store" });
      if (!res.ok) {
        setError("Order not found. Double-check your Order ID or message us on WhatsApp.");
        return;
      }
      const data = await res.json();
      setOrder(data);
    } catch {
      setError("Unable to reach server right now. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (queryId) lookup(queryId);
  }, []);

  const items = useMemo(() => {
    if (!order?.items) return [];
    if (Array.isArray(order.items)) return order.items;
    try {
      return JSON.parse(order.items);
    } catch {
      return [];
    }
  }, [order]);

  return (
    <section className="section page-top" style={{ maxWidth: 680 }}>
      <div style={{ background: "#fff", border: "1px solid #e3e7ed", borderRadius: 16, padding: "24px 22px" }}>
        <span className="pill">ORDER TRACKING</span>
        <h1 style={{ margin: "10px 0 6px" }}>Track Your Order &amp; Receipt</h1>
        <p style={{ margin: "0 0 18px", fontSize: 13.5 }}>
          Enter your Order Ref (e.g. <code>ORD-...</code>) to check live UPI verification status and download your warranty receipt.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            lookup(queryId);
          }}
          style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
        >
          <input
            type="text"
            value={queryId}
            onChange={(e) => setQueryId(e.target.value)}
            placeholder="Enter Order ID (ORD-...)"
            style={{ flex: "1 1 220px", padding: "11px 14px", borderRadius: 9, border: "1px solid #cbd5e1", fontSize: 14 }}
          />
          <button
            type="submit"
            disabled={loading}
            style={{ padding: "11px 18px", borderRadius: 9, background: "#2563eb", color: "#fff", border: 0, fontWeight: 700, fontSize: 13.5 }}
          >
            {loading ? "Checking..." : "Track Order"}
          </button>
        </form>

        {error && (
          <div style={{ marginTop: 14, padding: "10px 12px", background: "#fef2f2", color: "#b91c1c", border: "1px solid #fecaca", borderRadius: 9, fontSize: 13 }}>
            {error}
          </div>
        )}

        {!user && (
          <div style={{ marginTop: 14, padding: "12px 14px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: 12.5, color: "#475569" }}>Sign in with Google to view all your past orders automatically.</span>
            <button type="button" className="header-signin-btn" onClick={onSignIn}>Sign in with Google</button>
          </div>
        )}

        {order && (
          <div style={{ marginTop: 20 }}>
            {order.status === "confirmed" ? (
              <OrderCompletedClaimScreen
                orderId={order.id}
                items={items}
                total={order.total || 0}
                onBackToStore={() => navigate("/")}
                user={user}
              />
            ) : (
              <div style={{ padding: 16, background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <strong>{order.id}</strong>
                  <span className={`order-status-badge order-status-${order.status}`}>{order.status}</span>
                </div>
                {order.total ? <p style={{ margin: "8px 0 4px", fontSize: 14 }}>Amount: <strong>{money(order.total)}</strong></p> : null}
                <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "#64748b" }}>
                  {order.status === "pending"
                    ? "Waiting for UPI payment confirmation. If you already paid, tap Refresh or message us on WhatsApp."
                    : "This order was declined or expired. Please contact support on WhatsApp."}
                </p>
                <div style={{ display: "flex", gap: 8, marginTop: 12, flexWrap: "wrap" }}>
                  <button type="button" onClick={() => lookup(order.id)} className="hero-secondary-btn">Refresh Status</button>
                  <a
                    href={`https://wa.me/${SUPPORT_PHONE_CLEAN}?text=${encodeURIComponent(`Hello Premium Hub, please check my order ${order.id}`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hero-primary-btn"
                  >
                    Chat on WhatsApp
                  </a>
                </div>
              </div>
            )}
          </div>
        )}

        {user && myOrders.some((o) => o.status === "confirmed") && (
          <div style={{ marginTop: 22, paddingTop: 18, borderTop: "1px solid #e2e8f0" }}>
            <strong style={{ display: "block", fontSize: 12.5, color: "#475569", marginBottom: 10 }}>
              Your Verified Orders ({user.email || user.phoneNumber})
            </strong>
            <div style={{ display: "grid", gap: 8 }}>
              {myOrders
                .filter((o) => o.status === "confirmed")
                .map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() => {
                      setQueryId(o.id);
                      setOrder(o);
                      setError("");
                    }}
                    style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 12px", background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 9, textAlign: "left", cursor: "pointer" }}
                  >
                    <div>
                      <strong style={{ fontSize: 13, color: "#0f172a" }}>{o.id}</strong>
                      <span style={{ display: "block", fontSize: 11.5, color: "#64748b" }}>{money(o.total)}</span>
                    </div>
                    <span className="order-status-badge order-status-confirmed">confirmed</span>
                  </button>
                ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function Admin({ store, updateStore, adminAuthed, setAdminAuthed, saveStatus, setSaveStatus }) {
  const [tab, setTab] = useState("orders");
  const [pendingCount, setPendingCount] = useState(0);

  if (!adminAuthed) return <Login onLogin={() => setAdminAuthed(true)} />;

  const stats = {
    pending_orders: pendingCount,
    products: store.products.length,
    categories: store.categories.length,
    offers: store.offers.filter((o) => o.active).length,
    coupons: (store.coupons || []).length,
    out_of_stock: store.products.filter((p) => !hasAvailableVariation(p)).length,
  };

  return (
    <section className="admin page-top">
      <div className="admin-head">
        <div><h1>Admin Dashboard</h1></div>
        <div className="admin-head-actions">
          <button className="ghost" type="button" onClick={() => optimizeAllStoreImages(store, updateStore, setSaveStatus)}>⚡ Speed Boost</button>
          <button className="ghost" onClick={async () => { await fetch("/api/logout", { method: "POST", credentials: "include" }); setAdminAuthed(false); }}>Logout</button>
        </div>
      </div>
      <div className="stats">
        {Object.entries(stats).map(([k, v]) => (
          <div key={k} style={k === "pending_orders" && v > 0 ? { border: "1.5px solid #f59e0b", background: "#fef3c7" } : {}}>
            <strong style={k === "pending_orders" && v > 0 ? { color: "#b45309" } : {}}>{v}</strong>
            <span>{k.replace(/_/g, " ")}</span>
          </div>
        ))}
      </div>
      <div className="tabs">
        {["orders", "vault", "products", "categories", "offers", "coupons", "settings"].map((item) => (
          <button
            className={tab === item ? "active" : ""}
            onClick={() => setTab(item)}
            key={item}
            style={item === "orders" && pendingCount > 0 ? { position: "relative", fontWeight: 800 } : {}}
          >
            {item === "orders" ? `Orders ${pendingCount > 0 ? `(${pendingCount})` : ""}` : item === "vault" ? "Account Vault" : item}
          </button>
        ))}
      </div>
      <AdminStatusMessage message={saveStatus} />
      {tab === "orders" && <OrdersAdmin store={store} updateStore={updateStore} onPendingCountChange={setPendingCount} />}
      {tab === "vault" && <VaultAdmin store={store} />}
      {tab === "products" && <ProductAdmin store={store} updateStore={updateStore} saveStatus={saveStatus} setSaveStatus={setSaveStatus} />}
      {tab === "categories" && <CategoryAdmin store={store} updateStore={updateStore} saveStatus={saveStatus} setSaveStatus={setSaveStatus} />}
      {tab === "offers" && <OfferAdmin store={store} updateStore={updateStore} saveStatus={saveStatus} setSaveStatus={setSaveStatus} />}
      {tab === "coupons" && <CouponAdmin store={store} updateStore={updateStore} saveStatus={saveStatus} setSaveStatus={setSaveStatus} />}
      {tab === "settings" && <SettingsAdmin key={JSON.stringify(store.settings)} store={store} updateStore={updateStore} saveStatus={saveStatus} />}
    </section>
  );
}

function OrdersAdmin({ store, updateStore, onPendingCountChange }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState("pending");
  const [actionMsg, setActionMsg] = useState("");
  const [activeChatOrderId, setActiveChatOrderId] = useState(null);

  const loadOrders = async () => {
    try {
      const res = await fetch("/api/orders", { credentials: "include", cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data)) {
        setOrders(data);
        const pCount = data.filter((o) => o.status === "pending").length;
        if (onPendingCountChange) onPendingCountChange(pCount);
      }
    } catch (err) {
      console.error("Failed to load orders:", err);
    } finally {
      setLoading(false);
    }
  };

  // Load initially + auto-refresh every 5 seconds so admin sees new payments live!
  useEffect(() => {
    loadOrders();
    const timer = setInterval(loadOrders, 5000);
    return () => clearInterval(timer);
  }, []);

  const handleAction = async (id, status) => {
    try {
      const res = await fetch("/api/orders", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ id, status }),
      });
      if (res.ok) {
        setActionMsg(status === "confirmed" ? "✅ Payment confirmed! Customer screen updated." : "❌ Order marked as rejected.");
        setTimeout(() => setActionMsg(""), 3500);
        loadOrders();
      }
    } catch {
      setActionMsg("Failed to update order status. Please retry.");
    }
  };

  const pendingList = orders.filter((o) => o.status === "pending");
  const shownOrders = orders.filter((o) => filter === "all" || o.status === filter);

  return (
    <section className="admin-editor">
      <div className="section-head" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <h2>Payment Verification</h2>
          <button
            type="button"
            className={store.settings?.enableUpiPayment !== false ? "upi-status-pill online" : "upi-status-pill offline"}
            onClick={() => {
              const current = store.settings?.enableUpiPayment !== false;
              updateStore(
                (s) => ({
                  ...s,
                  settings: {
                    ...s.settings,
                    enableUpiPayment: !current,
                  },
                }),
                `UPI Gateway turned ${!current ? "ON" : "OFF"}`
              );
            }}
            title={store.settings?.enableUpiPayment !== false ? "Click to turn OFF UPI and use WhatsApp orders only" : "Click to turn ON UPI payment gateway"}
          >
            {store.settings?.enableUpiPayment !== false ? "🟢 UPI Gateway: ONLINE (Tap to turn OFF)" : "🔴 UPI Gateway: OFFLINE (Tap to turn ON)"}
          </button>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            className={filter === "pending" ? "active" : "ghost"}
            onClick={() => setFilter("pending")}
            style={{ fontSize: 13, padding: "5px 12px" }}
          >
            Pending ({pendingList.length})
          </button>
          <button
            type="button"
            className={filter === "confirmed" ? "active" : "ghost"}
            onClick={() => setFilter("confirmed")}
            style={{ fontSize: 13, padding: "5px 12px" }}
          >
            Confirmed
          </button>
          <button
            type="button"
            className={filter === "rejected" ? "active" : "ghost"}
            onClick={() => setFilter("rejected")}
            style={{ fontSize: 13, padding: "5px 12px" }}
          >
            Rejected
          </button>
          <button
            type="button"
            className={filter === "all" ? "active" : "ghost"}
            onClick={() => setFilter("all")}
            style={{ fontSize: 13, padding: "5px 12px" }}
          >
            All ({orders.length})
          </button>
          <button type="button" className="ghost" onClick={loadOrders} style={{ fontSize: 13, padding: "5px 12px" }}>
            🔄 Refresh
          </button>
        </div>
      </div>

      {actionMsg && <div className="admin-status active" style={{ marginBottom: 16 }}>{actionMsg}</div>}

      {loading && orders.length === 0 ? (
        <p style={{ padding: 24, textAlign: "center" }}>Checking incoming orders...</p>
      ) : shownOrders.length === 0 ? (
        <div style={{ padding: 40, textAlign: "center", background: "#f8fafc", borderRadius: 16, border: "1.5px dashed #cbd5e1" }}>
          <p style={{ margin: 0, fontSize: "1rem", color: "#64748b", fontWeight: 600 }}>
            No {filter} payment sessions found.
          </p>
          <small style={{ color: "#94a3b8" }}>When a customer opens UPI checkout, their session appears here in real time.</small>
        </div>
      ) : (
        <div className="orders-list">
          {shownOrders.map((order) => {
            const items = (() => {
              try {
                return typeof order.items === "string" ? JSON.parse(order.items) : order.items || [];
              } catch {
                return [];
              }
            })();

            const createdTime = new Date(order.created_at);
            const minutesAgo = Math.round((Date.now() - createdTime.getTime()) / 60000);
            const timeFormatted = isNaN(createdTime.getTime())
              ? "Just now"
              : minutesAgo < 1
                ? "Just now"
                : minutesAgo < 60
                  ? `${minutesAgo}m ago`
                  : `${Math.round(minutesAgo / 60)}h ago`;

            return (
              <div key={order.id} className={`order-card order-${order.status}`}>
                <div className="order-card-top">
                  <div>
                    <strong className="order-id">{order.id}</strong>
                    {(() => {
                      const phoneFromName = String(order.customer_name || "").match(/(\+?\d{10,13})/)?.[1] || "";
                      const phone = order.customer_whatsapp || phoneFromName || "";
                      const email = order.customer_email || "";
                      if (!phone && !email) return null;
                      return (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 12px", marginTop: 4, fontSize: 12.5, color: "#334155" }}>
                          {phone && <span>WhatsApp: <strong>{phone}</strong></span>}
                          {email && <span>Email: <strong>{email}</strong></span>}
                        </div>
                      );
                    })()}
                    <span className="order-meta">
                      Method: <strong>{order.upi_app || "UPI"}</strong> &middot; {timeFormatted}
                      {order.payment_verified_by && (
                        <span style={{ marginLeft: 8, padding: "2px 7px", borderRadius: 4, background: "#dcfce7", color: "#15803d", fontWeight: 700, fontSize: "0.75rem" }}>
                          ⚡ {order.payment_verified_by.replace("auto_", "").toUpperCase()} AUTO-MATCHED
                        </span>
                      )}
                      {order.utr && (
                        <span style={{ marginLeft: 6, padding: "2px 6px", borderRadius: 4, background: "#dbeafe", color: "#1d4ed8", fontWeight: 700, fontSize: "0.75rem" }}>
                          UTR: {order.utr}
                        </span>
                      )}
                    </span>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <strong className="order-total">{money(order.total)}</strong>
                    <span className={`order-status-badge order-status-${order.status}`}>
                      {order.status}
                    </span>
                  </div>
                </div>

                <div className="order-items">
                  {items.map((item, idx) => (
                    <span key={idx} className="order-item-pill">
                      {item.name} &middot; {item.variation} {item.qty > 1 ? `x${item.qty}` : ""} ({money(item.price)})
                    </span>
                  ))}
                </div>

                <div className="order-actions" style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  {order.status === "pending" && (
                    <>
                      <button
                        type="button"
                        className="order-confirm-btn"
                        onClick={() => handleAction(order.id, "confirmed")}
                      >
                        ✅ Confirm Payment
                      </button>
                      <button
                        type="button"
                        className="order-reject-btn"
                        onClick={() => handleAction(order.id, "rejected")}
                      >
                        ❌ Decline
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="ghost"
                    onClick={() => setActiveChatOrderId(order.id)}
                    style={{ fontSize: 13, padding: "7px 13px", borderColor: "#93c5fd", color: "#1d4ed8", background: "#eff6ff", fontWeight: 700 }}
                  >
                    Open Order Chat
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {activeChatOrderId && (
        <OrderChatModal
          orderId={activeChatOrderId}
          isAdminMode={true}
          title="Customer Order Chat"
          onClose={() => setActiveChatOrderId(null)}
        />
      )}
    </section>
  );
}
function Login({ onLogin }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const login = async () => {
    setError("");
    const response = await fetch("/api/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "include",
      body: JSON.stringify({ password }),
    });
    if (response.ok) onLogin();
    else setError("Invalid admin password");
  };
  return <section className="login page-top"><h1>Admin Login</h1><p>Use the secure admin password configured in Vercel.</p><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Password" /><button onClick={login}>Login</button>{error && <small className="danger">{error}</small>}</section>;
}

function ProductAdmin({ store, updateStore, saveStatus, setSaveStatus }) {
  const makeDefaultVar = (pid = "var") => ({ id: uid(pid), name: "1 Month", price: "", originalPrice: "", shortDescription: "", stock: 10, inStock: true, sku: "", order: 1 });
  const blank = { id: uid("product"), name: "", slug: "", categoryId: store.categories[0]?.id || "", image: logo("NEW", "#334155"), shortDescription: "", description: "", features: [], rules: [], active: true, inStock: true, stock: 10, featured: false, order: store.products.length + 1, variations: [makeDefaultVar()] };
  const [draft, setDraft] = useState(blank);

  const pickProduct = (item) => {
    const cloned = structuredClone(item);
    if (!cloned.variations || cloned.variations.length === 0) {
      cloned.variations = [makeDefaultVar(cloned.id)];
    }
    setDraft(cloned);
  };

  const save = () => {
    if (!draft.name || !draft.name.trim()) {
      setSaveStatus("Product name is required.");
      return;
    }
    if (isBlank(draft.order)) {
      setSaveStatus("Display order is required.");
      return;
    }
    if (!draft.variations || draft.variations.length === 0) {
      setSaveStatus("⚠️ Please add at least one plan variation with a selling price (e.g. 1 Month).");
      return;
    }
    const missingPrice = draft.variations.some((v) => isBlank(v.price) || Number(v.price) <= 0);
    if (missingPrice) {
      setSaveStatus("⚠️ Selling price (₹ INR) is required for all plans.");
      return;
    }
    const variations = draft.variations.map((variation, index) => {
      const hasStockValue = !(variation.stock === "" || variation.stock === null || variation.stock === undefined);
      const rawStock = hasStockValue ? Number(variation.stock) : (variation.inStock !== false ? 10 : 0);
      const variationStock = Math.max(0, Number.isFinite(rawStock) ? rawStock : 0);
      const originalPrice = variation.originalPrice === "" || variation.originalPrice === null || variation.originalPrice === undefined ? "" : Number(variation.originalPrice);
      return {
        ...variation,
        name: variation.name || `Plan ${index + 1}`,
        price: Number(variation.price),
        originalPrice,
        stock: variationStock,
        inStock: variation.inStock !== false && variationStock > 0,
      };
    });
    const stock = variations.reduce((sum, v) => sum + (v.inStock ? stockNumber(v) : 0), 0);
    const inStock = variations.some((v) => v.inStock && stockNumber(v) > 0);
    updateStore(
      (s) => ({
        ...s,
        products: [
          ...s.products.filter((p) => p.id !== draft.id),
          {
            ...draft,
            slug: draft.slug || slugify(draft.name),
            features: textToList(draft.features),
            rules: textToList(draft.rules),
            stock,
            order: Number(draft.order),
            inStock,
            variations,
          },
        ],
      }),
      "✓ Product saved successfully",
      "✕ Failed to save product. Please try again."
    );
  };
  return <Editor title="Product Management" onNew={() => setDraft({ ...blank, id: uid("product"), variations: [makeDefaultVar()] })} list={store.products} pick={pickProduct} activeId={draft.id} draft={<ProductForm draft={draft} setDraft={setDraft} categories={store.categories} />} save={save} remove={() => updateStore((s) => ({ ...s, products: s.products.filter((p) => p.id !== draft.id) }), "✓ Product deleted successfully", "✕ Failed to delete product. Please try again.")} saveStatus={saveStatus} />;
}

function ProductForm({ draft, setDraft, categories }) {
  const patch = (key, value) => setDraft({ ...draft, [key]: value });
  return (
    <div className="form-grid product-form">
      <section className="form-section">
        <div className="form-section-head">
          <span>01</span>
          <div>
            <h3>Basic Information</h3>
            <p>Product identity, image and customer-facing copy.</p>
          </div>
        </div>
        <div className="form-section-grid">
          <label>Product name<input value={draft.name} onChange={(e) => patch("name", e.target.value)} placeholder="Product name" /></label>
          <label>Category<select value={draft.categoryId} onChange={(e) => patch("categoryId", e.target.value)}>{categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className="image-field">Product image URL<input value={draft.image} onChange={(e) => patch("image", e.target.value)} placeholder="Paste image URL or upload below" /></label>
          <label className="image-field">Upload product image<input type="file" accept="image/*" onChange={(e) => readImageFile(e.target.files?.[0], (image) => patch("image", image), 400, 0.75)} /></label>
          <div className="image-preview"><img src={draft.image} alt="Product preview" /></div>
          <label>Description<textarea value={draft.description || draft.shortDescription || ""} onChange={(e) => setDraft({ ...draft, description: e.target.value, shortDescription: e.target.value })} placeholder="Product description shown to customers" /></label>
          <label>Rules &amp; Terms after purchase<textarea value={Array.isArray(draft.rules) ? draft.rules.join("\n") : (draft.rules || "")} onChange={(e) => patch("rules", e.target.value)} placeholder="Rules &amp; terms after purchase, one per line (leave blank for default)" /></label>
        </div>
      </section>
      <section className="form-section">
        <div className="form-section-head">
          <span>02</span>
          <div>
            <h3>Pricing & Variations</h3>
            <p>Set selling price, MRP, and stock availability for each plan.</p>
          </div>
        </div>
        <VariationEditor variations={draft.variations} setVariations={(variations) => patch("variations", variations)} productId={draft.id} />
      </section>
      <section className="form-section">
        <div className="form-section-head">
          <span>03</span>
          <div>
            <h3>Store Placement</h3>
            <p>Catalog placement. Stock is calculated from variations.</p>
          </div>
        </div>
        <div className="form-section-grid compact">
          <label>Display order<input type="number" value={draft.order ?? ""} onChange={(e) => patch("order", e.target.value)} /></label>
          <div className="toggle-row">
            <label><input type="checkbox" checked={draft.active} onChange={(e) => patch("active", e.target.checked)} /> Active</label>
            <label><input type="checkbox" checked={draft.featured} onChange={(e) => patch("featured", e.target.checked)} /> Featured</label>
          </div>
        </div>
      </section>
    </div>
  );
}

function VariationEditor({ variations, setVariations, productId }) {
  const set = (id, key, value) => setVariations(variations.map((v) => (v.id === id ? { ...v, [key]: value } : v)));
  const setStock = (id, value) => {
    setVariations(variations.map((v) => {
      if (v.id !== id) return v;
      const quantity = Number(value);
      return { ...v, stock: value, inStock: value !== "" && Number.isFinite(quantity) && quantity > 0 };
    }));
  };
  const markStock = (id, stocked) => {
    setVariations(variations.map((v) => {
      if (v.id !== id) return v;
      return { ...v, stock: stocked ? Math.max(1, stockNumber(v) || 10) : 0, inStock: stocked };
    }));
  };
  const addVar = () => {
    setVariations([
      ...variations,
      {
        id: uid(productId || "var"),
        name: variations.length === 0 ? "1 Month" : `${variations.length + 1} Months`,
        price: "",
        originalPrice: "",
        shortDescription: "",
        stock: 10,
        inStock: true,
        sku: "",
        order: variations.length + 1,
      },
    ]);
  };
  return (
    <div className="variation-editor">
      <div className="variation-title">
        <div>
          <h4>Plan Variations & Pricing</h4>
        </div>
        <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", alignItems: "center" }}>
          <button
            type="button"
            className="ghost"
            style={{ fontSize: "12px", padding: "4px 10px", fontWeight: 700 }}
            onClick={() => setVariations(variations.map((v) => ({ ...v, inStock: true, stock: Math.max(1, stockNumber(v) || 10) })))}
            title="Mark all plans in stock"
          >
            ✓ All In Stock
          </button>
          <button
            type="button"
            className="ghost"
            style={{ fontSize: "12px", padding: "4px 10px", fontWeight: 700, color: "#ef4444", borderColor: "#fca5a5" }}
            onClick={() => setVariations(variations.map((v) => ({ ...v, inStock: false, stock: 0 })))}
            title="Mark all plans stock out"
          >
            ✕ All Stock Out
          </button>
          <button type="button" className="ghost" onClick={addVar}>+ Add Another Plan</button>
        </div>
      </div>
      {!variations.length && (
        <div style={{ padding: "16px", background: "rgba(255, 107, 107, 0.12)", border: "1px solid rgba(255, 107, 107, 0.3)", borderRadius: "14px", textAlign: "center" }}>
          <p style={{ margin: "0 0 10px 0", color: "#FF6B6B", fontWeight: "bold" }}>⚠️ No pricing plan added! Add at least one plan so customers can order.</p>
          <button type="button" onClick={addVar}>+ Add Plan & Price</button>
        </div>
      )}
      {variations.map((v, index) => (
        <details className="variation-card" key={v.id} open>
          <summary>
            <span className="variation-name">Plan #{index + 1}: {v.name || "New plan"}</span>
            <span style={{ color: isBlank(v.price) ? "#FF6B6B" : "inherit" }}>₹: {isBlank(v.price) ? "⚠️ Required" : `₹${v.price}`}</span>
            <span className={isAvailable(v) ? "stock-dot" : "stock-dot out"}>{isAvailable(v) ? `In Stock (${stockNumber(v)})` : "Stock Out"}</span>
          </summary>
          <div className="variation-row">
            <label>Plan duration / name *<input value={v.name} onChange={(e) => set(v.id, "name", e.target.value)} placeholder="e.g. 1 Month, 1 Year" required /></label>
            <label>Selling price (₹ INR) *<input type="number" min="0" value={v.price ?? ""} onChange={(e) => set(v.id, "price", e.target.value)} placeholder="e.g. 199" required /></label>
            <label>Original / MRP price (₹ INR)<input type="number" min="0" value={v.originalPrice ?? ""} onChange={(e) => set(v.id, "originalPrice", e.target.value)} placeholder="e.g. 399" /></label>
            <label>Plan note<input value={v.shortDescription || ""} onChange={(e) => set(v.id, "shortDescription", e.target.value)} placeholder="e.g. Private account • 25 days" /></label>
            <label>Stock qty<input type="number" min="0" value={v.stock ?? (v.inStock ? 10 : 0)} onChange={(e) => setStock(v.id, e.target.value)} placeholder="10" /></label>
            <div className="stock-actions" aria-label="Stock status">
              <button type="button" className={isAvailable(v) ? "active" : ""} onClick={() => markStock(v.id, true)}>In stock</button>
              <button type="button" className={!isAvailable(v) ? "danger active" : "danger"} onClick={() => markStock(v.id, false)}>Stock out</button>
            </div>
            <button type="button" className="text-btn danger-btn" onClick={() => setVariations(variations.filter((item) => item.id !== v.id))}>Delete plan</button>
          </div>
        </details>
      ))}
    </div>
  );
}

function CategoryAdmin({ store, updateStore, saveStatus, setSaveStatus }) {
  const blank = { id: uid("category"), name: "", slug: "", description: "", active: true, featured: false, order: store.categories.length + 1, image: logo("CAT", "#475569") };
  const [draft, setDraft] = useState(blank);
  const save = () => {
    if (!draft.name || !draft.name.trim()) {
      setSaveStatus("Category name is required.");
      return;
    }
    if (isBlank(draft.order)) {
      setSaveStatus("Display order is required.");
      return;
    }
    updateStore((s) => ({ ...s, categories: [...s.categories.filter((c) => c.id !== draft.id), { ...draft, order: Number(draft.order), slug: draft.slug || slugify(draft.name) }] }), "✓ Category saved successfully", "✕ Failed to save category. Please try again.");
  };
  const form = (
    <div className="form-grid">
      <label>Category name<input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder="Category name" /></label>
      <label className="image-field">Category image URL<input value={draft.image} onChange={(e) => setDraft({ ...draft, image: e.target.value })} placeholder="Paste image URL or upload below" /></label>
      <label className="image-field">Upload category image<input type="file" accept="image/*" onChange={(e) => readImageFile(e.target.files?.[0], (image) => setDraft({ ...draft, image }), 320, 0.75)} /></label>
      {draft.image && <div className="image-preview"><img src={draft.image} alt="Category preview" /></div>}
      <label>Description<textarea value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="Description" /></label>
      <label>Display order<input type="number" value={draft.order ?? ""} onChange={(e) => setDraft({ ...draft, order: e.target.value })} /></label>
      <label><input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} /> Active</label>
      <label><input type="checkbox" checked={draft.featured} onChange={(e) => setDraft({ ...draft, featured: e.target.checked })} /> Featured</label>
    </div>
  );
  return <Editor title="Category Management" onNew={() => setDraft({ ...blank, id: uid("category") })} list={store.categories} pick={setDraft} activeId={draft.id} draft={form} save={save} remove={() => updateStore((s) => ({ ...s, categories: s.categories.filter((c) => c.id !== draft.id) }), "✓ Category deleted successfully", "✕ Failed to delete category. Please try again.")} saveStatus={saveStatus} />;
}

function OfferAdmin({ store, updateStore, saveStatus, setSaveStatus }) {
  const blank = { id: uid("offer"), title: "", itemName: "", price: "", originalPrice: "", description: "", startDate: "", endDate: "", active: true, image: "" };
  const [draft, setDraft] = useState(blank);
  const save = () => {
    if (draft.price === "" || draft.price === null || draft.price === undefined) {
      setSaveStatus("Price (₹ INR) is required.");
      return;
    }
    const offer = {
      ...draft,
      price: Number(draft.price),
      originalPrice: draft.originalPrice === "" || draft.originalPrice === null || draft.originalPrice === undefined ? "" : Number(draft.originalPrice),
    };
    updateStore((s) => ({ ...s, offers: [...s.offers.filter((o) => o.id !== draft.id), offer] }), "✓ Offer saved successfully", "✕ Failed to save offer. Please try again.");
  };
  const form = (
    <div className="form-grid">
      <label>Offer title<input value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} placeholder="e.g. Netflix + Prime Combo" /></label>
      <label>Item name (shown on offer card)<input value={draft.itemName || ""} onChange={(e) => setDraft({ ...draft, itemName: e.target.value })} placeholder="e.g. Netflix Premium + Amazon Prime" /></label>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
        <label>Selling price (₹ INR) *<input type="number" value={draft.price ?? ""} onChange={(e) => setDraft({ ...draft, price: e.target.value })} placeholder="e.g. 149" /></label>
        <label>Original price (₹ INR)<input type="number" value={draft.originalPrice ?? ""} onChange={(e) => setDraft({ ...draft, originalPrice: e.target.value })} placeholder="e.g. 499" /></label>
      </div>
      <label>Description<textarea value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} placeholder="Short description of this offer" /></label>
      <label>Start date<input type="date" value={draft.startDate} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} /></label>
      <label>
        End date <small style={{ fontWeight: 400, color: "#64748b" }}>(leave blank for no expiry)</small>
        <div style={{ display: "flex", gap: "0.5rem", alignItems: "center" }}>
          <input type="date" value={draft.endDate} onChange={(e) => setDraft({ ...draft, endDate: e.target.value })} style={{ flex: 1 }} />
          {draft.endDate && (
            <button type="button" className="ghost" style={{ padding: "0.35rem 0.75rem", fontSize: "0.8rem", whiteSpace: "nowrap" }} onClick={() => setDraft({ ...draft, endDate: "" })}>Clear</button>
          )}
        </div>
      </label>
      <label className="image-field">Offer image URL<input value={draft.image} onChange={(e) => setDraft({ ...draft, image: e.target.value })} placeholder="Paste image URL or upload below" /></label>
      <label className="image-field">Upload offer image<input type="file" accept="image/*" onChange={(e) => readImageFile(e.target.files?.[0], (image) => setDraft({ ...draft, image }), 400, 0.75)} /></label>
      {draft.image && <div className="image-preview"><img src={draft.image} alt="Offer preview" /></div>}
      <label><input type="checkbox" checked={draft.active} onChange={(e) => setDraft({ ...draft, active: e.target.checked })} /> Active</label>
    </div>
  );
  return <Editor title="Offer Management" onNew={() => setDraft({ ...blank, id: uid("offer") })} list={store.offers} pick={setDraft} activeId={draft.id} draft={form} save={save} remove={() => updateStore((s) => ({ ...s, offers: s.offers.filter((o) => o.id !== draft.id) }), "✓ Offer deleted successfully", "✕ Failed to delete offer. Please try again.")} saveStatus={saveStatus} />;
}

function CouponAdmin({ store, updateStore, saveStatus, setSaveStatus }) {
  const coupons = Array.isArray(store.coupons) ? store.coupons : [];
  const blank = {
    id: uid("coup"),
    code: "",
    discountType: "percent",
    value: 10,
    minOrder: 0,
    active: true,
  };
  const [draft, setDraft] = useState(blank);

  const save = () => {
    if (!draft.code || !draft.code.trim()) {
      setSaveStatus("Coupon code is required (e.g. WELCOME10).");
      return;
    }
    const cleanCode = draft.code.trim().toUpperCase();
    const updatedCoupons = [
      ...coupons.filter((c) => c.id !== draft.id),
      {
        ...draft,
        code: cleanCode,
        value: Number(draft.value) || 0,
        minOrder: Number(draft.minOrder) || 0,
      },
    ];

    updateStore(
      (s) => ({ ...s, coupons: updatedCoupons }),
      "✅ Coupon saved successfully",
      "❌ Failed to save coupon"
    );
  };

  const remove = () => {
    updateStore(
      (s) => ({ ...s, coupons: coupons.filter((c) => c.id !== draft.id) }),
      "✅ Coupon deleted successfully",
      "❌ Failed to delete coupon"
    );
  };

  const form = (
    <div className="form-grid">
      <label>
        Coupon Code *
        <input
          value={draft.code}
          onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase() })}
          placeholder="e.g. WELCOME10, FLAT50"
          required
        />
      </label>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "12px" }}>
        <label>
          Discount Type
          <select
            value={draft.discountType}
            onChange={(e) => setDraft({ ...draft, discountType: e.target.value })}
          >
            <option value="percent">% Percentage Discount</option>
            <option value="flat">₹ Flat Discount</option>
          </select>
        </label>

        <label>
          Discount Value *
          <input
            type="number"
            min="1"
            value={draft.value ?? ""}
            onChange={(e) => setDraft({ ...draft, value: e.target.value })}
            placeholder={draft.discountType === "percent" ? "10 (% off)" : "50 (₹ off)"}
            required
          />
        </label>
      </div>

      <label>
        Minimum Order Amount (₹)
        <input
          type="number"
          min="0"
          value={draft.minOrder ?? ""}
          onChange={(e) => setDraft({ ...draft, minOrder: e.target.value })}
          placeholder="0 for no minimum"
        />
      </label>

      <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={draft.active}
          onChange={(e) => setDraft({ ...draft, active: e.target.checked })}
        />
        Active (Customers can use this coupon at checkout)
      </label>
    </div>
  );

  return (
    <Editor
      title="Coupon Management"
      onNew={() => setDraft({ ...blank, id: uid("coup") })}
      list={coupons}
      pick={setDraft}
      activeId={draft.id}
      draft={form}
      save={save}
      remove={remove}
      saveStatus={saveStatus}
    />
  );
}
function SettingsAdmin({ store, updateStore, saveStatus }) {
  const [draft, setDraft] = useState(store.settings);
  const save = () => updateStore((latest) => ({ ...latest, settings: { ...latest.settings, ...draft } }), "✓ Settings saved successfully", "✕ Failed to save settings. Please try again.");
  return (
    <section className="admin-editor">
      <h2>Website Settings</h2>
      <div className="form-grid settings-form">
        <Field label="Site name" value={draft.siteName} onChange={(siteName) => setDraft({ ...draft, siteName })} />
        <Field label="Tagline" value={draft.tagline} onChange={(tagline) => setDraft({ ...draft, tagline })} />
        <Field label="WhatsApp number" value={draft.whatsappNumber} onChange={(whatsappNumber) => setDraft({ ...draft, whatsappNumber })} />
        <Field label="WhatsApp group link" value={draft.whatsappGroupLink} onChange={(whatsappGroupLink) => setDraft({ ...draft, whatsappGroupLink })} />
        <Field label="Offer timer minutes" value={draft.offerTimerMinutes} onChange={(offerTimerMinutes) => setDraft({ ...draft, offerTimerMinutes })} />
        <Field label="Currency" value={draft.currency} onChange={(currency) => setDraft({ ...draft, currency })} />
        <Field label="Contact email" value={draft.contact} onChange={(contact) => setDraft({ ...draft, contact })} />
        <Field label="Instagram link" value={draft.instagram} onChange={(instagram) => setDraft({ ...draft, instagram })} />
        <label className="image-field">Logo image URL
          <input value={draft.logoImage || ""} onChange={(e) => setDraft({ ...draft, logoImage: e.target.value })} placeholder="https://..." />
        </label>
        <label className="image-field">Upload logo image
          <input type="file" accept="image/*" onChange={(e) => readImageFile(e.target.files[0], (image) => setDraft({ ...draft, logoImage: image }), 240, 0.75)} />
        </label>
        {draft.logoImage && <div className="logo-preview"><img src={draft.logoImage} alt="Logo preview" /></div>}
        <label>Footer text<textarea value={draft.footerText || ""} onChange={(e) => setDraft({ ...draft, footerText: e.target.value })} /></label>
        <label style={{ display: "flex", alignItems: "center", gap: 12, cursor: "pointer", gridColumn: "1 / -1", background: "#f8fafc", padding: "14px 18px", borderRadius: 14, border: "1.5px solid #e2e8f0" }}>
          <input
            type="checkbox"
            checked={draft.enableUpiPayment !== false}
            onChange={(e) => setDraft({ ...draft, enableUpiPayment: e.target.checked })}
            style={{ width: 20, height: 20, cursor: "pointer" }}
          />
          <div>
            <strong style={{ fontSize: "0.95rem" }}>Enable Instant UPI Payment Gateway</strong>
            <div style={{ fontSize: "0.82rem", color: "#64748b", marginTop: 2 }}>
              When turned ON, customers can pay via PhonePe, GPay, Paytm or QR. Turn OFF when away from your PC to revert to direct WhatsApp orders.
            </div>
          </div>
        </label>
        <label style={{ display: "flex", alignItems: "center", gap: 12, cursor: "pointer", gridColumn: "1 / -1", background: "#f8fafc", padding: "14px 18px", borderRadius: 14, border: "1.5px solid #e2e8f0" }}>
          <input
            type="checkbox"
            checked={draft.showAnnouncement !== false}
            onChange={(e) => setDraft({ ...draft, showAnnouncement: e.target.checked })}
            style={{ width: 20, height: 20, cursor: "pointer" }}
          />
          <div>
            <strong style={{ fontSize: "0.95rem" }}>Show Top Flash Sale Announcement Bar</strong>
            <div style={{ fontSize: "0.82rem", color: "#64748b", marginTop: 2 }}>
              Displays an eye-catching announcement banner at the very top of your store.
            </div>
          </div>
        </label>
        <label style={{ gridColumn: "1 / -1" }}>
          Announcement Bar Text
          <input
            value={draft.announcementText || ""}
            onChange={(e) => setDraft({ ...draft, announcementText: e.target.value })}
            placeholder="e.g. 🔥 FLASH SALE: Use code WELCOME10 for 10% OFF all plans | Instant Delivery"
          />
        </label>
        <label>WhatsApp message<textarea value={draft.whatsappMessage || ""} onChange={(e) => setDraft({ ...draft, whatsappMessage: e.target.value })} /></label>
      </div>
      <div className="actions editor-actions"><AdminStatusMessage message={saveStatus} /><button onClick={save}>Save Settings</button></div>
    </section>
  );
}

function Field({ label, value, onChange }) {
  return <label>{label}<input value={value || ""} onChange={(e) => onChange(e.target.value)} /></label>;
}

function getAdminItemStatus(item) {
  if (item.active === false) return { text: "Disabled", danger: true };
  if (Array.isArray(item.variations) && !hasAvailableVariation(item)) return { text: "Stock Out", danger: true };
  if (item.endDate) {
    const end = parseDateBoundary(item.endDate, true);
    if (end && end < new Date()) {
      return { text: `Expired (${item.endDate})`, danger: true };
    }
  }
  return { text: "In Stock", danger: false };
}

function Editor({ title, list, pick, activeId, draft, save, remove, onNew, saveStatus }) {
  const selectedItem = list.find((item) => item.id === activeId);
  const selectedName = selectedItem?.name || selectedItem?.title || selectedItem?.code || "this item";
  const isSaving = Boolean(saveStatus && saveStatus.toLowerCase().includes("saving"));
  const statusKind = !saveStatus
    ? ""
    : /failed|required|expired/i.test(saveStatus)
      ? "error"
      : isSaving
        ? "saving"
        : "active";
  const handleDelete = () => {
    if (!selectedItem) return;
    if (window.confirm(`Delete ${selectedName}? This removes it from the website after save.`)) {
      remove();
    }
  };
  return (
    <section className="admin-editor">
      <div className="section-head"><h2>{title}</h2><button type="button" onClick={onNew}>+ New</button></div>
      <div className="editor-layout">
        <div className="admin-list" aria-label={`${title} list`}>
          {list.map((item) => {
            const status = getAdminItemStatus(item);
            return (
              <button type="button" className={item.id === activeId ? "selected" : ""} key={item.id} onClick={() => pick(structuredClone(item))}>
                <span>{item.name || item.title || item.code}</span>
                <small className={status.danger ? "danger" : ""}>{status.text}</small>
              </button>
            );
          })}
        </div>
        <div className="editor-workspace">
          {draft}
          <div className="actions editor-actions">
            <div className="editor-actions-left">
              <button type="button" className="editor-save-btn" onClick={save} disabled={isSaving}>
                {isSaving ? "Saving..." : "Save Changes"}
              </button>
              {saveStatus && <span className={`inline-save-hint ${statusKind}`}>{saveStatus}</span>}
            </div>
            <button type="button" className="ghost delete-action" onClick={handleDelete} disabled={!selectedItem}>Delete selected</button>
          </div>
        </div>
      </div>
    </section>
  );
}

function AdminStatusMessage({ message }) {
  if (!message) return null;
  const normalized = message.toLowerCase();
  const kind = normalized.includes("failed") || normalized.includes("required") || normalized.includes("expired") ? "error" : normalized.includes("only") || normalized.includes("retry") ? "warning" : normalized.includes("saving") ? "saving" : "active";
  return <div className={`admin-toast ${kind}`} role="status" aria-live="polite">{message}</div>;
}

function textToList(value) {
  return Array.isArray(value) ? value : value.split("\n").map((item) => item.trim()).filter(Boolean);
}

async function optimizeDataUrl(dataUrl, maxDim = 400, quality = 0.75) {
  if (!dataUrl || typeof dataUrl !== "string" || !dataUrl.startsWith("data:image/") || dataUrl.length < 35000) {
    return dataUrl;
  }
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      if (image.width <= maxDim && image.height <= maxDim && dataUrl.length < 50000) {
        return resolve(dataUrl);
      }
      const scale = Math.min(1, maxDim / Math.max(image.width, image.height));
      const width = Math.max(1, Math.round(image.width * scale));
      const height = Math.max(1, Math.round(image.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0, width, height);
      resolve(canvas.toDataURL("image/webp", quality));
    };
    image.onerror = () => resolve(dataUrl);
    image.src = dataUrl;
  });
}

async function optimizeAllStoreImages(store, updateStore, setStatus) {
  if (setStatus) setStatus("⚡ Optimizing & compressing images...");
  try {
    let changed = false;
    const newSettings = { ...store.settings };
    if (newSettings.logoImage && newSettings.logoImage.length > 40000) {
      const optimizedLogo = await optimizeDataUrl(newSettings.logoImage, 240, 0.75);
      if (optimizedLogo !== newSettings.logoImage) {
        newSettings.logoImage = optimizedLogo;
        changed = true;
      }
    }
    const newProducts = await Promise.all(
      store.products.map(async (p) => {
        if (p.image && p.image.length > 40000) {
          const opt = await optimizeDataUrl(p.image, 400, 0.75);
          if (opt !== p.image) {
            changed = true;
            return { ...p, image: opt };
          }
        }
        return p;
      })
    );
    const newCategories = await Promise.all(
      store.categories.map(async (c) => {
        if (c.image && c.image.length > 40000) {
          const opt = await optimizeDataUrl(c.image, 320, 0.75);
          if (opt !== c.image) {
            changed = true;
            return { ...c, image: opt };
          }
        }
        return c;
      })
    );
    const newOffers = await Promise.all(
      store.offers.map(async (o) => {
        if (o.image && o.image.length > 40000) {
          const opt = await optimizeDataUrl(o.image, 400, 0.75);
          if (opt !== o.image) {
            changed = true;
            return { ...o, image: opt };
          }
        }
        return o;
      })
    );

    if (changed) {
      await updateStore(
        (s) => ({
          ...s,
          settings: newSettings,
          products: newProducts,
          categories: newCategories,
          offers: newOffers,
        }),
        "⚡ All images compressed! Catalog now loads instantly.",
        "✕ Failed to save optimized images"
      );
    } else if (setStatus) {
      setStatus("✓ Images are already fully optimized!");
    }
  } catch {
    if (setStatus) setStatus("✕ Optimization encountered an error.");
  }
}

function readImageFile(file, done, maxSize = 400, quality = 0.75) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, maxSize / Math.max(image.width, image.height));
      const width = Math.max(1, Math.round(image.width * scale));
      const height = Math.max(1, Math.round(image.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0, width, height);
      done(canvas.toDataURL("image/webp", quality));
    };
    image.onerror = () => done(reader.result);
    image.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function Footer({ settings }) {
  const logoSrc = (!settings.logoImage || settings.logoImage.startsWith("data:image")) ? "/logo-icon.png?v=2" : settings.logoImage;
  return (
    <footer>
      <div style={{ display: "inline-flex", alignItems: "center", gap: "10px" }}>
        <img
          src={logoSrc}
          alt={settings.siteName}
          style={{ width: "32px", height: "32px", borderRadius: "8px", objectFit: "contain", background: "#ffffff", border: "1px solid #E2E8F0", padding: "1px" }}
          onError={(e) => { e.currentTarget.src = "/logo-icon.png?v=2"; }}
        />
        <strong>{settings.siteName}</strong>
      </div>
      <span>{settings.footerText}</span>
      <span>{settings.contact}</span>
      <a href={settings.instagram}>Instagram</a>
      {whatsappGroupUrl(settings) && <a href={whatsappGroupUrl(settings)} target="_blank">WhatsApp Group</a>}
    </footer>
  );
}

function Empty({ title, action }) {
  return <div className="empty"><h2>{title}</h2>{action && <button onClick={action}>Back to products</button>}</div>;
}

export default App;
