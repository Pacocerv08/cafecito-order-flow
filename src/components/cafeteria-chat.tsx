import { useEffect, useRef, useState, type RefObject } from 'react';
import { MessageCircle, Send, X } from 'lucide-react';
import * as Dialog from '@radix-ui/react-dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CHAT_ERROR, CHAT_WELCOME, requestChat, type ChatMessage } from '@/lib/cafeteria-chat';

export function CafeteriaChat({ visible, confirmButton, onTicket }: {
  visible: boolean; confirmButton: RefObject<HTMLButtonElement | null>; onTicket: (id: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState('');
  const [position, setPosition] = useState({ bottom: 24, right: 24 });
  const sending = useRef(false);
  const messages = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!visible) setOpen(false);
  }, [visible]);
  useEffect(() => {
    if (messages.current) messages.current.scrollTop = messages.current.scrollHeight;
  }, [history, waiting, error, open]);
  useEffect(() => {
    function positionChat() {
      const target = confirmButton.current?.getBoundingClientRect();
      let bottom = 24, right = 24;
      const mobile = window.innerWidth < 640;
      const width = open ? 384 : 56;
      const height = open ? Math.min(480, window.innerHeight - 48) : 56;
      const left = window.innerWidth - right - width;
      const top = window.innerHeight - bottom - height;
      if (target && !(open && mobile) && target.left < left + width && target.right > left && target.top < top + height && target.bottom > top) {
        if (open && target.left >= width + 40) right = window.innerWidth - target.left + 16;
        else bottom = window.innerHeight - target.top + 16;
      }
      setPosition(previous => previous.bottom === bottom && previous.right === right ? previous : { bottom, right });
    }
    positionChat();
    window.addEventListener('scroll', positionChat, true);
    window.addEventListener('resize', positionChat);
    const observer = new ResizeObserver(positionChat);
    observer.observe(document.body);
    return () => { window.removeEventListener('scroll', positionChat, true); window.removeEventListener('resize', positionChat); observer.disconnect(); };
  }, [open, visible, confirmButton]);

  async function send() {
    const content = input.trim();
    if (!content || sending.current) return;
    sending.current = true; setWaiting(true); setError(''); setInput('');
    const nextHistory: ChatMessage[] = [...history, { role: 'user', content }];
    setHistory(nextHistory);
    try {
      const result = await requestChat(nextHistory);
      setHistory([...nextHistory, { role: 'assistant', content: result.respuesta }]);
      if (result.ticketId !== null) { onTicket(result.ticketId); setOpen(false); }
    } catch { setError(CHAT_ERROR); }
    finally { sending.current = false; setWaiting(false); }
  }

  return <Dialog.Root open={open && visible} onOpenChange={setOpen} modal={false}>
    {visible && !open && <Dialog.Trigger asChild><Button aria-label="Abrir asistente" className="fixed z-40 size-14 rounded-full shadow-lg" style={position}><MessageCircle className="size-6" /></Button></Dialog.Trigger>}
    <Dialog.Portal>
      <Dialog.Content aria-describedby="chat-description" className="cafeteria-chat-panel fixed z-40 flex flex-col overflow-hidden border bg-card text-card-foreground shadow-xl" style={position} onOpenAutoFocus={event => event.preventDefault()}>
        <div className="flex shrink-0 items-center justify-between gap-3 bg-primary px-5 py-4 text-primary-foreground">
          <div className="flex items-center gap-3"><MessageCircle className="size-6" /><div><Dialog.Title className="font-semibold">Asistente de cafetería</Dialog.Title><Dialog.Description id="chat-description" className="text-xs">Te ayudamos a elegir tu pedido</Dialog.Description></div></div>
          <Dialog.Close asChild><Button variant="ghost" size="icon" aria-label="Cerrar asistente" className="shrink-0 text-primary-foreground"><X /></Button></Dialog.Close>
        </div>
        <div ref={messages} role="log" aria-label="Conversación" aria-live="polite" className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
          <p className="mr-6 rounded-lg bg-secondary p-3 text-sm">{CHAT_WELCOME}</p>
          {history.map((message, index) => <p key={index} className={`whitespace-pre-wrap break-words rounded-lg p-3 text-sm ${message.role === 'user' ? 'ml-6 bg-primary text-primary-foreground' : 'mr-6 bg-secondary'}`}>{message.content}</p>)}
          {waiting && <p role="status" className="text-sm text-muted-foreground">escribiendo…</p>}
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
        <form className="flex shrink-0 gap-2 border-t p-4" onSubmit={event => { event.preventDefault(); void send(); }}>
          <Input aria-label="Mensaje al asistente" placeholder="¿Qué se te antoja?" className="h-11 min-w-0 flex-1" value={input} onChange={event => setInput(event.target.value)} disabled={waiting} />
          <Button type="submit" aria-label="Enviar mensaje" className="size-11 shrink-0" disabled={waiting || !input.trim()}><Send /></Button>
        </form>
      </Dialog.Content>
    </Dialog.Portal>
  </Dialog.Root>;
}