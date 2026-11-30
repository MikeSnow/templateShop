import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { backend } from '../../backend';
import { beep } from '../../components/CameraScanner';
import { ScanInput } from '../../components/ScanInput';
import { ProductImage, StockBadge } from '../../components/ui';
import { fmtMoney } from '../../core/format';
import type { PendingDemand, Product } from '../../core/types';
import { toast } from '../../state/toast';
import { DemandBanner, PageHead } from './common';

type Mode = 'entrada' | 'salida' | 'consulta' | 'recuento';

interface LogEntry { at: number; code: string; text: string; tone: 'ok' | 'warn' | 'err' }

const modeInfo: Record<Mode, { label: string; help: string }> = {
  entrada: { label: '+ Entrada', help: 'Cada lectura SUMA la cantidad indicada (recepción de mercancía).' },
  salida: { label: '− Salida', help: 'Cada lectura RESTA la cantidad (roturas, uso interno…). Para ventas usa el TPV.' },
  consulta: { label: '? Consulta', help: 'Muestra la ficha y si hay pedidos pendientes, sin cambiar el stock.' },
  recuento: { label: '# Recuento', help: 'Inventario físico: escanea cada unidad y al final aplica el recuento.' },
};

export function ScanPage() {
  const nav = useNavigate();
  const [mode, setMode] = useState<Mode>('entrada');
  const [qty, setQty] = useState(1);
  const [current, setCurrent] = useState<{ product: Product; demand: PendingDemand } | null>(null);
  const [unknown, setUnknown] = useState<string | null>(null);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [counts, setCounts] = useState<Record<string, { product: Product; counted: number }>>({});

  const addLog = (e: Omit<LogEntry, 'at'>) => setLog((l) => [{ ...e, at: Date.now() }, ...l].slice(0, 30));

  const onScan = async (code: string) => {
    try {
      const product = await backend.products.findByBarcode(code);
      if (!product) {
        setCurrent(null);
        setUnknown(code);
        addLog({ code, text: 'Desconocido → dar de alta', tone: 'warn' });
        return;
      }
      setUnknown(null);
      if (!product.active && mode !== 'consulta') {
        setCurrent({ product, demand: await backend.inventory.pendingDemand(product.id) });
        addLog({ code, text: `${product.name} está DE BAJA`, tone: 'warn' });
        toast.warn(`"${product.name}" está dado de baja. Reactívalo desde su ficha.`);
        return;
      }
      if (mode === 'entrada') {
        const r = await backend.inventory.adjust(product.id, qty, 'entrada', 'Entrada por escáner');
        setCurrent({ product: r.product, demand: r.demand });
        addLog({ code, text: `+${qty} ${product.name} → ${r.product.stock}`, tone: r.demand.totalUnits ? 'warn' : 'ok' });
        if (r.demand.totalUnits) {
          toast.warn(`¡"${product.name}" está pedido por clientes!`);
          beep();
          setTimeout(beep, 180);
        }
      } else if (mode === 'salida') {
        const r = await backend.inventory.adjust(product.id, -qty, 'salida', 'Salida por escáner');
        setCurrent({ product: r.product, demand: await backend.inventory.pendingDemand(product.id) });
        addLog({ code, text: `−${qty} ${product.name} → ${r.product.stock}`, tone: 'ok' });
      } else if (mode === 'consulta') {
        setCurrent({ product, demand: await backend.inventory.pendingDemand(product.id) });
        addLog({ code, text: `${product.name}: ${product.stock} ud.`, tone: 'ok' });
      } else {
        setCounts((c) => ({ ...c, [product.id]: { product, counted: (c[product.id]?.counted ?? 0) + qty } }));
        setCurrent({ product, demand: await backend.inventory.pendingDemand(product.id) });
        addLog({ code, text: `Contado ${product.name}`, tone: 'ok' });
      }
    } catch (e) {
      addLog({ code, text: (e as Error).message, tone: 'err' });
      toast.error(e);
    }
  };

  const applyCounts = async () => {
    let changed = 0;
    for (const { product, counted } of Object.values(counts)) {
      try {
        const r = await backend.inventory.setCount(product.id, counted, `Recuento por escáner: ${counted}`);
        if (r.movement.delta !== 0) changed++;
      } catch (e) {
        toast.error(e);
      }
    }
    toast.ok(`Recuento aplicado. ${changed} producto(s) con diferencias corregidas.`);
    setCounts({});
  };

  return (
    <div>
      <PageHead title="Escanear stock" />
      <div className="card">
        <div className="segmented">
          {(Object.keys(modeInfo) as Mode[]).map((m) => (
            <button key={m} className={m === mode ? 'active' : ''} onClick={() => setMode(m)}>{modeInfo[m].label}</button>
          ))}
        </div>
        <p className="muted small">{modeInfo[mode].help}</p>
        <div className="row gap center wrap">
          {mode !== 'consulta' && (
            <label className="inline">Cantidad por lectura <input type="number" className="qty" min={1} max={1000} value={qty} onChange={(e) => setQty(Math.max(1, Number(e.target.value) || 1))} /></label>
          )}
        </div>
        <ScanInput onScan={onScan} continuousCamera keepFocus />
      </div>

      {unknown && (
        <div className="card warn-box mt">
          <strong>Código {unknown} no registrado.</strong>
          <p>Dalo de alta: escanea, haz fotos de la caja y se autocompleta la ficha.</p>
          <button className="btn btn-accent" onClick={() => nav(`/admin/productos/nuevo?barcode=${encodeURIComponent(unknown)}&back=scan`)}>➕ Dar de alta este producto</button>
        </div>
      )}

      {current && (
        <div className="card mt scan-result">
          <ProductImage product={current.product} className="thumb-lg" />
          <div className="grow">
            <h2><Link to={`/admin/productos/${current.product.id}`}>{current.product.name}</Link></h2>
            <div className="muted">{[current.product.category, current.product.gameSystem, current.product.location && `Ubic. ${current.product.location}`].filter(Boolean).join(' · ')}</div>
            <div className="row gap center mt">
              <span className="stat-value">{current.product.stock}</span> <span className="muted">ud.</span>
              <StockBadge product={current.product} />
              <span>{fmtMoney(current.product.price)}</span>
            </div>
            <DemandBanner
              demand={current.demand}
              productId={current.product.id}
              stock={current.product.stock}
              onAllocated={async () => {
                const p = await backend.products.get(current.product.id);
                if (p) setCurrent({ product: p, demand: await backend.inventory.pendingDemand(p.id) });
              }}
            />
          </div>
        </div>
      )}

      {mode === 'recuento' && Object.keys(counts).length > 0 && (
        <div className="card mt">
          <h3>Recuento en curso</h3>
          <table className="table">
            <thead><tr><th>Producto</th><th>Sistema</th><th>Contado</th><th>Diferencia</th></tr></thead>
            <tbody>
              {Object.values(counts).map(({ product, counted }) => (
                <tr key={product.id}>
                  <td>{product.name}</td>
                  <td>{product.stock}</td>
                  <td>
                    <input type="number" className="qty" min={0} value={counted} onChange={(e) => setCounts((c) => ({ ...c, [product.id]: { product, counted: Math.max(0, Number(e.target.value) || 0) } }))} />
                  </td>
                  <td className={counted - product.stock > 0 ? 'pos' : counted - product.stock < 0 ? 'neg' : ''}>{counted - product.stock}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="row gap end">
            <button className="btn" onClick={() => setCounts({})}>Descartar</button>
            <button className="btn btn-accent" onClick={applyCounts}>Aplicar recuento</button>
          </div>
        </div>
      )}

      {log.length > 0 && (
        <div className="card mt">
          <h3>Lecturas de esta sesión</h3>
          <ul className="scan-log">
            {log.map((l) => (
              <li key={l.at} className={`log-${l.tone}`}><code>{l.code}</code> {l.text}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
