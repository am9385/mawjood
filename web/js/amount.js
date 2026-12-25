// The amount after the patient changes a medicine for its alternative. 4 strips stay 4 strips. When the new one is not sold by the strip,
// they become the packs that hold them, and never 4 packs.
export function swapAmount(item, from, to) {
  if (item.unit !== 'strip') return { unit: 'pack', qty: item.qty };
  if (to?.strips_per_pack) return { unit: 'strip', qty: item.qty };
  return { unit: 'pack', qty: Math.min(10, Math.max(1, Math.ceil(item.qty / (from?.strips_per_pack || 1)))) };
}
