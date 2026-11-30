import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { backend } from '../../backend';
import { lookupBarcode } from '../../catalog-assist/eanLookup';
import { scanFromImage } from '../../catalog-assist/barcode';
import { draftDescription, inferFromText, mergeSuggestions, type Suggestion } from '../../catalog-assist/infer';
import { recognizeText } from '../../catalog-assist/ocr';
import { shopConfig } from '../../config/shop.config';
import { centsToInput, fmtDate, fmtMoney, movementLabel, parseMoney } from '../../core/format';
import { pluginContext, usePlugins } from '../../core/plugins';
import type { PendingDemand, Product } from '../../core/types';
import { isValidEan } from '../../core/validate';
import { Modal } from '../../components/Modal';
import { PhotoCapture } from '../../components/PhotoCapture';
import { ScanInput } from '../../components/ScanInput';
import { StockBadge } from '../../components/ui';
import { toast } from '../../state/toast';
import { useAction, useAsync } from '../../state/useAsync';
import { DemandBanner, PageHead } from './common';

interface FormState {
  barcode: string;
  sku: string;
  name: string;
  category: string;
  gameSystem: string;
  faction: string;
  publisher: string;
  price: string;
  cost: string;
  stock: string;
  minStock: string;
  location: string;
  tags: string;
  description: string;
  allowBackorder: boolean;
  featured: boolean;
  images: string[];
}

const empty = (): FormState => ({
  barcode: '',
  sku: '',
  name: '',
  category: '',
  gameSystem: '',
  faction: '',
  publisher: '',
  price: '',
  cost: '',
  stock: '1',
  minStock: String(shopConfig.defaults.minStock),
  location: '',
  tags: '',
  description: '',
  allowBackorder: shopConfig.defaults.allowBackorder,
  featured: false,
  images: [],
});

function fromProduct(p: Product): FormState {
  return {
    barcode: p.barcode ?? '',
    sku: p.sku,
    name: p.name,
    category: p.category,
    gameSystem: p.gameSystem ?? '',
    faction: p.faction ?? '',
    publisher: p.publisher ?? '',
    price: centsToInput(p.price),
    cost: centsToInput(p.cost),
    stock: String(p.stock),
    minStock: String(p.minStock),
    location: p.location ?? '',
    tags: p.tags.join(', '),
    description: p.description,
    allowBackorder: p.allowBackorder,
    featured: !!p.featured,
    images: p.images,
  };
}

