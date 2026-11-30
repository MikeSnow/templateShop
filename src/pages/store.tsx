import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { backend } from '../backend';
import { shopConfig } from '../config/shop.config';
import { fmtMoney } from '../core/format';
import { searchProducts } from '../core/search';
import { Empty, ProductCard, ProductImage, StockBadge } from '../components/ui';
import { Modal } from '../components/Modal';
import { useAuth } from '../state/auth';
import { useCart } from '../state/cart';
import { toast } from '../state/toast';
import { useAction, useAsync } from '../state/useAsync';

export function HomePage() {
  const { data: products = [] } = useAsync(() => backend.products.list());
  const featured = products.filter((p) => p.featured).slice(0, 8);
  const latest = [...products].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8);
  const systems = [...new Set(products.map((p) => p.gameSystem).filter(Boolean))] as string[];
  return (
    <div className="page">
      <section className="hero">
        <div>
          <h1>{shopConfig.name}</h1>
          <p>{shopConfig.tagline}. Recoge en tienda o recíbelo en casa. ¿No encuentras algo? <Link to="/cuenta/peticion">Pídenoslo</Link> y te avisamos.</p>
          <div className="row gap wrap">
            <Link to="/catalogo" className="btn btn-accent">Ver catálogo</Link>
            <Link to="/cuenta/peticion" className="btn">Hacer una petición</Link>
          </div>
        </div>
      </section>

      <section>
        <h2>Categorías</h2>
        <div className="chips">
          {shopConfig.categories.map((c) => (
            <Link key={c} className="chip" to={`/catalogo?cat=${encodeURIComponent(c)}`}>{c}</Link>
          ))}
        </div>
        {systems.length > 0 && (
          <div className="chips mt">
            {systems.map((s) => (
              <Link key={s} className="chip chip-alt" to={`/catalogo?sys=${encodeURIComponent(s)}`}>{s}</Link>
            ))}
          </div>
        )}
      </section>

      {products.length === 0 && (
        <Empty>
          Todavía no hay productos en la tienda. Si eres el administrador, entra en <Link to="/admin">Gestión</Link> para dar de alta productos o cargar los datos de demostración.
        </Empty>
      )}
      {featured.length > 0 && (
        <section>
          <h2>Destacados</h2>
          <div className="grid">{featured.map((p) => <ProductCard key={p.id} product={p} />)}</div>
        </section>
      )}
      {latest.length > 0 && (
        <section>
          <h2>Novedades</h2>
          <div className="grid">{latest.map((p) => <ProductCard key={p.id} product={p} />)}</div>
        </section>
      )}
    </div>
  );
}

