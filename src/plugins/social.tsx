// Plugin: Redes sociales (beta)
// Genera borradores de publicación automáticamente cuando hay novedades o
// reposiciones, para copiarlos o compartirlos con el móvil (Web Share API).
// Futuro: publicación directa vía Meta Graph API / otras, desde el servidor
// (los tokens de las redes NUNCA deben vivir en el navegador).
import { useState } from 'react';
import { backend } from '../backend';
import { shopConfig } from '../config/shop.config';
import { fmtDate, fmtMoney, normalize } from '../core/format';
import type { ShopPlugin } from '../core/plugins';
import type { Product } from '../core/types';
import { toast } from '../state/toast';
import { useAsync } from '../state/useAsync';

interface Draft {
  id: string;
  productId: string;
  productName: string;
  reason: 'novedad' | 'reposicion' | 'manual';
  text: string;
  status: 'borrador' | 'publicado';
  createdAt: string;
}

const KEY = 'social.drafts';
let queue: Promise<unknown> = Promise.resolve();

/** Serializa las escrituras para no perder borradores si llegan dos eventos a la vez */
function mutate(fn: (d: Draft[]) => Draft[]) {
  queue = queue.then(async () => {
    const list = await backend.settings.get<Draft[]>(KEY, []);
    await backend.settings.set(KEY, fn(list).slice(0, 100));
  });
  return queue;
}

const tag = (s?: string) => (s ? '#' + normalize(s).replace(/[^a-z0-9]/g, '') : '');

export function postText(p: Product, reason: Draft['reason']): string {
  const head = reason === 'reposicion' ? '🔁 ¡Vuelve a estar disponible!' : reason === 'novedad' ? `🆕 ¡Novedad en ${shopConfig.name}!` : `⚔ ${shopConfig.name} recomienda`;
  const tags = ['#wargames', '#juegosdemesa', tag(p.gameSystem), tag(p.faction), tag(p.publisher), p.category === 'Pinturas' ? '#paintingwarhammer' : '', '#tiendafisica']
    .filter(Boolean)
    .join(' ');
  return `${head}\n\n${p.name}${p.gameSystem ? ` · ${p.gameSystem}` : ''}\n💶 ${fmtMoney(p.price)}\n\n📍 Disponible en tienda (${shopConfig.address}) y online.\n\n${tags}`;
}

async function addDraft(p: Product, reason: Draft['reason']) {
  await mutate((d) => [
    { id: crypto.randomUUID(), productId: p.id, productName: p.name, reason, text: postText(p, reason), status: 'borrador', createdAt: new Date().toISOString() },
    ...d,
  ]);
}

