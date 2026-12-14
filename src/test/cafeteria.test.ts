import { describe, expect, it } from 'vitest';
import { cartLines, orderTotal, kitchenPasswordMatches, requiredCustomerName, POLL_INTERVAL } from '../lib/cafeteria';
describe('Cafeteria rules', () => {
  it('requires a nonblank customer name before confirming an order', () => {
    expect(requiredCustomerName('')).toBeNull();
    expect(requiredCustomerName('   ')).toBeNull();
    expect(requiredCustomerName('  Ana López  ')).toBe('Ana López');
  });
  it('totals whole MXN prices and quantities', () => {
    expect(orderTotal([{ item_id: 1, name: 'Torta de milanesa', price: 65, qty: 2 }, { item_id: 5, name: 'Agua de jamaica', price: 25, qty: 1 }])).toBe(155);
  });
  it('excludes sold-out items', () => {
    expect(cartLines([{ id: 1, name: 'Ensalada', kind: 'plato', price: 45, available: false }], { 1: 2 })).toEqual([]);
  });
  it('accepts only the requested kitchen password', () => {
    expect(kitchenPasswordMatches('cocina123')).toBe(true);
    expect(kitchenPasswordMatches('incorrecta')).toBe(false);
  });
  it('polls every five seconds', () => { expect(POLL_INTERVAL).toBe(5000); });
});