export function ProductFormPage() {
  const { id } = useParams();
  const isNew = !id;
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [f, setF] = useState<FormState>(() => ({ ...empty(), barcode: params.get('barcode') ?? '' }));
  const [product, setProduct] = useState<Product | null>(null);
  const [existing, setExisting] = useState<Product | null>(null);
  const [eanSuggestions, setEanSuggestions] = useState<Suggestion[]>([]);
  const [ocrSuggestion, setOcrSuggestion] = useState<Suggestion | null>(null);
  const [ocrProgress, setOcrProgress] = useState<number | null>(null);
  const [lookupState, setLookupState] = useState<'idle' | 'loading' | 'done'>('idle');
  const { busy, run } = useAction();
  const { data: all = [] } = useAsync(() => backend.products.list({ includeInactive: true }));

  const set = <K extends keyof FormState>(k: K, val: FormState[K]) => setF((s) => ({ ...s, [k]: val }));

  // Cargar producto en modo edición
  useEffect(() => {
    if (!id) return;
    backend.products.get(id).then((p) => {
      if (p) {
        setProduct(p);
        setF(fromProduct(p));
      }
    });
  }, [id]);

  // Al cambiar el código de barras (alta): ¿existe ya? ¿qué sabemos de él?
  useEffect(() => {
    const code = f.barcode.trim();
    if (!isNew || code.length < 6) {
      setExisting(null);
      return;
    }
    let cancelled = false;
    (async () => {
      const ex = await backend.products.findByBarcode(code).catch(() => null);
      if (cancelled) return;
      setExisting(ex);
      if (ex) return;
      const learned = await backend.products.suggestFromBarcode(code).catch(() => null);
      if (learned && !cancelled) {
        setF((s) => ({
          ...s,
          publisher: s.publisher || learned.publisher || '',
          category: s.category || learned.category || '',
          gameSystem: s.gameSystem || learned.gameSystem || '',
        }));
      }
      setLookupState('loading');
      const res = await lookupBarcode(code);
      if (cancelled) return;
      setEanSuggestions(res);
      setLookupState('done');
    })();
    return () => {
      cancelled = true;
    };
  }, [f.barcode, isNew]);

  const suggestion = useMemo(() => {
    const list = [...eanSuggestions, ...(ocrSuggestion ? [ocrSuggestion] : [])];
    return list.length ? mergeSuggestions(list) : null;
  }, [eanSuggestions, ocrSuggestion]);

  const categories = useMemo(() => [...new Set([...shopConfig.categories, ...all.map((p) => p.category)])], [all]);
  const systems = useMemo(() => [...new Set([...shopConfig.gameSystems.map((g) => g.value), ...all.map((p) => p.gameSystem).filter(Boolean)])] as string[], [all]);
  const publishers = useMemo(() => [...new Set([...shopConfig.publishers.map((g) => g.value), ...all.map((p) => p.publisher).filter(Boolean)])] as string[], [all]);
  const factions = useMemo(() => [...new Set(all.map((p) => p.faction).filter(Boolean))] as string[], [all]);
  const locations = useMemo(() => [...new Set(all.map((p) => p.location).filter(Boolean))] as string[], [all]);

  const addPhoto = async (dataUrl: string) => {
    setF((s) => ({ ...s, images: [...s.images, dataUrl].slice(0, 8) }));
    if (!f.barcode) {
      const code = await scanFromImage(dataUrl);
      if (code) {
        set('barcode', code);
        toast.ok(`Código de barras leído de la foto: ${code}`);
      }
    }
  };

  const runOcr = async () => {
    if (!f.images.length) return toast.info('Primero haz una foto de la caja o del producto');
    setOcrProgress(0);
    try {
      let text = '';
      for (let i = 0; i < f.images.length; i++) {
        text += '\n' + (await recognizeText(f.images[i]!, (p) => setOcrProgress((i + p) / f.images.length)));
      }
      const s = inferFromText(text, 'Foto (OCR)');
      setOcrSuggestion(s);
      if (!s.name && !s.category) toast.warn('No se ha podido leer texto útil. Prueba con una foto más cercana y con buena luz.');
    } catch (e) {
      toast.error(`OCR no disponible: ${(e as Error).message}`);
    } finally {
      setOcrProgress(null);
    }
  };

  const applyAll = () => {
    if (!suggestion) return;
    setF((s) => {
      const next = {
        ...s,
        name: s.name || suggestion.name || '',
        category: s.category || suggestion.category || '',
        gameSystem: s.gameSystem || suggestion.gameSystem || '',
        publisher: s.publisher || suggestion.publisher || '',
      };
      next.description = s.description || suggestion.description || draftDescription({ ...next, specs: suggestion.specs });
      return next;
    });
    toast.ok('Sugerencias aplicadas: revísalas antes de guardar');
  };

  const save = () =>
    run(async () => {
      const price = parseMoney(f.price);
      if (Number.isNaN(price)) throw new Error('Precio no válido');
      const cost = f.cost ? parseMoney(f.cost) : undefined;
      if (cost !== undefined && Number.isNaN(cost)) throw new Error('Coste no válido');
      if (f.barcode && /^\d+$/.test(f.barcode) && [8, 12, 13].includes(f.barcode.length) && !isValidEan(f.barcode)) {
        toast.warn('Ojo: el dígito de control del EAN no cuadra. Revisa el código.');
      }
      const input = {
        barcode: f.barcode || undefined,
        sku: f.sku,
        name: f.name,
        category: f.category,
        gameSystem: f.gameSystem,
        faction: f.faction,
        publisher: f.publisher,
        price,
        cost,
        minStock: Number(f.minStock) || 0,
        location: f.location,
        tags: f.tags.split(',').map((t) => t.trim()).filter(Boolean),
        description: f.description,
        allowBackorder: f.allowBackorder,
        featured: f.featured,
        images: f.images,
      };
      if (isNew) {
        const p = await backend.products.create({ ...input, stock: Number(f.stock) || 0 });
        toast.ok(`"${p.name}" dado de alta con ${p.stock} ud.`);
        nav(params.get('back') === 'scan' ? '/admin/escanear' : `/admin/productos/${p.id}`);
      } else {
        const p = await backend.products.update(id!, input);
        setProduct(p);
        toast.ok('Guardado');
      }
    }, toast.error);

  return (
    <div>
      <PageHead title={isNew ? 'Alta de producto' : `Editar: ${product?.name ?? ''}`}>
        {!isNew && product && <StockBadge product={product} />}
      </PageHead>

      {!isNew && product && <StockPanel product={product} onChange={setProduct} />}

      <div className="form-grid">
        <section className="card">
          <h3>1 · Código de barras</h3>
          <p className="muted small">Usa la pistola lectora, la cámara, o haz una foto donde se vea el código.</p>
          <ScanInput autoFocus={isNew && !f.barcode} onScan={(c) => set('barcode', c)} placeholder="Escanea el código…" />
          <label className="mt">Código actual<input value={f.barcode} onChange={(e) => set('barcode', e.target.value)} placeholder="(sin código)" /></label>
          {existing && (
            <div className="warn-box">
              Ya existe un producto con este código: <strong>{existing.name}</strong> ({existing.stock} ud.{existing.active ? '' : ', DE BAJA'}).{' '}
              <Link to={`/admin/productos/${existing.id}`}>Abrir ficha</Link> · <Link to="/admin/escanear">Dar entrada en Escanear</Link>
            </div>
          )}
          {isNew && lookupState === 'loading' && <p className="muted small">Buscando el código en bases de datos públicas…</p>}
          {isNew && lookupState === 'done' && eanSuggestions.length === 0 && f.barcode && !existing && (
            <p className="muted small">El código no está en bases públicas (normal en wargames). Usa las fotos para autocompletar.</p>
          )}

          <h3 className="mt">2 · Fotos</h3>
          <p className="muted small">Haz una foto del producto y otra de la caja donde se lea el nombre. Se usan para la tienda y para autocompletar (OCR, en tu dispositivo, gratis).</p>
          <PhotoCapture onPhoto={addPhoto} />
          {f.images.length > 0 && (
            <div className="photo-strip">
              {f.images.map((src, i) => (
                <div key={i} className="photo">
                  <img src={src} alt={`Foto ${i + 1}`} />
                  {i === 0 && <span className="badge">Principal</span>}
                  <div className="photo-actions">
                    {i > 0 && <button type="button" className="btn-icon" title="Hacer principal" onClick={() => set('images', [src, ...f.images.filter((_, j) => j !== i)])}>★</button>}
                    <button type="button" className="btn-icon" title="Quitar" onClick={() => set('images', f.images.filter((_, j) => j !== i))}>✕</button>
                  </div>
                </div>
              ))}
            </div>
          )}
          <button type="button" className="btn mt" disabled={ocrProgress !== null || !f.images.length} onClick={runOcr}>
            {ocrProgress !== null ? `Leyendo texto… ${Math.round(ocrProgress * 100)}%` : '🔎 Autocompletar leyendo las fotos'}
          </button>

          {suggestion && (
            <div className="suggest">
              <div className="row between center">
                <strong>Sugerencias</strong>
                <span className="muted small">{[...new Set(suggestion.sources)].join(' + ')}</span>
              </div>
              {suggestion.nameCandidates.length > 0 && (
                <div>
                  <span className="muted small">Nombre (pulsa para usar):</span>
                  <div className="chips">
                    {suggestion.nameCandidates.map((c) => (
                      <button type="button" key={c} className="chip" onClick={() => set('name', c)}>{c}</button>
                    ))}
                  </div>
                </div>
              )}
              <dl className="kv">
                {suggestion.category && <><dt>Categoría</dt><dd><button type="button" className="chip" onClick={() => set('category', suggestion.category!)}>{suggestion.category}</button></dd></>}
                {suggestion.gameSystem && <><dt>Sistema</dt><dd><button type="button" className="chip" onClick={() => set('gameSystem', suggestion.gameSystem!)}>{suggestion.gameSystem}</button></dd></>}
                {suggestion.publisher && <><dt>Fabricante</dt><dd><button type="button" className="chip" onClick={() => set('publisher', suggestion.publisher!)}>{suggestion.publisher}</button></dd></>}
                {suggestion.specs.length > 0 && <><dt>Datos</dt><dd>{suggestion.specs.join(' · ')}</dd></>}
              </dl>
              <button type="button" className="btn btn-accent btn-sm" onClick={applyAll}>Aplicar a campos vacíos</button>
            </div>
          )}
        </section>

        <form
          className="card form"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <h3>3 · Datos del producto</h3>
          <label>Nombre *<input value={f.name} onChange={(e) => set('name', e.target.value)} required minLength={2} maxLength={200} /></label>
          <div className="two">
            <label>Categoría *
              <input list="dl-cat" value={f.category} onChange={(e) => set('category', e.target.value)} required />
            </label>
            <label>Sistema de juego
              <input list="dl-sys" value={f.gameSystem} onChange={(e) => set('gameSystem', e.target.value)} />
            </label>
          </div>
          <div className="two">
            <label>Facción / línea<input list="dl-fac" value={f.faction} onChange={(e) => set('faction', e.target.value)} /></label>
            <label>Fabricante / editorial<input list="dl-pub" value={f.publisher} onChange={(e) => set('publisher', e.target.value)} /></label>
          </div>
          <div className="three">
            <label>PVP (€) *<input inputMode="decimal" value={f.price} onChange={(e) => set('price', e.target.value)} required placeholder="0,00" /></label>
            <label>Coste (€)<input inputMode="decimal" value={f.cost} onChange={(e) => set('cost', e.target.value)} placeholder="0,00" /></label>
            <label>SKU<input value={f.sku} onChange={(e) => set('sku', e.target.value)} placeholder="auto" /></label>
          </div>
          <div className="three">
            {isNew ? (
              <label>Stock inicial<input type="number" min={0} value={f.stock} onChange={(e) => set('stock', e.target.value)} /></label>
            ) : (
              <label>Stock<input value={product?.stock ?? ''} disabled title="El stock se cambia con movimientos (arriba)" /></label>
            )}
            <label>Stock mínimo<input type="number" min={0} value={f.minStock} onChange={(e) => set('minStock', e.target.value)} /></label>
            <label>Ubicación<input list="dl-loc" value={f.location} onChange={(e) => set('location', e.target.value)} placeholder="Estantería A1" /></label>
          </div>
          <label>Descripción
            <textarea rows={5} value={f.description} onChange={(e) => set('description', e.target.value)} maxLength={5000} />
          </label>
          <button type="button" className="btn btn-sm" onClick={() => set('description', draftDescription({ ...f, specs: suggestion?.specs }))}>✎ Generar descripción base</button>
          <label>Etiquetas (separadas por comas)<input value={f.tags} onChange={(e) => set('tags', e.target.value)} /></label>
          <label className="check"><input type="checkbox" checked={f.allowBackorder} onChange={(e) => set('allowBackorder', e.target.checked)} /> Permitir comprar bajo pedido cuando no hay stock</label>
          <label className="check"><input type="checkbox" checked={f.featured} onChange={(e) => set('featured', e.target.checked)} /> Destacado en portada</label>
          <button className="btn btn-accent" disabled={busy}>{isNew ? 'Dar de alta' : 'Guardar cambios'}</button>

          <datalist id="dl-cat">{categories.map((c) => <option key={c} value={c} />)}</datalist>
          <datalist id="dl-sys">{systems.map((c) => <option key={c} value={c} />)}</datalist>
          <datalist id="dl-pub">{publishers.map((c) => <option key={c} value={c} />)}</datalist>
          <datalist id="dl-fac">{factions.map((c) => <option key={c} value={c} />)}</datalist>
          <datalist id="dl-loc">{locations.map((c) => <option key={c} value={c} />)}</datalist>
        </form>
      </div>
    </div>
  );
}

