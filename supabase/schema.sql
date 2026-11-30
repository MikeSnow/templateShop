-- =============================================================================
--  Esquema de producción (Supabase / PostgreSQL) para la plantilla de tienda.
--  La seguridad se aplica EN LA BASE DE DATOS con Row Level Security (RLS):
--  aunque alguien manipule el frontend, no puede leer ni escribir lo que no le toca.
--  El stock solo cambia mediante funciones SECURITY DEFINER (atómicas y auditadas).
-- =============================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------- perfiles
create type user_role as enum ('admin', 'staff', 'customer');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  name text not null check (char_length(name) between 2 and 100),
  role user_role not null default 'customer',
  phone text check (char_length(phone) <= 30),
  address text check (char_length(address) <= 300),
  created_at timestamptz not null default now()
);

-- Perfil automático al registrarse (rol SIEMPRE customer; no se fía del cliente)
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, email, name)
  values (new.id, new.email, coalesce(left(new.raw_user_meta_data ->> 'name', 100), 'Cliente'));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

create function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role in ('admin', 'staff'));
$$;

create function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and role = 'admin');
$$;

-- ---------------------------------------------------------------- productos
create table public.products (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique check (char_length(sku) <= 64),
  barcode text check (barcode ~ '^[A-Za-z0-9._-]{1,48}$'),
  name text not null check (char_length(name) between 2 and 200),
  description text not null default '' check (char_length(description) <= 5000),
  category text not null,
  game_system text,
  faction text,
  publisher text,
  price integer not null check (price >= 0),          -- céntimos, IVA incluido
  cost integer check (cost >= 0),                      -- solo personal (ver vista)
  stock integer not null default 0 check (stock >= 0),
  min_stock integer not null default 1 check (min_stock >= 0),
  location text,
  images text[] not null default '{}',
  tags text[] not null default '{}',
  active boolean not null default true,
  allow_backorder boolean not null default true,
  featured boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on public.products (barcode);

-- Vista pública sin coste ni ubicación
create view public.products_public with (security_invoker = true) as
  select id, sku, barcode, name, description, category, game_system, faction, publisher,
         price, stock, min_stock, images, tags, allow_backorder, featured, created_at
  from public.products where active;

create table public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id),
  type text not null check (type in ('alta','entrada','salida','ajuste','venta_online','venta_tienda','devolucion','baja','reactivacion')),
  delta integer not null,
  stock_after integer not null,
  note text check (char_length(note) <= 300),
  order_id uuid,
  user_id uuid references auth.users (id),
  created_at timestamptz not null default now()
);
create index on public.stock_movements (product_id, created_at desc);

-- ---------------------------------------------------------------- pedidos
create table public.orders (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 1001),
  channel text not null check (channel in ('online','tienda')),
  customer_id uuid references auth.users (id),
  customer_name text not null,
  customer_email text,
  subtotal integer not null,
  shipping_cost integer not null default 0,
  total integer not null,
  status text not null default 'pendiente_pago',
  shipping text not null check (shipping in ('recogida','envio')),
  address text,
  payment_method text not null,
  payment_ref text,
  stock_committed boolean not null default false,
  notes text check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.order_items (
  order_id uuid not null references public.orders (id) on delete cascade,
  product_id uuid not null references public.products (id),
  name text not null,
  price integer not null,       -- precio copiado del catálogo en el servidor
  qty integer not null check (qty between 1 and 99),
  backordered integer not null default 0,
  primary key (order_id, product_id)
);

create table public.order_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete cascade,
  status text not null,
  by_name text not null,
  note text,
  at timestamptz not null default now()
);

-- ---------------------------------------------------------------- peticiones y avisos
create table public.requests (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references auth.users (id) default auth.uid(),
  product_id uuid references public.products (id),
  text text not null check (char_length(text) between 3 and 1000),
  qty integer not null check (qty between 1 and 50),
  status text not null default 'abierta' check (status in ('abierta','en_gestion','disponible','cerrada','rechazada')),
  admin_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  audience text not null,               -- 'staff' o uuid de usuario
  kind text not null,
  title text not null,
  body text not null,
  link text,
  product_id uuid,
  read boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid,
  action text not null,
  detail text
);

-- ---------------------------------------------------------------- RLS
alter table public.profiles enable row level security;
alter table public.products enable row level security;
alter table public.stock_movements enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_history enable row level security;
alter table public.requests enable row level security;
alter table public.notifications enable row level security;
alter table public.audit_log enable row level security;

-- perfiles: cada uno el suyo (sin poder cambiarse el rol); el personal ve todos
create policy "perfil propio" on public.profiles for select using (id = auth.uid() or public.is_staff());
create policy "editar perfil propio" on public.profiles for update using (id = auth.uid())
  with check (id = auth.uid() and role = (select role from public.profiles p where p.id = auth.uid()));
