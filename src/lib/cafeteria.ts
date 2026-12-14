export type Item = { id: number; name: string; kind: 'plato' | 'bebida'; price: number; available: boolean };
export type Line = { item_id: number; name: string; price: number; qty: number };
export const POLL_INTERVAL = 5000;
export function requiredCustomerName(value: string): string | null { return value.trim() || null; }
export function cartLines(items: Item[], quantities: Record<number, number>): Line[] {
  return items.filter(item => item.available && (quantities[item.id] ?? 0) > 0)
    .map(item => ({ item_id: item.id, name: item.name, price: item.price, qty: quantities[item.id] ?? 0 }));
}
export function orderTotal(lines: Line[]) { return lines.reduce((sum, line) => sum + line.price * line.qty, 0); }
export function kitchenPasswordMatches(password: string) { return password === 'cocina123'; }