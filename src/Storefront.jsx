import { useEffect, useState } from "react";
import { availableVariations, hasAvailableVariation, isAvailable, lowestVariation, money, stockLimit, whatsappUrl } from "./storefrontUtils";
import { getProductRules } from "./storeData";
import "./Storefront.css";

export function Icon({ name, size = 20 }) {
  const paths = {
    arrow: <path d="M5 12h14M13 6l6 6-6 6" />,
    back: <path d="M19 12H5m6-6-6 6 6 6" />,
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 4 4" /></>,
    bag: <><path d="M5 7h14l1 14H4L5 7Z" /><path d="M8 8V6a4 4 0 0 1 8 0v2" /></>,
    chat: <><path d="M21 11.5a9 9 0 0 1-13 8L3 21l1.5-5A9 9 0 1 1 21 11.5Z" /><path d="M8 9h8M8 13h5" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    close: <path d="m6 6 12 12M6 18 18 6" />,
    track: <><path d="M9 11l3 3L22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" /></>,
    shield: <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />,
    zap: <path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z" />,
    card: <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M2 10h20" /></>,
    spark: <path d="M12 3l1.9 5.8H20l-4.9 3.6 1.9 5.8L12 14.6 7 18.2l1.9-5.8L4 8.8h6.1L12 3z" />,
    info: <><circle cx="12" cy="12" r="9.5" /><path d="M12 11v5M12 8h.01" /></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name] || paths.arrow}</svg>;
}

export function StoreHeader({ settings, cartCount, navigate, goBack, route, user, customerWhatsapp, onSignIn, onSignOut, onUpdateName }) {
  const [profileOpen, setProfileOpen] = useState(false);
  const rawName = (user?.displayName || "").trim();
  const isPhoneOnlyName = !rawName || /^\+?\d{10,13}$/.test(rawName);
  const firstName = !isPhoneOnlyName
    ? rawName.split(" ")[0]
    : (user?.email ? user.email.split("@")[0] : (user?.phoneNumber ? user.phoneNumber.slice(-4) : "Profile"));
  const avatarLetter = (firstName || "U").slice(0, 1).toUpperCase();

  return (
    <>
      <header className="shop-header">
        <div className="shop-header-inner">
          <div className="header-left">
            {route !== "/" && <button className="back-button" onClick={goBack}><Icon name="back" size={18} /><span>Back</span></button>}
            <button className="shop-brand" onClick={() => navigate("/")} aria-label={`${settings.siteName}, home`}>
              <img src={settings.logoImage && !settings.logoImage.startsWith("data:image") ? settings.logoImage : "/logo-icon.png"} alt="" width="32" height="32" />
              <span>{settings.siteName}</span>
            </button>
          </div>
          <nav className="shop-nav" aria-label="Main navigation">
            <button type="button" className={`header-nav-link${route === "/offers" ? " active" : ""}`} onClick={() => navigate("/offers")}>Offers</button>
            <button type="button" className={`header-nav-link header-track-btn${route === "/track" ? " active" : ""}`} onClick={() => navigate("/track")} aria-label="Track Order"><Icon name="track" size={16} /><span>Track Order</span></button>
            <a className="header-help" href={whatsappUrl(settings, "Hello Premium Hub, I need help with a subscription.")} target="_blank" rel="noopener noreferrer" aria-label="Get help on WhatsApp"><Icon name="chat" size={18} /><span>Help</span></a>
            {user ? (
              <button type="button" className="header-user-pill header-profile-btn" onClick={() => setProfileOpen(true)} aria-label="Open profile">
                {user.photoURL ? <img src={user.photoURL} alt="" width="24" height="24" referrerPolicy="no-referrer" /> : <span className="user-initial">{avatarLetter}</span>}
                <span className="user-name">{firstName}</span>
                <span className="profile-status-dot" aria-hidden="true" />
              </button>
            ) : (
              <button type="button" className="header-signin-btn" onClick={onSignIn}>
                <svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true">
                  <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                  <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                  <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                </svg>
                <span>Sign in</span>
              </button>
            )}
            <button className="shop-bag" onClick={() => navigate("/cart")} aria-label={`Cart, ${cartCount} ${cartCount === 1 ? "item" : "items"}`}><Icon name="bag" size={18} /><span>Cart</span><b>{cartCount}</b></button>
          </nav>
        </div>
      </header>
      {profileOpen && user && (
        <ProfileModal
          user={user}
          customerWhatsapp={customerWhatsapp}
          onClose={() => setProfileOpen(false)}
          onNavigateTrack={() => { setProfileOpen(false); navigate("/track"); }}
          onUpdateName={onUpdateName}
          onSignOut={() => { setProfileOpen(false); onSignOut(); }}
        />
      )}
    </>
  );
}

