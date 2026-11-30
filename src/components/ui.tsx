import type { ReactNode } from 'react';
import { Link, Navigate, useLocation } from 'react-router-dom';
import { placeholderImage } from '../core/image';
import { fmtMoney } from '../core/format';
import type { Product } from '../core/types';
import { useAuth } from '../state/auth';

export function ProductImage({ product, className }: { product: Pick<Product, 'images' | 'name' | 'category'>; className?: string }) {
  const src = product.images[0] ?? placeholderImage(product.name);
  return <img className={className ?? 'product-img'} src={src} alt={product.name} loading="lazy" />;
}

export function StockBadge({ product }: { product: Product }) {
  if (!product.active) return <span className="badge badge-muted">De baja</span>;
  if (product.stock <= 0) return product.allowBackorder ? <span className="badge badge-warn">Bajo pedido</span> : <span className="badge badge-danger">Agotado</span>;
  if (product.stock <= product.minStock) return <span className="badge badge-warn">Últimas {product.stock} uds.</span>;
  return <span className="badge badge-ok">En stock</span>;
}

export function ProductCard({ product }: { product: Product }) {
  return (
    <Link to={`/producto/${product.id}`} className="card product-card">
      <ProductImage product={product} />
      <div className="product-card-body">
        <div className="muted small">{product.gameSystem ?? product.category}</div>
        <div className="product-name">{product.name}</div>
        <div className="row between center">
          <strong className="price">{fmtMoney(product.price)}</strong>
          <StockBadge product={product} />
        </div>
      </div>
    </Link>
  );
}

export function RequireAuth({ children, staff }: { children: ReactNode; staff?: boolean }) {
  const { user, loading, isStaff } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="page"><p className="muted">Cargando…</p></div>;
  if (!user) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (staff && !isStaff) return <div className="page"><h2>Acceso restringido</h2><p>Esta zona es solo para el personal de la tienda.</p></div>;
  return <>{children}</>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}

export function Stat({ label, value, tone, to }: { label: string; value: ReactNode; tone?: 'warn' | 'danger' | 'ok'; to?: string }) {
  const inner = (
    <>
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </>
  );
  return to ? <Link to={to} className={`card stat ${tone ? `stat-${tone}` : ''}`}>{inner}</Link> : <div className={`card stat ${tone ? `stat-${tone}` : ''}`}>{inner}</div>;
}