create policy "admin gestiona roles" on public.profiles for update using (public.is_admin());

-- productos: lectura pública de activos (mejor usar la vista), escritura solo personal
create policy "ver activos" on public.products for select using (active or public.is_staff());
create policy "personal crea" on public.products for insert with check (public.is_staff());
create policy "personal edita" on public.products for update using (public.is_staff());
create policy "admin borra" on public.products for delete using (public.is_admin());
-- el stock NO se puede modificar con UPDATE directo: solo vía adjust_stock()
revoke update (stock) on public.products from authenticated, anon;

create policy "personal ve movimientos" on public.stock_movements for select using (public.is_staff());

create policy "ver pedidos propios" on public.orders for select using (customer_id = auth.uid() or public.is_staff());
create policy "ver lineas propias" on public.order_items for select using (
  exists (select 1 from public.orders o where o.id = order_id and (o.customer_id = auth.uid() or public.is_staff())));
create policy "ver historial propio" on public.order_history for select using (
  exists (select 1 from public.orders o where o.id = order_id and (o.customer_id = auth.uid() or public.is_staff())));
-- Los pedidos se crean y cambian SOLO con funciones del servidor (checkout / webhook)

create policy "peticiones propias" on public.requests for select using (customer_id = auth.uid() or public.is_staff());
create policy "crear peticion" on public.requests for insert with check (customer_id = auth.uid() and status = 'abierta');
create policy "personal gestiona peticiones" on public.requests for update using (public.is_staff());

create policy "mis avisos" on public.notifications for select using (audience = auth.uid()::text or (audience = 'staff' and public.is_staff()));
create policy "marcar leido" on public.notifications for update using (audience = auth.uid()::text or (audience = 'staff' and public.is_staff()));

create policy "admin audita" on public.audit_log for select using (public.is_admin());

-- ---------------------------------------------------------------- funciones de stock
-- Cambio de stock atómico con bloqueo de fila + movimiento + aviso de demanda pendiente
create function public.adjust_stock(p_product uuid, p_delta integer, p_type text, p_note text default null, p_order uuid default null)
returns public.products
language plpgsql security definer set search_path = public as $$
declare
  prod public.products;
  pending integer;
begin
  if not public.is_staff() and current_user <> 'service_role' then
    raise exception 'No autorizado' using errcode = '42501';
  end if;
  select * into prod from products where id = p_product for update;
  if not found then raise exception 'Producto no encontrado'; end if;
  if prod.stock + p_delta < 0 then raise exception 'Stock insuficiente (hay %)', prod.stock; end if;

  update products set stock = stock + p_delta, updated_at = now() where id = p_product returning * into prod;
  insert into stock_movements (product_id, type, delta, stock_after, note, order_id, user_id)
    values (p_product, p_type, p_delta, prod.stock, left(p_note, 300), p_order, auth.uid());

  if p_delta > 0 then
    select coalesce(sum(oi.backordered), 0) into pending
      from order_items oi join orders o on o.id = oi.order_id
      where oi.product_id = p_product and oi.backordered > 0 and o.status not in ('cancelado','completado','pendiente_pago');
    pending := pending + (select coalesce(sum(qty), 0) from requests where product_id = p_product and status in ('abierta','en_gestion'));
    if pending > 0 then
      insert into notifications (audience, kind, title, body, link, product_id)
        values ('staff', 'pedido_esperando_stock', format('¡"%s" está pedido!', prod.name),
                format('Ha entrado stock (+%s). Hay %s ud. pendientes de clientes.', p_delta, pending), '/admin/pedidos?estado=esperando_stock', p_product);
    end if;
  elsif prod.stock <= prod.min_stock and prod.stock - p_delta > prod.min_stock then
    insert into notifications (audience, kind, title, body, link, product_id)
      values ('staff', 'stock_bajo', 'Stock bajo: ' || prod.name, format('Quedan %s uds.', prod.stock), '/admin/productos/' || p_product, p_product);
  end if;
  return prod;
end $$;
revoke execute on function public.adjust_stock from anon;

-- Pedidos visibles en tiempo real para el panel (Supabase Realtime)
alter publication supabase_realtime add table public.notifications;

-- Almacenamiento de fotos: bucket "product-images" (lectura pública, escritura solo personal)
insert into storage.buckets (id, name, public) values ('product-images', 'product-images', true) on conflict do nothing;
create policy "personal sube fotos" on storage.objects for insert with check (bucket_id = 'product-images' and public.is_staff());
create policy "personal borra fotos" on storage.objects for delete using (bucket_id = 'product-images' and public.is_staff());
