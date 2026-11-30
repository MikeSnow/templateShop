import { Link } from 'react-router-dom';
import { backend } from '../../backend';
import type { PendingDemand } from '../../core/types';
import { toast } from '../../state/toast';

/** Aviso destacado: el artículo escaneado/recibido tiene pedidos o peticiones pendientes */
export function DemandBanner({ demand, productId, stock, onAllocated }: { demand: PendingDemand; productId: string; stock: number; onAllocated?(): void }) {
  if (demand.totalUnits === 0) return null;
  return (
    <div className="demand-banner" role="alert">
      <div className="demand-title">🔔 ¡Este artículo está pedido! ({demand.totalUnits} ud. pendientes)</div>
      {demand.orders.length > 0 && (
        <ul>
          {demand.orders.map((o) => (
            <li key={o.orderId}>
              <Link to={`/admin/pedidos/${o.orderId}`}>Pedido #{o.number}</Link> — {o.customerName}: {o.qty} ud. esperando stock
            </li>
          ))}
        </ul>
      )}
      {demand.requests.length > 0 && (
        <ul>
          {demand.requests.map((r) => (
            <li key={r.requestId}>
              <Link to="/admin/peticiones">Petición</Link> de {r.customerName}: {r.qty} ud. — “{r.text.slice(0, 80)}”
            </li>
          ))}
        </ul>
      )}
      <div className="row gap wrap">
        {demand.orders.length > 0 && stock > 0 && (
          <button
            className="btn btn-accent"
            onClick={async () => {
              try {
                const r = await backend.inventory.allocateBackorders(productId);
                toast.ok(r.allocated ? `Asignadas ${r.allocated} ud. a los pedidos ${r.ordersUpdated.map((n) => '#' + n).join(', ')}` : 'No había stock que asignar');
                onAllocated?.();
              } catch (e) {
                toast.error(e);
              }
            }}
          >
            Reservar stock para estos pedidos
          </button>
        )}
        {demand.requests.length > 0 && <span className="muted small">Marca las peticiones como “Disponible” para avisar al cliente.</span>}
      </div>
    </div>
  );
}

export function PageHead({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="page-head">
      <h1>{title}</h1>
      <div className="row gap wrap">{children}</div>
    </div>
  );
}
