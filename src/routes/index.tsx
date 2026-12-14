import { createFileRoute, useHydrated } from '@tanstack/react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Check, ChefHat, Clock3, Coffee, Leaf, LockKeyhole, LogOut, Minus, Plus, ShoppingBag, Soup, Utensils, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { supabase } from '@/integrations/supabase/client';
import { cartLines, orderTotal, kitchenPasswordMatches, requiredCustomerName, POLL_INTERVAL, type Item, type Line } from '@/lib/cafeteria';
import food from '@/assets/cafeteria-food.asset.json';
import { CafeteriaChat } from '@/components/cafeteria-chat';

export const Route = createFileRoute('/')({
  head: () => ({ meta: [
    { title: 'Cafetería · Menú y pedidos' },
    { name: 'description', content: 'Elige tus platos y bebidas, confirma tu pedido y consulta el estado de tu ticket.' },
    { property: 'og:title', content: 'Cafetería · Menú y pedidos' },
    { property: 'og:description', content: 'Platos y bebidas recién preparados. Haz tu pedido y paga en caja al recoger.' },
    { property: 'og:type', content: 'website' },
    { name: 'twitter:card', content: 'summary_large_image' },
  ] }),
  component: Index,
});

const money = (value: number) => `$${value.toLocaleString('es-MX')}`;
type Order = { id: number; lines: Line[]; total: number; status: 'pendiente' | 'lista' | 'cancelada'; created_at: string; customer_name: string | null };
const itemIcon = (item: Item) => item.kind === 'bebida' ? Coffee : item.name === 'Ensalada' ? Leaf : Soup;