export function CatalogPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const cat = params.get('cat') ?? '';
  const sys = params.get('sys') ?? '';
  const stock = params.get('stock') === '1';
  const { data: products = [], loading } = useAsync(() => backend.products.list({ q, category: cat || undefined, gameSystem: sys || undefined, inStockOnly: stock }), [q, cat, sys, stock]);
  const { data: all = [] } = useAsync(() => backend.products.list());
  const systems = [...new Set(all.map((p) => p.gameSystem).filter(Boolean))].sort() as string[];
  const set = (k: string, val: string) => {
    const next = new URLSearchParams(params);
    if (val) next.set(k, val);
    else next.delete(k);
    setParams(next, { replace: k === 'q' });
  };
  // Caja de búsqueda controlada: se sincroniza con la URL (p.ej. al buscar desde la cabecera)
  // y busca sola al dejar de escribir
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  useEffect(() => {
    if (text.trim() === q.trim()) return;
    const t = setTimeout(() => set('q', text.trim()), 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  const approximate = !!q.trim() && products.length > 0 && searchProducts(products, q).items.length === 0;
  return (
    <div className="page">
      <h1>{q ? <>Resultados para «{q}»</> : 'Catálogo'}</h1>
      <div className="filters">
        <input type="search" placeholder="Buscar…" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && set('q', text.trim())} aria-label="Buscar" />
        <select value={cat} onChange={(e) => set('cat', e.target.value)} aria-label="Categoría">
          <option value="">Todas las categorías</option>
          {shopConfig.categories.map((c) => <option key={c}>{c}</option>)}
        </select>
        <select value={sys} onChange={(e) => set('sys', e.target.value)} aria-label="Sistema de juego">
          <option value="">Todos los sistemas</option>
          {systems.map((s) => <option key={s}>{s}</option>)}
        </select>
        <label className="check"><input type="checkbox" checked={stock} onChange={(e) => set('stock', e.target.checked ? '1' : '')} /> Solo en stock</label>
      </div>
      {!loading && approximate && <p className="muted">No hay nada que contenga todas esas palabras; te mostramos lo más parecido.</p>}
      {!loading && products.length === 0 && <Empty>No hay productos que coincidan. <Link to="/cuenta/peticion">¿Quieres que lo pidamos?</Link></Empty>}
      <div className="grid">{products.map((p) => <ProductCard key={p.id} product={p} />)}</div>
    </div>
  );
}

export function ProductPage() {
  const { id = '' } = useParams();
  const { data: product, loading } = useAsync(() => backend.products.get(id), [id]);
  const cart = useCart();
  const { user } = useAuth();
  const nav = useNavigate();
  const [qty, setQty] = useState(1);
  const [img, setImg] = useState(0);
  const [asking, setAsking] = useState(false);

  if (loading) return <div className="page muted">Cargando…</div>;
  if (!product) return <div className="page"><h2>Producto no encontrado</h2><Link to="/catalogo">Volver al catálogo</Link></div>;

  const canBuy = product.stock > 0 || product.allowBackorder;
  const backorderQty = Math.max(0, qty - product.stock);
  return (
    <div className="page">
      <Link to="/catalogo" className="muted">← Catálogo</Link>
      <div className="product-detail">
        <div>
          {product.images.length ? <img className="detail-img" src={product.images[img]} alt={product.name} /> : <ProductImage product={product} className="detail-img" />}
          {product.images.length > 1 && (
            <div className="thumbs">
              {product.images.map((src, i) => (
                <button key={i} className={i === img ? 'active' : ''} onClick={() => setImg(i)}><img src={src} alt="" /></button>
              ))}
            </div>
          )}
        </div>
        <div>
          <div className="muted">{[product.category, product.gameSystem, product.faction].filter(Boolean).join(' · ')}</div>
          <h1>{product.name}</h1>
          {product.publisher && <div className="muted">{product.publisher}</div>}
          <div className="price big">{fmtMoney(product.price)}</div>
          <StockBadge product={product} />
          <p className="desc">{product.description}</p>
          {canBuy && (
            <div className="row gap center mt">
              <input type="number" min={1} max={99} value={qty} onChange={(e) => setQty(Math.max(1, Math.min(99, Number(e.target.value) || 1)))} className="qty" aria-label="Cantidad" />
              <button
                className="btn btn-accent"
                onClick={() => {
                  cart.add(product.id, qty);
                  toast.ok('Añadido al carrito');
                }}
              >
                {product.stock > 0 ? 'Añadir al carrito' : 'Reservar (bajo pedido)'}
              </button>
            </div>
          )}
          {canBuy && backorderQty > 0 && <p className="warn-text">⚠ {backorderQty} ud. se servirán bajo pedido: te avisaremos cuando lleguen.</p>}
          {!canBuy && <p className="warn-text">Agotado y sin reposición prevista.</p>}
          {(product.stock <= 0 || !canBuy) && (
            <button className="btn mt" onClick={() => (user ? setAsking(true) : nav(`/login?next=/producto/${product.id}`))}>📝 Pedir a la tienda / avisarme</button>
          )}
          <div className="muted small mt">Ref. {product.sku}</div>
        </div>
      </div>
      {asking && <RequestModal productId={product.id} productName={product.name} onClose={() => setAsking(false)} />}
    </div>
  );
}

export function RequestModal({ productId, productName, onClose }: { productId?: string; productName?: string; onClose(): void }) {
  const [text, setText] = useState(productName ? `Quiero ${productName}` : '');
  const [qty, setQty] = useState(1);
  const { busy, run } = useAction();
  return (
    <Modal title="Petición a la tienda" onClose={onClose}>
      <form
        className="form"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await backend.requests.create({ text, qty, productId });
            toast.ok('Petición enviada. Te avisaremos cuando esté disponible.');
            onClose();
          }, toast.error);
        }}
      >
        <label>¿Qué necesitas?<textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={1000} required placeholder="Ej.: Codex de Necrones en castellano, la expansión X de un juego…" /></label>
        <label>Cantidad<input type="number" min={1} max={50} value={qty} onChange={(e) => setQty(Number(e.target.value) || 1)} /></label>
        <button className="btn btn-accent" disabled={busy}>Enviar petición</button>
      </form>
    </Modal>
  );
}
