import { useCallback, useEffect, useState } from "react";
import { FetchError } from "@medusajs/js-sdk";
import { gatewayUrl, publishableKey, sdk } from "./lib/sdk";
import "./App.css";

const CART_STORAGE = "mvp_cart_id";

type ProductRow = {
  id: string;
  title: string;
  variants?: { id: string; title?: string | null }[];
};

function firstVariantId(p: ProductRow): string | null {
  const v = p.variants?.[0];
  return v?.id ?? null;
}

function formatMoney(amount: number | undefined | null, currency?: string | null) {
  if (amount == null) return "—";
  const code = (currency || "EUR").toUpperCase();
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency: code,
    }).format(amount / 100);
  } catch {
    return `${(amount / 100).toFixed(2)} ${code}`;
  }
}

export default function App() {
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [regionId, setRegionId] = useState<string | null>(null);
  const [products, setProducts] = useState<ProductRow[]>([]);
  const [cart, setCart] = useState<Record<string, unknown> | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loggedIn, setLoggedIn] = useState(false);
  const [orderId, setOrderId] = useState("");
  const [orderJson, setOrderJson] = useState<string | null>(null);

  const refreshAuth = useCallback(async () => {
    const t = await sdk.client.getToken();
    setLoggedIn(Boolean(t));
  }, []);

  const loadCart = useCallback(async (cartId: string) => {
    const { cart: c } = await sdk.store.cart.retrieve(cartId);
    setCart(c as unknown as Record<string, unknown>);
  }, []);

  useEffect(() => {
    void refreshAuth();
  }, [refreshAuth]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      if (!publishableKey) {
        setBanner(
          "Задайте VITE_MEDUSA_PUBLISHABLE_KEY в storefront/.env (ключ из Medusa Admin после seed).",
        );
        setLoading(false);
        return;
      }
      try {
        const { regions } = await sdk.store.region.list();
        const reg = regions?.[0];
        if (!reg?.id) {
          throw new Error("Нет регионов. В backend выполните: npm run seed");
        }
        if (cancelled) return;
        setRegionId(reg.id);
        const { products: plist } = await sdk.store.product.list({
          region_id: reg.id,
          limit: 24,
          fields: "*variants",
        });
        if (cancelled) return;
        setProducts((plist || []) as ProductRow[]);
        const existing = localStorage.getItem(CART_STORAGE);
        if (existing) {
          try {
            await loadCart(existing);
          } catch {
            localStorage.removeItem(CART_STORAGE);
          }
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : String(e));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadCart]);

  const ensureCartId = async (): Promise<string> => {
    if (!regionId) throw new Error("Регион не загружен");
    const existing = localStorage.getItem(CART_STORAGE);
    if (existing) {
      try {
        await sdk.store.cart.retrieve(existing);
        return existing;
      } catch {
        localStorage.removeItem(CART_STORAGE);
      }
    }
    const { cart: created } = await sdk.store.cart.create({ region_id: regionId });
    localStorage.setItem(CART_STORAGE, created.id);
    return created.id;
  };

  const addToCart = async (p: ProductRow) => {
    setError(null);
    const vid = firstVariantId(p);
    if (!vid) {
      setError("У товара нет варианта для добавления в корзину.");
      return;
    }
    setBusy(true);
    try {
      const cid = await ensureCartId();
      const { cart: updated } = await sdk.store.cart.createLineItem(cid, {
        variant_id: vid,
        quantity: 1,
      });
      setCart(updated as unknown as Record<string, unknown>);
    } catch (e) {
      if (e instanceof FetchError) {
        setError(`${e.message} (${e.status ?? "?"})`);
      } else {
        setError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLogin = async () => {
    setError(null);
    setOrderJson(null);
    setBusy(true);
    try {
      const res = await fetch(`${gatewayUrl}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as { token?: string; message?: string };
      if (!res.ok) {
        throw new Error(data.message || `HTTP ${res.status}`);
      }
      if (!data.token) {
        throw new Error("Ответ без token");
      }
      await sdk.client.setToken(data.token);
      await refreshAuth();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleRegister = async () => {
    setError(null);
    setBusy(true);
    try {
      await sdk.auth.register("customer", "emailpass", { email, password });
      // Password is set via auth.register; POST /store/customers does not accept `password` in v2.
      await sdk.store.customer.create({
        email,
        first_name: "Demo",
        last_name: "User",
      });
      await sdk.client.clearToken();
      await handleLogin();
    } catch (e) {
      if (e instanceof FetchError) {
        setError(`${e.message} (${e.status ?? "?"})`);
      } else {
        setError(e instanceof Error ? e.message : String(e));
      }
    } finally {
      setBusy(false);
    }
  };

  const handleLogout = async () => {
    await sdk.client.clearToken();
    await refreshAuth();
    setOrderJson(null);
  };

  const loadOrder = async () => {
    setError(null);
    setOrderJson(null);
    const token = await sdk.client.getToken();
    if (!token) {
      setError("Сначала войдите (JWT нужен для заказа).");
      return;
    }
    if (!orderId.trim()) {
      setError("Введите id заказа (например order_...).");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch(
        `${gatewayUrl}/api/orders/${encodeURIComponent(orderId.trim())}`,
        {
          headers: { Authorization: `Bearer ${token}` },
        },
      );
      const text = await res.text();
      let body: unknown;
      try {
        body = JSON.parse(text) as unknown;
      } catch {
        body = text;
      }
      if (!res.ok) {
        throw new Error(
          typeof body === "object" && body !== null && "message" in body
            ? String((body as { message: string }).message)
            : text || `HTTP ${res.status}`,
        );
      }
      setOrderJson(JSON.stringify(body, null, 2));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const items = (cart?.items as Array<Record<string, unknown>> | undefined) || [];
  const currencyCode = (cart?.currency_code as string | undefined) || "eur";
  const total = cart?.total as number | undefined;

  return (
    <div className="app">
      <h1>MVP: Medusa + Go + Vite</h1>
      {banner && <div className="banner">{banner}</div>}
      {error && <div className="banner">{error}</div>}
      {loading ? (
        <p className="muted">Загрузка…</p>
      ) : (
        <>
          <section>
            <h2>Каталог</h2>
            <div className="grid products">
              {products.map((p) => (
                <div key={p.id} className="card">
                  <h3>{p.title}</h3>
                  <p className="muted">
                    {firstVariantId(p) ? `variant: ${firstVariantId(p)}` : "нет варианта"}
                  </p>
                  <button
                    type="button"
                    className="primary"
                    disabled={busy || !firstVariantId(p)}
                    onClick={() => void addToCart(p)}
                  >
                    В корзину
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section>
            <h2>Корзина</h2>
            <div className="card">
              {!cart ? (
                <p className="muted">Корзина пуста — добавьте товар.</p>
              ) : (
                <>
                  <p className="muted">cart: {String(cart.id)}</p>
                  {items.length === 0 ? (
                    <p className="muted">Нет позиций.</p>
                  ) : (
                    items.map((line) => (
                      <div key={String(line.id)} className="line">
                        <span>
                          {String(line.quantity ?? 1)} × {String(line.title ?? "item")}
                        </span>
                        <span>
                          {formatMoney(line.unit_price as number, currencyCode)}
                        </span>
                      </div>
                    ))
                  )}
                  <p style={{ marginTop: "0.75rem" }}>
                    <strong>Итого:</strong>{" "}
                    {formatMoney(total, currencyCode)}
                  </p>
                </>
              )}
            </div>
          </section>

          <section>
            <h2>Аккаунт (через Go)</h2>
            <div className="card">
              <p className="muted">
                Статус: {loggedIn ? "вошли (JWT в localStorage)" : "гость"}
              </p>
              <form
                className="inline"
                onSubmit={(e) => {
                  e.preventDefault();
                  void handleLogin();
                }}
              >
                <input
                  type="email"
                  placeholder="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="email"
                />
                <input
                  type="password"
                  placeholder="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                />
                <button type="submit" className="primary" disabled={busy}>
                  Войти
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRegister()}
                >
                  Регистрация + вход
                </button>
                <button type="button" disabled={busy} onClick={() => void handleLogout()}>
                  Выйти
                </button>
              </form>
            </div>
          </section>

          <section>
            <h2>Заказ (через Go)</h2>
            <div className="card">
              <div className="row">
                <input
                  type="text"
                  placeholder="order_id"
                  value={orderId}
                  onChange={(e) => setOrderId(e.target.value)}
                />
                <button type="button" className="primary" disabled={busy} onClick={() => void loadOrder()}>
                  Загрузить
                </button>
              </div>
              {orderJson && <pre className="order">{orderJson}</pre>}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