function Index() {
  const hydrated = useHydrated();
  const cache = useQueryClient();
  const [mode, setMode] = useState<'cliente' | 'cocina'>('cliente');
  const [unlocked, setUnlocked] = useState(false);
  const [password, setPassword] = useState('');
  const [ticketId, setTicketId] = useState<number | null>(null);
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [busy, setBusy] = useState(false);
  const [namePromptOpen, setNamePromptOpen] = useState(false);
  const [customerName, setCustomerName] = useState('');
  const [changing, setChanging] = useState<string | null>(null);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const confirmButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const stored = sessionStorage.getItem('cafeteria-ticket');
    if (stored && Number.isSafeInteger(Number(stored)) && Number(stored) > 0) setTicketId(Number(stored));
    setUnlocked(sessionStorage.getItem('cafeteria-kitchen') === 'true');
  }, []);

  const itemsQuery = useQuery({ queryKey: ['items'], enabled: hydrated, refetchInterval: POLL_INTERVAL,
    queryFn: async () => {
      const { data, error } = await supabase.from('items').select('*').order('id');
      if (error) throw error;
      return data as Item[];
    },
  });
  const ticketQuery = useQuery({ queryKey: ['ticket', ticketId], enabled: hydrated && ticketId !== null, refetchInterval: POLL_INTERVAL,
    queryFn: async () => {
      if (ticketId === null) return null;
      const { data, error } = await supabase.from('orders').select('*').eq('id', ticketId).maybeSingle();
      if (error) throw error;
      return data as Order | null;
    },
  });
  const ordersQuery = useQuery({ queryKey: ['pending-orders'], enabled: hydrated && mode === 'cocina' && unlocked, refetchInterval: POLL_INTERVAL,
    queryFn: async () => {
      const { data, error } = await supabase.from('orders').select('*').eq('status', 'pendiente').order('created_at').order('id');
      if (error) throw error;
      return data as Order[];
    },
  });
  const items = itemsQuery.data ?? [];
  const lines = cartLines(items, quantities);
  const total = orderTotal(lines);
  const count = lines.reduce((sum, line) => sum + line.qty, 0);
  const ticket = ticketQuery.data;

  function changeQty(item: Item, delta: number) {
    if (!item.available) return;
    setQuantities(previous => ({ ...previous, [item.id]: Math.max(0, (previous[item.id] ?? 0) + delta) }));
  }
  async function confirmOrder() {
    const name = requiredCustomerName(customerName);
    if (!lines.length || submitting.current || !name) return;
    submitting.current = true;
    setBusy(true); setError('');
    try {
      const { data: latest, error: menuError } = await supabase.from('items').select('*').order('id');
      if (menuError) throw menuError;
      const freshLines = cartLines(latest as Item[], quantities);
      cache.setQueryData(['items'], latest);
      if (JSON.stringify(freshLines) !== JSON.stringify(lines)) {
        setError('El menú cambió. Revisa tu pedido y vuelve a confirmar.'); return;
      }
      const { data, error: insertError } = await supabase.from('orders').insert({ lines: freshLines, total: orderTotal(freshLines), customer_name: name }).select('*').single();
      if (insertError) throw insertError;
      cache.setQueryData(['ticket', data.id], data);
      sessionStorage.setItem('cafeteria-ticket', String(data.id));
      setTicketId(data.id); setQuantities({});
      setNamePromptOpen(false); setCustomerName('');
      void cache.invalidateQueries({ queryKey: ['pending-orders'] });
    } catch { setError('No se pudo confirmar el pedido. Intenta de nuevo.'); }
    finally { setBusy(false); submitting.current = false; }
  }
  async function updateAvailable(item: Item, available: boolean) {
    setChanging(`item-${item.id}`); setError('');
    try {
      const { error } = await supabase.from('items').update({ available }).eq('id', item.id);
      if (error) throw error;
      await cache.invalidateQueries({ queryKey: ['items'] });
    } catch { setError('No se pudo cambiar la disponibilidad. Intenta de nuevo.'); }
    finally { setChanging(null); }
  }
  async function updateOrder(id: number, status: 'lista' | 'cancelada') {
    setChanging(`order-${id}`); setError('');
    try {
      const { error } = await supabase.from('orders').update({ status }).eq('id', id).eq('status', 'pendiente');
      if (error) throw error;
      await Promise.all([cache.invalidateQueries({ queryKey: ['pending-orders'] }), cache.invalidateQueries({ queryKey: ['ticket'] })]);
    } catch { setError('No se pudo actualizar el pedido. Intenta de nuevo.'); }
    finally { setChanging(null); }
  }
  function unlock(event: FormEvent) {
    event.preventDefault();
    if (!kitchenPasswordMatches(password)) { setError('Contraseña incorrecta.'); return; }
    sessionStorage.setItem('cafeteria-kitchen', 'true'); setUnlocked(true); setPassword(''); setError('');
  }
  function resetTicket() { sessionStorage.removeItem('cafeteria-ticket'); setTicketId(null); setQuantities({}); setError(''); }

  return <div className="cafeteria min-h-screen">
    <Dialog open={namePromptOpen} onOpenChange={open => { if (!busy) setNamePromptOpen(open); }}>
      <DialogContent className="max-w-[calc(100%-2.5rem)] sm:max-w-sm" onEscapeKeyDown={event => { if (busy) event.preventDefault(); }} onPointerDownOutside={event => { if (busy) event.preventDefault(); }}>
        <DialogHeader><DialogTitle>Confirmar pedido</DialogTitle><DialogDescription>¿A nombre de quién es el pedido?</DialogDescription></DialogHeader>
        <form onSubmit={event => { event.preventDefault(); void confirmOrder(); }}>
          <label htmlFor="customer-name" className="mb-2 block text-sm font-medium">Nombre del cliente</label>
          <Input id="customer-name" name="customer_name" autoComplete="name" required value={customerName} disabled={busy} onChange={event => setCustomerName(event.target.value)} className="h-12" />
          {error && <p role="alert" className="mt-3 text-sm text-destructive">{error}</p>}
          <Button type="submit" className="mt-5 h-12 w-full" disabled={busy || !requiredCustomerName(customerName)}>{busy ? 'Confirmando…' : 'Confirmar pedido'}<ArrowRight /></Button>
        </form>
      </DialogContent>
    </Dialog>
    <header className="border-b bg-card">
      <div className="mx-auto flex min-h-24 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <div className="flex items-center gap-3"><div className="flex size-11 items-center justify-center rounded-lg bg-primary text-primary-foreground"><Utensils size={23} /></div><div><h1 className="text-xl font-bold sm:text-2xl">Cafetería</h1><p className="mt-0.5 text-xs text-muted-foreground">Rico, fresco y a tu gusto.</p></div></div>
        <div className="flex gap-1 rounded-lg bg-muted p-1" aria-label="Vista">
          <Button className="h-11 px-3 sm:px-5" variant={mode === 'cliente' ? 'default' : 'ghost'} aria-pressed={mode === 'cliente'} onClick={() => { setMode('cliente'); setError(''); }}><ShoppingBag />Cliente</Button>
          <Button className="h-11 px-3 sm:px-5" variant={mode === 'cocina' ? 'default' : 'ghost'} aria-pressed={mode === 'cocina'} onClick={() => { setMode('cocina'); setError(''); }}><ChefHat />Cocina</Button>
        </div>
      </div>
    </header>
    <main className="mx-auto max-w-6xl px-5 pb-12 pt-8 sm:px-8">
      {error && <p role="alert" className="mb-5 rounded-md border border-destructive/30 bg-card p-4 text-sm text-destructive">{error}</p>}
      {itemsQuery.isError && <p role="alert" className="mb-5 text-destructive">No se pudo cargar el menú. Reintentando…</p>}
      {mode === 'cliente' && ticketId === null && <>
        <div className="menu-banner"><img src={food.url} alt="Torta de milanesa con aguacate y agua de jamaica" /><div className="menu-banner-copy"><span className="mb-3 text-xs font-semibold uppercase text-primary">Hecho aquí, para ti</span><h2>¡Buen<br />provecho!</h2><p className="mt-3 text-sm text-muted-foreground">Hoy se come rico.</p></div></div>
        <div className="mt-9 grid items-start gap-8 lg:grid-cols-[1fr_340px]">
          <div><div className="mb-6 flex items-center justify-between gap-3"><h2 className="text-2xl font-semibold">Menú del día</h2><span className="text-xs text-muted-foreground">Precios en MXN</span></div>
            {itemsQuery.isPending && <p className="py-8 text-muted-foreground">Cargando menú…</p>}
            {(['plato', 'bebida'] as const).map(kind => <section key={kind} className="mb-8"><h3 className="mb-4 flex items-center gap-2 text-base font-semibold">{kind === 'plato' ? <Utensils className="size-4 text-primary" /> : <Coffee className="size-4 text-warm-foreground" />}{kind === 'plato' ? 'Platos' : 'Bebidas'}<span className="ml-1 text-xs font-normal text-muted-foreground">{items.filter(item => item.kind === kind).length} opciones</span></h3>
              <div className="space-y-3">{items.filter(item => item.kind === kind).map(item => { const Icon = itemIcon(item); const qty = item.available ? quantities[item.id] ?? 0 : 0; return <article className="menu-row" key={item.id}>
                <div className="flex min-w-0 items-center gap-4"><div className={`menu-symbol ${kind === 'bebida' ? 'drink-symbol' : ''}`}><Icon size={22} /></div><div><h4 className={`text-sm font-semibold sm:text-base ${!item.available ? 'text-muted-foreground' : ''}`}>{item.name}</h4><p className="mt-1 text-sm text-muted-foreground">{money(item.price)}{!item.available && <span className="ml-3 text-destructive">Agotado</span>}</p></div></div>
                <div className="flex shrink-0 items-center gap-1"><Button className="size-11" variant="outline" size="icon" title={`Quitar ${item.name}`} aria-label={`Quitar ${item.name}`} disabled={!item.available || qty === 0 || busy} onClick={() => changeQty(item, -1)}><Minus /></Button><span className="w-8 text-center text-sm font-semibold tabular-nums" aria-label={`Cantidad de ${item.name}`}>{qty}</span><Button className="size-11" variant={qty > 0 ? 'default' : 'outline'} size="icon" title={`Agregar ${item.name}`} aria-label={`Agregar ${item.name}`} disabled={!item.available || busy} onClick={() => changeQty(item, 1)}><Plus /></Button></div>
              </article>; })}</div></section>)}
          </div>
          <aside className="order-panel p-6 lg:sticky lg:top-6"><h2 className="flex items-center gap-2 text-lg font-semibold"><ShoppingBag className="size-5 text-primary" />Tu pedido{count > 0 && <span className="ml-auto text-sm text-muted-foreground">{count}</span>}</h2>
            {lines.length === 0 ? <div className="flex min-h-52 flex-col items-center justify-center gap-3 text-center"><div className="flex size-16 items-center justify-center rounded-full bg-muted"><ShoppingBag className="size-7 text-muted-foreground" /></div><p className="text-sm font-medium">Un antojo por aquí…</p><p className="text-xs text-muted-foreground">Tu pedido está vacío</p></div> : <div className="my-6 space-y-4">{lines.map(line => <div key={line.item_id} className="flex justify-between gap-4 text-sm"><span><span className="mr-2 text-primary">{line.qty}×</span>{line.name}</span><span className="shrink-0 font-medium">{money(line.price * line.qty)}</span></div>)}</div>}
            <div className="mb-5 flex items-center justify-between border-t pt-5"><span className="font-medium">Total</span><span className="text-2xl font-bold">{money(total)}<span className="ml-1 text-xs font-normal text-muted-foreground">MXN</span></span></div>
            <Button ref={confirmButton} className="h-12 w-full text-sm" disabled={!lines.length || busy} onClick={() => { setError(''); setNamePromptOpen(true); }}>{busy ? 'Confirmando…' : 'Confirmar pedido'}<ArrowRight /></Button>
            <p className="mt-4 text-center text-xs text-muted-foreground">Paga en caja al recoger</p>
          </aside>
        </div>
      </>}
      {mode === 'cliente' && ticketId !== null && <div className="mx-auto max-w-lg py-5">
        {!ticket && <div className="text-center"><h2 className="text-4xl font-bold">Ticket #{ticketId}</h2><p className="my-6 text-muted-foreground">{ticketQuery.isError ? 'No se pudo cargar tu ticket. Reintentando…' : ticketQuery.isPending ? 'Cargando tu ticket…' : 'Este ticket ya no está disponible.'}</p>{!ticketQuery.isPending && !ticketQuery.isError && <Button onClick={resetTicket}>Nuevo pedido</Button>}</div>}
        {ticket && <><div className="receipt p-8"><div className="mb-5 flex justify-center"><div className="flex size-14 items-center justify-center rounded-full bg-secondary text-primary"><Check size={26} /></div></div><p className="text-center text-sm text-muted-foreground">Tu pedido está confirmado</p><h2 className="mt-3 text-center text-5xl font-bold">Ticket #{ticket.id}</h2>{ticket.customer_name && <p className="mt-4 break-words text-center text-lg font-medium">{ticket.customer_name}</p>}<div className="my-8 space-y-5 border-y border-dashed py-6">{ticket.lines.map(line => <div key={line.item_id} className="flex justify-between gap-4 text-sm"><span>{line.qty}× {line.name}</span><span className="shrink-0 font-medium">{money(line.qty * line.price)}</span></div>)}</div><div className="flex justify-between text-xl font-semibold"><span>Total</span><span>{money(ticket.total)} MXN</span></div><p className="mt-6 text-center text-sm text-muted-foreground">Paga en caja al recoger</p><div role="status" className={`status-${ticket.status} mt-7 flex min-h-14 items-center justify-center gap-2 rounded-md text-lg font-semibold`}>{ticket.status === 'pendiente' ? <Clock3 size={20} /> : ticket.status === 'lista' ? <Check size={20} /> : <X size={20} />}{ticket.status === 'pendiente' ? 'Pendiente' : ticket.status === 'lista' ? '¡Lista!' : 'Cancelada'}</div></div><Button variant="outline" className="mt-6 h-12 w-full" onClick={resetTicket}>Nuevo pedido<Plus /></Button></>}
      </div>}
      {mode === 'cocina' && !unlocked && <div className="mx-auto max-w-sm py-16"><div className="mb-6 flex size-14 items-center justify-center rounded-lg bg-secondary text-primary"><LockKeyhole size={27} /></div><h2 className="mb-7 text-3xl font-semibold">Acceso a cocina</h2><form onSubmit={unlock}><label htmlFor="kitchen-password" className="mb-2 block text-sm font-medium">Contraseña</label><input id="kitchen-password" type="password" autoComplete="off" required value={password} onChange={event => setPassword(event.target.value)} className="h-12 w-full rounded-md border bg-card px-4 outline-none focus:ring-2 focus:ring-ring" /><Button type="submit" className="mt-5 h-12 w-full">Entrar a cocina<ArrowRight /></Button></form></div>}
      {mode === 'cocina' && unlocked && <>
        <div className="mb-8 flex items-center justify-between"><div><p className="mb-2 text-xs font-semibold uppercase text-primary">Todo listo para servir</p><h2 className="text-3xl font-semibold">Cocina</h2></div><Button variant="outline" className="h-11" onClick={() => { sessionStorage.removeItem('cafeteria-kitchen'); setUnlocked(false); setPassword(''); setError(''); }}><LogOut />Salir</Button></div>
        <div className="grid items-start gap-10 lg:grid-cols-[340px_1fr]"><section><h3 className="mb-5 text-xl font-semibold">Menú</h3><div className="divide-y border-y">{items.map(item => <div key={item.id} className="flex items-center justify-between gap-4 py-5"><div><h4 className="text-sm font-medium">{item.name}</h4><p className={`mt-1 text-xs ${item.available ? 'text-primary' : 'text-destructive'}`}>{item.available ? 'Disponible' : 'Agotado'} · {money(item.price)}</p></div><Switch aria-label={`Disponible: ${item.name}`} checked={item.available} disabled={changing !== null} onCheckedChange={value => void updateAvailable(item, value)} /></div>)}</div></section>
        <section><h3 className="mb-5 flex items-center gap-3 text-xl font-semibold">Pedidos<span className="rounded-md bg-secondary px-2 py-1 text-sm text-primary">{ordersQuery.data?.length ?? 0}</span></h3>{ordersQuery.isError && <p role="alert" className="text-destructive">No se pudieron cargar los pedidos. Reintentando…</p>}{ordersQuery.isPending && <p className="text-muted-foreground">Cargando pedidos…</p>}{ordersQuery.data?.length === 0 && <div className="flex min-h-64 flex-col items-center justify-center border-y text-center"><ChefHat className="mb-4 size-10 text-muted-foreground" /><p className="font-medium">Todo al día</p><p className="mt-2 text-sm text-muted-foreground">No hay pedidos pendientes</p></div>}<div className="space-y-4">{ordersQuery.data?.map(order => <article key={order.id} className="order-panel p-6"><div className="mb-5 flex items-center justify-between gap-4"><h4 className="text-xl font-bold">Ticket #{order.id}</h4><span className="text-xs text-muted-foreground">{new Date(order.created_at).toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' })}</span></div>{order.customer_name && <p className="mb-4 break-words font-medium">{order.customer_name}</p>}<div className="space-y-3">{order.lines.map(line => <p key={line.item_id} className="text-sm"><span className="mr-2 font-semibold text-primary">{line.qty}×</span>{line.name}</p>)}</div><div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t pt-5"><span className="text-xl font-semibold">{money(order.total)}<span className="ml-1 text-xs text-muted-foreground">MXN</span></span><div className="flex gap-2"><Button variant="outline" className="h-11" disabled={changing !== null} onClick={() => void updateOrder(order.id, 'cancelada')}><X />Cancelar</Button><Button className="h-11" disabled={changing !== null} onClick={() => void updateOrder(order.id, 'lista')}><Check />Lista</Button></div></div></article>)}</div></section></div>
      </>}
    </main>
    <CafeteriaChat visible={mode === 'cliente' && !namePromptOpen} confirmButton={confirmButton} onTicket={id => {
      sessionStorage.setItem('cafeteria-ticket', String(id)); setTicketId(id); setQuantities({});
      void cache.invalidateQueries({ queryKey: ['ticket', id] });
      void cache.invalidateQueries({ queryKey: ['pending-orders'] });
    }} />
    <footer className="mx-auto flex max-w-6xl items-center justify-between gap-4 border-t px-5 py-6 text-xs text-muted-foreground sm:px-8"><span className="flex items-center gap-2"><Utensils className="size-3" />Cafetería</span><span>De nuestra cocina a tu mesa.</span></footer>
  </div>;
}
