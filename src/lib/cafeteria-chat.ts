import { API_URL } from '@/config';

export type ChatMessage = { role: 'user' | 'assistant'; content: string };
export const CHAT_WELCOME = '¡Hola! Dime qué se te antoja y te armo el pedido 🙂';
export const CHAT_ERROR = 'No pude conectarme con el asistente, intenta de nuevo';

export async function requestChat(history: ChatMessage[]): Promise<{ respuesta: string; ticketId: number | null }> {
  const response = await fetch(`${API_URL}/chat`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mensajes: history }), signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new Error(CHAT_ERROR);
  const data = await response.json();
  if (typeof data.respuesta !== 'string') throw new Error(CHAT_ERROR);
  const ticketId = data.pedido == null ? null : Number(data.pedido.id);
  if (ticketId !== null && (!Number.isSafeInteger(ticketId) || ticketId <= 0)) throw new Error(CHAT_ERROR);
  return { respuesta: data.respuesta, ticketId };
}