function ProfileModal({ user, customerWhatsapp, onClose, onNavigateTrack, onUpdateName, onSignOut }) {
  const initialName = user?.displayName && !/^\+?\d{10,13}$/.test(user.displayName.trim()) ? user.displayName : "";
  const [nameInput, setNameInput] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState("");
  const phone = customerWhatsapp || user?.phoneNumber || "";
  const email = user?.email || "";
  const avatarLetter = (initialName || email || phone || "U").slice(0, 1).toUpperCase();

  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleSave = async (e) => {
    e.preventDefault();
    const clean = nameInput.trim();
    if (!clean || !onUpdateName) return;
    setSaving(true);
    setSavedMsg("");
    try {
      await onUpdateName(clean);
      setSavedMsg("Name saved!");
      setTimeout(() => setSavedMsg(""), 2200);
    } catch {
      setSavedMsg("Could not save. Please retry.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ph-qv-overlay" role="dialog" aria-modal="true" aria-label="Your profile" onClick={onClose}>
      <div className="ph-profile-modal" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="ph-qv-close" onClick={onClose} aria-label="Close profile">&times;</button>

        <div className="ph-profile-head">
          {user.photoURL ? (
            <img src={user.photoURL} alt="" width="54" height="54" referrerPolicy="no-referrer" />
          ) : (
            <div className="ph-profile-avatar">{avatarLetter}</div>
          )}
          <div>
            <strong>{initialName || (phone ? phone : "Your Profile")}</strong>
            {email && <small>{email}</small>}
            {phone && <small>WhatsApp: {phone}</small>}
          </div>
        </div>

        <form className="ph-profile-form" onSubmit={handleSave}>
          <label htmlFor="ph-profile-name-input">Your name</label>
          <div className="ph-profile-name-row">
            <input
              id="ph-profile-name-input"
              type="text"
              placeholder="Enter your name"
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              maxLength={60}
            />
            <button type="submit" disabled={saving || !nameInput.trim()}>
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
          {savedMsg && <p className="ph-profile-saved" role="status">{savedMsg}</p>}
        </form>

        <button type="button" className="ph-profile-nav-btn" onClick={onNavigateTrack}>
          <Icon name="track" size={17} />
          <span>My Verified Orders &amp; Receipts</span>
          <Icon name="arrow" size={16} />
        </button>

        <div className="ph-profile-divider" />

        <button type="button" className="ph-profile-logout-btn" onClick={onSignOut}>
          Logout
        </button>
      </div>
    </div>
  );
}

export function StoreHome(props) {
  return <Catalog {...props} settings={props.store.settings} />;
}

export function Catalog({ ctx, settings, addToCart, cart = [], navigate, isCatalogLoading, page = false }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState("recommended");
  const [selectedPlans, setSelectedPlans] = useState({});
  const [quickView, setQuickView] = useState(null);
  const search = query.trim().toLowerCase();
  const filtered = ctx.products.filter(product => {
    const text = [product.name, product.shortDescription, ctx.categoryById[product.categoryId]?.name].join(" ").toLowerCase();
    return (category === "all" || product.categoryId === category) && (!search || text.includes(search));
  }).sort((a, b) => {
    if (sort === "price") return Number(lowestVariation(a)?.price ?? Infinity) - Number(lowestVariation(b)?.price ?? Infinity);
    return Number(hasAvailableVariation(b)) - Number(hasAvailableVariation(a)) || (a.order || 0) - (b.order || 0);
  });
  const reset = () => { setQuery(""); setCategory("all"); };
  return (
    <section className="shop-container shop-catalog" id="subscriptions">
      {!page ? (
        <div className="store-hero">
          <div className="store-hero-main">
            <span className="hero-live-pill"><i aria-hidden="true" /> Verified Subscriptions</span>
            <h1>Premium Digital Subscriptions, Simplified.</h1>
            <p>Genuine OTT, AI, music, and creator plans at fair prices with fast activation and full-duration warranty.</p>
            <div className="store-hero-actions">
              <a href="#catalog-search" className="hero-primary-btn" onClick={(e) => { e.preventDefault(); document.getElementById("catalog-search")?.scrollIntoView({ behavior: "smooth", block: "center" }); }}>Browse plans <Icon name="arrow" size={16} /></a>
              <button type="button" className="hero-secondary-btn" onClick={() => navigate("/offers")}>Hot deals</button>
              <button type="button" className="hero-secondary-btn" onClick={() => navigate("/track")}>Track order</button>
            </div>
          </div>
          <div className="store-trust-strip" aria-label="Store guarantees">
            <div className="trust-item"><span className="trust-icon"><Icon name="zap" size={17} /></span><div><strong>Instant delivery</strong><small>Fast activation after payment</small></div></div>
            <div className="trust-item"><span className="trust-icon"><Icon name="shield" size={17} /></span><div><strong>Full plan warranty</strong><small>Replacement guarantee</small></div></div>
            <div className="trust-item"><span className="trust-icon"><Icon name="card" size={17} /></span><div><strong>Easy UPI checkout</strong><small>Pay with any UPI app</small></div></div>
            <div className="trust-item"><span className="trust-icon"><Icon name="chat" size={17} /></span><div><strong>Dedicated support</strong><small>Fast help on WhatsApp</small></div></div>
          </div>
        </div>
      ) : (
        <div className="catalog-heading">
          <div><h1>All subscriptions</h1><p>Choose a plan, add to cart, and verify instantly via UPI.</p></div>
          <button className="offers-link" onClick={() => navigate("/offers")}>Offers <Icon name="arrow" size={16} /></button>
        </div>
      )}
      {!page && <OfferHighlight offers={ctx.activeOffers} ctx={ctx} addToCart={addToCart} navigate={navigate} />}
      <div className="shop-search">
        <Icon name="search" size={21} />
        <label className="visually-hidden" htmlFor={page ? "products-search" : "catalog-search"}>Search subscriptions</label>
        <input id={page ? "products-search" : "catalog-search"} type="search" placeholder="Search Netflix, Spotify, ChatGPT…" value={query} onChange={event => setQuery(event.target.value)} autoComplete="off" />
        {query && <button onClick={() => setQuery("")} aria-label="Clear search"><Icon name="close" size={18} /></button>}
      </div>
      <div className="shop-categories" aria-label="Filter by category">
        <button className={category === "all" ? "selected" : ""} onClick={() => setCategory("all")} aria-pressed={category === "all"}>All</button>
        {ctx.categories.filter(c => ctx.products.some(p => p.categoryId === c.id)).map(c => <button key={c.id} className={category === c.id ? "selected" : ""} onClick={() => setCategory(c.id)} aria-pressed={category === c.id}>{c.name.replace(/ Subscriptions| Tools| & Utilities/g, "")}</button>)}
      </div>
      <div className="catalog-meta">
        <p role="status">{isCatalogLoading ? "Loading products…" : `${filtered.length} ${filtered.length === 1 ? "product" : "products"}`}</p>
        <label><span className="visually-hidden">Sort subscriptions</span><select value={sort} onChange={event => setSort(event.target.value)}><option value="recommended">Recommended</option><option value="price">Price: low to high</option></select></label>
      </div>
      {isCatalogLoading ? <div className="shop-product-grid" aria-label="Loading subscriptions">{Array.from({ length: 6 }, (_, i) => <div className="shop-product-skeleton" key={i} />)}</div> : filtered.length ? (
        <div className="shop-product-grid">{filtered.map(product => <StoreProductCard key={product.id} product={product} category={ctx.categoryById[product.categoryId]} addToCart={addToCart} cart={cart} navigate={navigate} selectedVariationId={selectedPlans[product.id]} onPlanChange={id => setSelectedPlans(plans => ({ ...plans, [product.id]: id }))} onOpenQuickView={(prod, varId) => setQuickView({ product: prod, variationId: varId })} />)}</div>
      ) : (
        <div className="shop-empty"><h2>No products found</h2><p>Try another name or clear your filters.</p><button onClick={reset}>Clear filters</button><a href={whatsappUrl(settings, `Hello Premium Hub, do you have ${query.trim() || "other subscription plans"}?`)} target="_blank" rel="noopener noreferrer">Ask us on WhatsApp</a></div>
      )}
      {quickView && (
        <ProductQuickViewModal
          product={quickView.product}
          initialVariationId={quickView.variationId}
          category={ctx.categoryById[quickView.product.categoryId]}
          cart={cart}
          addToCart={addToCart}
          navigate={navigate}
          onClose={() => setQuickView(null)}
        />
      )}
    </section>
  );
}

function OfferHighlight({ offers = [], ctx, addToCart, navigate }) {
  const visible = offers.slice(0, 3);
  if (!visible.length) return null;
  const chooseOffer = (offer) => {
    const items = resolveOfferItems(offer, ctx);
    if (items.length && items.every(item => addToCart?.(item.productId, item.variationId, 1, item.price))) {
      navigate("/cart");
      return;
    }
    navigate("/offers");
  };
  return (
    <section className="offer-highlight" aria-label="Hot offers">
      <div className="offer-highlight-head">
        <div>
          <span>Hot offers</span>
          <strong>Best deals today</strong>
        </div>
        <button onClick={() => navigate("/offers")}>View all offers <Icon name="arrow" size={16} /></button>
      </div>
      <div className="offer-highlight-list">
        {visible.map(offer => (
          <button className="offer-highlight-item" key={offer.id} onClick={() => chooseOffer(offer)} aria-label={`Add ${offer.title} offer to cart`}>
            <div className="offer-highlight-media">
              {/combo|heavy/i.test(offer.title || "") ? <OfferFallback title={offer.title} /> : offer.image?.trim() ? <img src={offer.image} alt="" width="48" height="48" loading="eager" decoding="async" /> : <OfferFallback title={offer.title} />}
            </div>
            <div className="offer-highlight-copy">
              <b>{offer.title}</b>
              {offer.itemName && <span className="offer-item-sub">{offer.itemName}</span>}
              {offer.description && <small className="offer-highlight-description">{offer.description}</small>}
            </div>
            <div className="offer-highlight-price">
              <strong>{money(offer.price)}</strong>
              {offer.originalPrice > offer.price && <s>{money(offer.originalPrice)}</s>}
              <em className="offer-add-note">Add</em>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}

function resolveOfferItems(offer, ctx) {
  if (offer.productId && offer.variationId) return [{ productId: offer.productId, variationId: offer.variationId, price: Number(offer.price) }];

  const text = `${offer.title || ""} ${offer.itemName || ""}`.toLowerCase();
  const findProduct = (...terms) => ctx.products.find(product => {
    const productText = `${product.id} ${product.slug} ${product.name}`.toLowerCase();
    return terms.some(term => productText.includes(term));
  });
  const findVariation = (product, ...terms) => {
    const available = availableVariations(product);
    return available.find(variation => terms.some(term => variation.name.toLowerCase().includes(term))) || lowestVariation(product);
  };
  const offerPrice = Number(offer.price);

  if (/combo|heavy/.test(text)) {
    const netflix = findProduct("netflix");
    const prime = findProduct("prime");
    const netflixVariation = findVariation(netflix, "1 month");
    const primeVariation = findVariation(prime, "1 month");
    const items = [
      netflix && netflixVariation ? { productId: netflix.id, variationId: netflixVariation.id, basePrice: Number(netflixVariation.price) } : null,
      prime && primeVariation ? { productId: prime.id, variationId: primeVariation.id, basePrice: Number(primeVariation.price) } : null,
    ].filter(Boolean);
    if (items.length < 2 || !Number.isFinite(offerPrice)) return items.map(({ basePrice, ...item }) => ({ ...item, price: basePrice }));
    const total = items.reduce((sum, item) => sum + item.basePrice, 0);
    let remaining = offerPrice;
    return items.map((item, index) => {
      const price = index === items.length - 1 ? remaining : Math.max(0, Math.round((item.basePrice / total) * offerPrice));
      remaining -= price;
      return { productId: item.productId, variationId: item.variationId, price };
    });
  }

  const product = text.includes("spotify") || text.includes("spotyfi")
    ? findProduct("spotify")
    : text.includes("hotstar") ? (findProduct("hotstar premium") || findProduct("jiohotstar") || findProduct("hotstar")) : null;
  const variation = product ? findVariation(product, "3 month", "3 months", "1 month") : null;
  return product && variation ? [{ productId: product.id, variationId: variation.id, price: Number.isFinite(offerPrice) ? offerPrice : Number(variation.price) }] : [];
}

function OfferFallback({ title }) {
  const combo = /combo|heavy/i.test(title || "");
  if (combo) {
    return <i className="combo-offer-visual" aria-label="Netflix and Prime combo"><em>N</em><em>Prime</em></i>;
  }
  return <i className="deal-offer-visual" aria-label="Offer">%</i>;
}

export function StoreProductCard({ product, category, addToCart, cart = [], navigate, selectedVariationId, onPlanChange, onOpenQuickView }) {
  const [variationId, setVariationId] = useState("");
  const [added, setAdded] = useState(false);
  const variations = product.variations || [];
  const selected = variations.find(v => v.id === (selectedVariationId || variationId)) || lowestVariation(product);
  const available = availableVariations(product);
  const inCart = cart.find(item => item.productId === product.id && item.variationId === selected?.id)?.quantity || 0;
  const soldOut = !product.active || available.length === 0;
  const canAdd = !soldOut && isAvailable(selected) && inCart < stockLimit(selected);
  useEffect(() => {
    if (!added) return;
    const timer = setTimeout(() => setAdded(false), 1000);
    return () => clearTimeout(timer);
  }, [added]);
  const add = () => {
    if (selected && addToCart(product.id, selected.id)) setAdded(true);
  };
  const openDetails = (targetVarId) => {
    if (onOpenQuickView) {
      onOpenQuickView(product, targetVarId || selected?.id || "");
    } else {
      navigate(`/products/${product.slug}`);
    }
  };
  const choosePlan = (id) => {
    setVariationId(id);
    if (onPlanChange) onPlanChange(id);
    setAdded(false);
    openDetails(id);
  };
  const discountPct = selected && Number(selected.originalPrice) > Number(selected.price)
    ? Math.round(((Number(selected.originalPrice) - Number(selected.price)) / Number(selected.originalPrice)) * 100)
    : 0;
  return (
    <article className={`shop-product${soldOut ? " unavailable" : ""}`}>
      <div className="product-card-top">
        <span className="product-cat-tag">{category?.name?.replace(/ Subscriptions| Tools| & Utilities/g, "") || "Digital"}</span>
        <span className={`product-stock-pill${soldOut ? " out" : ""}`}>
          <i aria-hidden="true" /> {soldOut ? "Sold out" : "Instant"}
        </span>
      </div>
      <div className="product-identity" onClick={() => openDetails(selected?.id)} style={{ cursor: "pointer" }}>
        <img src={product.image} alt="" width="50" height="50" loading="lazy" decoding="async" />
        <div>
          <button type="button" className="product-name" onClick={(e) => { e.stopPropagation(); openDetails(selected?.id); }}>{product.name}</button>
          <p>{product.shortDescription || category?.name || "Digital subscription"}</p>
        </div>
      </div>
      <div className="product-plan" role="radiogroup" aria-label={`${product.name} plan`}>
        {variations.length ? variations.map(v => {
          const active = selected?.id === v.id;
          const disabled = !isAvailable(v);
          return (
            <button
              type="button"
              className={`plan-choice${active ? " selected" : ""}`}
              key={v.id}
              disabled={disabled}
              role="radio"
              aria-checked={active}
              onClick={() => choosePlan(v.id)}
            >
              <span>{v.name}</span>
              <strong>{money(v.price)}</strong>
              {disabled && <small>Sold out</small>}
            </button>
          );
        }) : <span className="no-plans">No plans available</span>}
      </div>
      <div className="product-bottom">
        <button type="button" className="product-price product-price-btn" onClick={() => openDetails(selected?.id)} aria-label={`View ${product.name} description and rules`}>
          <div className="product-price-line">
            <strong>{selected ? money(selected.price) : "—"}</strong>
            {selected && Number(selected.originalPrice) > Number(selected.price) && <s>{money(selected.originalPrice)}</s>}
            {discountPct > 0 && <em className="product-save-tag">{discountPct}% OFF</em>}
          </div>
          <small aria-live="polite">{inCart > 0 ? `${inCart} in cart` : selected?.name || ""}</small>
        </button>
        <button className={added ? "add-cart-button added" : "add-cart-button"} disabled={!canAdd} onClick={add} aria-label={`Add ${product.name} ${selected?.name || ""} to cart`}>
          {added ? <><Icon name="check" size={17} /> Added</> : soldOut ? "Sold out" : canAdd ? <><span className="add-symbol">+</span> Add to cart</> : "In cart"}
        </button>
      </div>
    </article>
  );
}

function ProductQuickViewModal({ product, initialVariationId, category, cart = [], addToCart, navigate, onClose }) {
  const variations = product.variations || [];
  const [variationId, setVariationId] = useState(
    () => initialVariationId || lowestVariation(product)?.id || variations[0]?.id || ""
  );
  const [added, setAdded] = useState(false);

  const selected = variations.find((v) => v.id === variationId) || lowestVariation(product) || variations[0];
  const inCart = cart.find((item) => item.productId === product.id && item.variationId === selected?.id)?.quantity || 0;
  const soldOut = !product.active || availableVariations(product).length === 0;
  const canBuy = !soldOut && isAvailable(selected) && inCart < stockLimit(selected);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const handleAdd = () => {
    if (selected && addToCart(product.id, selected.id)) {
      setAdded(true);
      setTimeout(() => setAdded(false), 1800);
    }
  };

  const handleBuyNow = () => {
    if (selected && canBuy) {
      addToCart(product.id, selected.id);
    }
    onClose();
    navigate("/cart");
  };

  return (
    <div className="ph-qv-overlay" role="dialog" aria-modal="true" aria-label={product.name} onClick={onClose}>
      <div className="ph-qv-modal ph-qv-flex" onClick={(e) => e.stopPropagation()}>
        <div className="ph-qv-header-sticky">
          <div className="ph-qv-head">
            <img src={product.image} alt={product.name} width="48" height="48" />
            <div>
              <span className="product-cat-tag">{category?.name?.replace(/ Subscriptions| Tools| & Utilities/g, "") || "Digital"}</span>
              <h2>{product.name}</h2>
            </div>
          </div>
          <button type="button" className="ph-qv-close" onClick={onClose} aria-label="Close">
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className="ph-qv-scroll">
          <div className="ph-qv-plans" role="radiogroup" aria-label="Select plan">
            {variations.map((v) => {
              const active = selected?.id === v.id;
              const disabled = !isAvailable(v);
              return (
                <button
                  key={v.id}
                  type="button"
                  className={`plan-choice${active ? " selected" : ""}`}
                  disabled={disabled}
                  onClick={() => { setVariationId(v.id); setAdded(false); }}
                >
                  <span>{v.name}</span>
                  <strong>{money(v.price)}</strong>
                </button>
              );
            })}
          </div>

          <DescriptionFeaturesBox product={product} rules={getProductRules(product)} />
        </div>

        <div className="ph-qv-footer-sticky">
          <div className="ph-qv-price-bar">
            <div>
              <small>{selected?.name || "Selected plan"}</small>
              <div className="ph-qv-price-nums">
                <strong>{selected ? money(selected.price) : "—"}</strong>
                {selected && Number(selected.originalPrice) > Number(selected.price) && (
                  <s>{money(selected.originalPrice)}</s>
                )}
              </div>
            </div>
            {inCart > 0 && <span className="ph-qv-incart">{inCart} in cart</span>}
          </div>

          <div className="ph-qv-actions">
            <button type="button" className="ph-qv-btn add" disabled={!canBuy} onClick={handleAdd}>
              {added ? <><Icon name="check" size={16} /> Added</> : "Add to cart"}
            </button>
            <button type="button" className="ph-qv-btn buy" disabled={soldOut} onClick={handleBuyNow}>
              Buy now <Icon name="arrow" size={16} />
            </button>
          </div>
          <button type="button" className="ph-qv-more" onClick={onClose}>
            + Add more products
          </button>
        </div>
      </div>
    </div>
  );
}

export function DescriptionFeaturesBox({ product, rules = [] }) {
  const description = product?.description || product?.shortDescription || "";
  const features = Array.isArray(product?.features) ? product.features.filter(Boolean) : [];
  const ruleList = Array.isArray(rules) ? rules.filter(Boolean) : [];
  if (!description && !features.length && !ruleList.length) return null;

  return (
    <div className="ph-desc-box">
      <div className="ph-desc-head">
        <span className="ph-desc-icon" aria-hidden="true"><Icon name="info" size={19} /></span>
        <h3>Description &amp; features</h3>
      </div>

      {description && <p className="ph-desc-copy">{description}</p>}

      {features.length > 0 && (
        <ul className="ph-desc-features">
          {features.map((item) => (
            <li key={item}>
              <span className="ph-desc-check" aria-hidden="true"><Icon name="check" size={16} /></span>
              <span>{item}</span>
            </li>
          ))}
        </ul>
      )}

      {ruleList.length > 0 && (
        <div className="ph-desc-rules">
          <div className="ph-desc-rules-head">
            <span className="ph-desc-icon" aria-hidden="true"><Icon name="shield" size={16} /></span>
            <h4>Rules after purchase</h4>
          </div>
          <ul>
            {ruleList.map((rule) => (
              <li key={rule}>
                <span className="ph-desc-check" aria-hidden="true"><Icon name="check" size={14} /></span>
                <span>{rule}</span>
              </li>
            ))}
          </ul>
          <p className="ph-desc-warning">
            <span aria-hidden="true"><Icon name="info" size={15} /></span>
            <span>Breaking any of these rules will void your warranty and support.</span>
          </p>
        </div>
      )}
    </div>
  );
}

export function StoreOffers({ offers, settings }) {
  return <div className="shop-offer-grid">{offers.map(offer => (
    <article className="shop-offer" key={offer.id}>
      <div className="offer-identity">{offer.image && <img src={offer.image} alt="" width="78" height="78" loading="lazy" />}<div><small>Special offer</small><h2>{offer.title}</h2>{offer.itemName && <strong>{offer.itemName}</strong>}</div></div>
      <p>{offer.description}</p>
      <div className="offer-bottom"><div><strong>{money(offer.price)}</strong>{offer.originalPrice > offer.price && <s>{money(offer.originalPrice)}</s>}</div><a href={whatsappUrl(settings, `Hello Premium Hub, I’d like the ${offer.title}${offer.itemName ? ` (${offer.itemName})` : ""} offer for ${money(offer.price)}. Please confirm availability and payment details.`)} target="_blank" rel="noopener noreferrer">Order this offer <Icon name="arrow" size={17} /></a></div>
    </article>
  ))}</div>;
}