/** Panel de stock en la ficha: entradas/salidas, recuento, baja, demanda y movimientos */
function StockPanel({ product, onChange }: { product: Product; onChange(p: Product): void }) {
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const [demand, setDemand] = useState<PendingDemand | null>(null);
  const [baja, setBaja] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const { busy, run } = useAction();
  const nav = useNavigate();
  const { enabled } = usePlugins();
  const actions = enabled.flatMap((p) => p.productActions ?? []);
  const { data: movements = [], reload } = useAsync(() => backend.inventory.movements(product.id, 30), [product.id, product.stock, product.active]);

  const refreshDemand = () => backend.inventory.pendingDemand(product.id).then(setDemand);
  useEffect(() => {
    refreshDemand();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id, product.stock]);

  const refresh = async () => {
    const p = await backend.products.get(product.id);
    if (p) onChange(p);
    reload();
  };

  return (
    <section className="card mb">
      <div className="stock-panel">
        <div className="stock-now">
          <div className="stat-value">{product.stock}</div>
          <div className="muted small">uds. en stock · mín. {product.minStock}</div>
        </div>
        <div className="row gap wrap center">
          <input type="number" className="qty" min={1} value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))} aria-label="Cantidad" />
          <input placeholder="Nota (proveedor, albarán…)" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
          <button className="btn btn-ok" disabled={busy || !product.active} onClick={() => run(async () => {
            const r = await backend.inventory.adjust(product.id, qty, 'entrada', note);
            onChange(r.product);
            setDemand(r.demand);
            setNote('');
            toast.ok(`+${qty} ud.`);
            if (r.demand.totalUnits) toast.warn('¡Este artículo tiene pedidos o peticiones pendientes!');
            reload();
          }, toast.error)}>+ Entrada</button>
          <button className="btn btn-danger" disabled={busy} onClick={() => run(async () => {
            const r = await backend.inventory.adjust(product.id, -qty, 'salida', note || 'Salida manual');
            onChange(r.product);
            setNote('');
            toast.ok(`−${qty} ud.`);
            reload();
          }, toast.error)}>− Salida</button>
          <button className="btn" disabled={busy} onClick={() => run(async () => {
            const r = await backend.inventory.setCount(product.id, qty, note || undefined);
            onChange(r.product);
            toast.ok(`Stock fijado a ${qty}`);
            reload();
          }, toast.error)}>= Recuento</button>
        </div>
        <div className="row gap wrap">
          {product.active ? (
            <button className="btn btn-sm" onClick={() => setBaja(true)}>⛔ Dar de baja</button>
          ) : (
            <button className="btn btn-sm btn-ok" onClick={() => run(async () => { onChange(await backend.products.reactivate(product.id)); toast.ok('Producto reactivado'); reload(); }, toast.error)}>↺ Dar de alta de nuevo</button>
          )}
          <Link className="btn btn-sm" to={`/producto/${product.id}`}>Ver en tienda</Link>
          {actions.map((a) => (
            <button key={a.id} className="btn btn-sm" onClick={() => Promise.resolve(a.run(product, pluginContext)).catch(toast.error)}>{a.label}</button>
          ))}
          {confirmDelete ? (
            <>
              <button className="btn btn-sm btn-danger" onClick={() => run(async () => { await backend.products.remove(product.id); toast.ok('Producto eliminado'); nav('/admin/productos'); }, toast.error)}>¿Seguro? Borrar</button>
              <button className="btn btn-sm" onClick={() => setConfirmDelete(false)}>No</button>
            </>
          ) : (
            <button className="btn btn-sm btn-ghost-danger" onClick={() => setConfirmDelete(true)}>🗑 Borrar definitivamente</button>
          )}
        </div>
      </div>
      {demand && <DemandBanner demand={demand} productId={product.id} stock={product.stock} onAllocated={refresh} />}
      <details className="mt">
        <summary>Últimos movimientos ({movements.length})</summary>
        <table className="table small">
          <tbody>
            {movements.map((m) => (
              <tr key={m.id}>
                <td>{fmtDate(m.createdAt)}</td>
                <td>{movementLabel[m.type]}</td>
                <td className={m.delta > 0 ? 'pos' : m.delta < 0 ? 'neg' : ''}>{m.delta > 0 ? '+' : ''}{m.delta}</td>
                <td>→ {m.stockAfter}</td>
                <td>{m.userName}</td>
                <td className="muted">{m.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      {baja && <BajaModal product={product} onClose={() => setBaja(false)} onDone={(p) => { onChange(p); reload(); }} />}
      <div className="muted small mt">Valor en stock: {fmtMoney(product.stock * (product.cost ?? 0))} (a coste)</div>
    </section>
  );
}

function BajaModal({ product, onClose, onDone }: { product: Product; onClose(): void; onDone(p: Product): void }) {
  const [reason, setReason] = useState('Descatalogado');
  const [zero, setZero] = useState(product.stock > 0);
  const { busy, run } = useAction();
  return (
    <Modal title={`Dar de baja: ${product.name}`} onClose={onClose}>
      <form className="form" onSubmit={(e) => { e.preventDefault(); run(async () => { onDone(await backend.products.deactivate(product.id, reason, zero)); toast.ok('Producto dado de baja'); onClose(); }, toast.error); }}>
        <p className="muted">El producto deja de mostrarse en la tienda, pero se conserva su historial. Puedes reactivarlo cuando quieras.</p>
        <label>Motivo
          <select value={reason} onChange={(e) => setReason(e.target.value)}>
            <option>Descatalogado</option>
            <option>Pérdida / extravío</option>
            <option>Producto dañado</option>
            <option>Robo</option>
            <option>Devuelto a proveedor</option>
            <option>Otro</option>
          </select>
        </label>
        {product.stock > 0 && <label className="check"><input type="checkbox" checked={zero} onChange={(e) => setZero(e.target.checked)} /> Poner a 0 las {product.stock} ud. de stock (registrar como baja)</label>}
        <button className="btn btn-danger" disabled={busy}>Confirmar baja</button>
      </form>
    </Modal>
  );
}