function SocialPage() {
  const { data: drafts = [], reload } = useAsync(() => backend.settings.get<Draft[]>(KEY, []));
  const { data: products = [] } = useAsync(() => backend.products.list());
  const [pick, setPick] = useState('');
  const [filter, setFilter] = useState<'borrador' | 'publicado'>('borrador');

  const update = async (id: string, patch: Partial<Draft>) => {
    await mutate((d) => d.map((x) => (x.id === id ? { ...x, ...patch } : x)));
    reload();
  };

  const share = async (d: Draft) => {
    const p = products.find((x) => x.id === d.productId);
    try {
      const files: File[] = [];
      if (p?.images[0]?.startsWith('data:image/jpeg')) {
        const blob = await (await fetch(p.images[0])).blob();
        files.push(new File([blob], 'producto.jpg', { type: 'image/jpeg' }));
      }
      if (navigator.share && (!files.length || navigator.canShare?.({ files }))) {
        await navigator.share({ text: d.text, files: files.length ? files : undefined });
      } else {
        await navigator.clipboard.writeText(d.text);
        toast.ok('Texto copiado. Pégalo en tu red social.');
      }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast.error(e);
    }
  };

  const list = drafts.filter((d) => d.status === filter);
  return (
    <div>
      <div className="page-head"><h1>📣 Redes sociales <span className="badge">beta</span></h1></div>
      <p className="muted">Se crea un borrador automáticamente al dar de alta un producto o cuando un agotado vuelve a tener stock. Revísalo, cópialo o compártelo desde el móvil a Instagram, Facebook, WhatsApp…</p>
      <div className="card row gap wrap center">
        <select value={pick} onChange={(e) => setPick(e.target.value)}>
          <option value="">Crear publicación de un producto…</option>
          {products.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button className="btn btn-accent" disabled={!pick} onClick={async () => { const p = products.find((x) => x.id === pick); if (p) { await addDraft(p, 'manual'); setPick(''); reload(); } }}>Crear borrador</button>
      </div>
      <div className="tabs mt">
        <button className={filter === 'borrador' ? 'active' : ''} onClick={() => setFilter('borrador')}>Borradores ({drafts.filter((d) => d.status === 'borrador').length})</button>
        <button className={filter === 'publicado' ? 'active' : ''} onClick={() => setFilter('publicado')}>Publicados</button>
      </div>
      {list.length === 0 && <div className="empty">No hay publicaciones aquí.</div>}
      <div className="request-grid">
        {list.map((d) => {
          const p = products.find((x) => x.id === d.productId);
          return (
            <div key={d.id} className="card social-card">
              {p?.images[0] && <img src={p.images[0]} alt="" />}
              <div className="muted small">{d.reason} · {fmtDate(d.createdAt)}</div>
              <textarea rows={8} defaultValue={d.text} onBlur={(e) => e.target.value !== d.text && update(d.id, { text: e.target.value })} />
              <div className="row gap wrap">
                <button className="btn btn-sm btn-accent" onClick={() => share(d)}>📤 Compartir</button>
                <button className="btn btn-sm" onClick={() => navigator.clipboard.writeText(d.text).then(() => toast.ok('Copiado'))}>📋 Copiar</button>
                {d.status === 'borrador' ? <button className="btn btn-sm" onClick={() => update(d.id, { status: 'publicado' })}>✔ Publicado</button> : <button className="btn btn-sm" onClick={() => update(d.id, { status: 'borrador' })}>↺ Borrador</button>}
                <button className="btn btn-sm btn-ghost-danger" onClick={async () => { await mutate((x) => x.filter((y) => y.id !== d.id)); reload(); }}>Borrar</button>
              </div>
            </div>
          );
        })}
      </div>
      <div className="card mt muted small">
        <strong>Próximamente:</strong> conexión directa con Instagram/Facebook (Meta Graph API), programación de publicaciones y estadísticas. Requiere el backend de producción, ya que las credenciales de las redes deben guardarse en el servidor.
      </div>
    </div>
  );
}

export const socialPlugin: ShopPlugin = {
  id: 'social',
  name: 'Redes sociales',
  icon: '📣',
  version: '0.1.0',
  description: 'Borradores automáticos de publicaciones para novedades y reposiciones. Compartir desde el móvil con un toque.',
  defaultEnabled: true,
  adminPages: [{ path: 'redes', label: 'Redes sociales', icon: '📣', Component: SocialPage }],
  productActions: [
    {
      id: 'social-post',
      label: '📣 Crear publicación',
      async run(product, ctx) {
        await addDraft(product, 'manual');
        ctx.toast.ok('Borrador creado en Redes sociales');
      },
    },
  ],
  setup(ctx) {
    const off1 = ctx.events.on('product.created', ({ product }) => {
      addDraft(product, 'novedad').catch(console.error);
    });
    const off2 = ctx.events.on('stock.changed', ({ product, movement }) => {
      if (movement.type === 'entrada' && movement.delta > 0 && movement.stockAfter - movement.delta <= 0 && product.active) {
        addDraft(product, 'reposicion').catch(console.error);
      }
    });
    return () => {
      off1();
      off2();
    };
  },
};
