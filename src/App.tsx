import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AdminLayout, StoreLayout } from './components/Layouts';
import { RequireAuth } from './components/ui';
import { PluginsProvider } from './core/plugins';
import { AccountPage, NewRequestPage } from './pages/account';
import { LoginPage, RegisterPage, SetupPage } from './pages/auth';
import { CartPage, CheckoutPage, DemoPaymentPage } from './pages/checkout';
import { PosPage } from './pages/admin/Pos';
import { ProductFormPage } from './pages/admin/ProductForm';
import { ScanPage } from './pages/admin/Scan';
import { DashboardPage, InventoryPage, MovementsPage, OrderDetailPage, OrdersPage, PluginRoute, PluginsPage, RequestsPage, SettingsPage, UsersPage } from './pages/admin/pages';
import { CatalogPage, HomePage, ProductPage } from './pages/store';
import { AuthProvider, useAuth } from './state/auth';
import { CartProvider } from './state/cart';
import { Toaster } from './state/toast';

function Routing() {
  const { needsSetup, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="page muted">Cargando…</div>;
  if (needsSetup && loc.pathname !== '/setup') return <Navigate to="/setup" replace />;
  return (
    <Routes>
      <Route element={<StoreLayout />}>
        <Route index element={<HomePage />} />
        <Route path="catalogo" element={<CatalogPage />} />
        <Route path="producto/:id" element={<ProductPage />} />
        <Route path="carrito" element={<CartPage />} />
        <Route path="checkout" element={<RequireAuth><CheckoutPage /></RequireAuth>} />
        <Route path="pago/:id" element={<RequireAuth><DemoPaymentPage /></RequireAuth>} />
        <Route path="login" element={<LoginPage />} />
        <Route path="registro" element={<RegisterPage />} />
        <Route path="setup" element={<SetupPage />} />
        <Route path="cuenta" element={<RequireAuth><AccountPage /></RequireAuth>} />
        <Route path="cuenta/peticion" element={<RequireAuth><NewRequestPage /></RequireAuth>} />
      </Route>
      <Route path="admin" element={<RequireAuth staff><AdminLayout /></RequireAuth>}>
        <Route index element={<DashboardPage />} />
        <Route path="escanear" element={<ScanPage />} />
        <Route path="tpv" element={<PosPage />} />
        <Route path="productos" element={<InventoryPage />} />
        <Route path="productos/nuevo" element={<ProductFormPage key="new" />} />
        <Route path="productos/:id" element={<ProductFormPage />} />
        <Route path="pedidos" element={<OrdersPage />} />
        <Route path="pedidos/:id" element={<OrderDetailPage />} />
        <Route path="peticiones" element={<RequestsPage />} />
        <Route path="movimientos" element={<MovementsPage />} />
        <Route path="usuarios" element={<UsersPage />} />
        <Route path="plugins" element={<PluginsPage />} />
        <Route path="ajustes" element={<SettingsPage />} />
        <Route path="p/:path" element={<PluginRoute />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

// HashRouter: funciona en GitHub Pages (sin reescrituras de servidor) y dentro de la APK (Capacitor)
export default function App() {
  return (
    <HashRouter>
      <AuthProvider>
        <PluginsProvider>
          <CartProvider>
            <Routing />
            <Toaster />
          </CartProvider>
        </PluginsProvider>
      </AuthProvider>
    </HashRouter>
  );
}
