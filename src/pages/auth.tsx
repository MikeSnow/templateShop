import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { backend } from '../backend';
import { shopConfig } from '../config/shop.config';
import { useAuth } from '../state/auth';
import { toast } from '../state/toast';
import { useAction } from '../state/useAsync';

/** Evita redirecciones abiertas: solo rutas internas */
function safeNext(next: string | null): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return '/';
  return next;
}

function PasswordHint() {
  return <small className="muted">Mínimo 10 caracteres, con letras y números.</small>;
}

export function LoginPage() {
  const { login } = useAuth();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const { busy, run } = useAction();
  return (
    <div className="page narrow">
      <form
        className="form card"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            const u = await login(email, password);
            toast.ok(`Hola, ${u.name}`);
            const next = safeNext(params.get('next'));
            nav(next === '/' && u.role !== 'customer' ? '/admin' : next);
          }, toast.error);
        }}
      >
        <h1>Entrar</h1>
        <label>Email<input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required /></label>
        <label>Contraseña<input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required /></label>
        <button className="btn btn-accent" disabled={busy}>{busy ? 'Comprobando…' : 'Entrar'}</button>
        <p className="muted">¿No tienes cuenta? <Link to={`/registro${params.get('next') ? `?next=${encodeURIComponent(params.get('next')!)}` : ''}`}>Regístrate</Link></p>
      </form>
    </div>
  );
}

export function RegisterPage() {
  const { register } = useAuth();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '', accept: false });
  const { busy, run } = useAction();
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  return (
    <div className="page narrow">
      <form
        className="form card"
        onSubmit={(e) => {
          e.preventDefault();
          if (form.password !== form.confirm) return toast.error('Las contraseñas no coinciden');
          if (!form.accept) return toast.error('Debes aceptar la política de privacidad');
          run(async () => {
            await register(form.name, form.email, form.password);
            toast.ok('Cuenta creada');
            nav(safeNext(params.get('next')));
          }, toast.error);
        }}
      >
        <h1>Crear cuenta</h1>
        <label>Nombre<input value={form.name} onChange={set('name')} autoComplete="name" required minLength={2} maxLength={100} /></label>
        <label>Email<input type="email" value={form.email} onChange={set('email')} autoComplete="email" required /></label>
        <label>Contraseña<input type="password" value={form.password} onChange={set('password')} autoComplete="new-password" required minLength={10} /><PasswordHint /></label>
        <label>Repite la contraseña<input type="password" value={form.confirm} onChange={set('confirm')} autoComplete="new-password" required /></label>
        <label className="check"><input type="checkbox" checked={form.accept} onChange={set('accept')} /> Acepto la política de privacidad de {shopConfig.name} (RGPD)</label>
        <button className="btn btn-accent" disabled={busy}>Crear cuenta</button>
      </form>
    </div>
  );
}

/** Asistente de primera ejecución: crea el administrador */
export function SetupPage() {
  const { needsSetup, refresh, isStaff } = useAuth();
  const [form, setForm] = useState({ name: '', email: '', password: '', demo: true });
  const { busy, run } = useAction();
  if (!needsSetup) return <Navigate to={isStaff ? '/admin' : '/'} replace />;
  return (
    <div className="page narrow">
      <form
        className="form card"
        onSubmit={(e) => {
          e.preventDefault();
          run(async () => {
            await backend.auth.setupAdmin(form);
            if (form.demo) await backend.admin.seedDemo();
            await refresh();
            toast.ok('Tienda configurada');
          }, toast.error);
        }}
      >
        <h1>Configuración inicial</h1>
        <p className="muted">Crea la cuenta de administrador de la tienda. En este prototipo los datos se guardan solo en este navegador.</p>
        <label>Nombre<input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></label>
        <label>Email<input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} required /></label>
        <label>Contraseña<input type="password" autoComplete="new-password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} required minLength={10} /><PasswordHint /></label>
        <label className="check"><input type="checkbox" checked={form.demo} onChange={(e) => setForm({ ...form, demo: e.target.checked })} /> Cargar catálogo de demostración</label>
        <button className="btn btn-accent" disabled={busy}>{busy ? 'Creando…' : 'Crear tienda'}</button>
      </form>
    </div>
  );
}
