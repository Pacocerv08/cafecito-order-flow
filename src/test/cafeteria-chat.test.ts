import { afterEach, describe, expect, it, vi } from 'vitest';
import { API_URL } from '@/config';
import { requestChat, type ChatMessage } from '@/lib/cafeteria-chat';

afterEach(() => vi.unstubAllGlobals());
describe('Cafeteria chat contract', () => {
  it('sends only conversation history, starting with a user, to the configured API', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ respuesta: 'Claro', pedido: null })));
    vi.stubGlobal('fetch', fetchMock);
    const history: ChatMessage[] = [{ role: 'user', content: 'Quiero café' }];
    expect(await requestChat(history)).toEqual({ respuesta: 'Claro', ticketId: null });
    expect(fetchMock).toHaveBeenCalledWith(`${API_URL}/chat`, expect.objectContaining({ method: 'POST', body: JSON.stringify({ mensajes: history }) }));
  });
  it('converts a returned pedido id to the shared numeric ticket id', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ respuesta: 'Pedido listo', pedido: { id: '12' } }))));
    expect(await requestChat([{ role: 'user', content: 'Confirmar' }])).toEqual({ respuesta: 'Pedido listo', ticketId: 12 });
  });
  it('rejects failed requests without mutating existing history', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')));
    const history: ChatMessage[] = [{ role: 'user', content: 'Hola' }];
    await expect(requestChat(history)).rejects.toThrow();
    expect(history).toEqual([{ role: 'user', content: 'Hola' }]);
  });
});