// The amount after the patient changes a medicine for its alternative. 4 strips stay 4 strips. When the new one is not sold by the strip,
// they become the packs that hold them, and never 4 packs.
// Another pack size: the packs that hold the same number of tablets, with `check` so the page asks the patient to look at the amount.
const tablets = m => Number(/(\d+)[^\d]*?(tab|cap|sachet|suppos)/i.exec(m?.price_pack || '')?.[1]) || null;
const size = m => /\d+(\.\d+)?/.exec(m?.price_pack || '')?.[0];
export function swapAmount(item, from, to) {
  if (item.unit !== 'strip') {
    const a = tablets(from), b = tablets(to);
    if (size(from) === size(to)) return { unit: 'pack', qty: item.qty };
    return { unit: 'pack', qty: a && b ? Math.min(10, Math.max(1, Math.round(item.qty * a / b))) : item.qty, check: true };
  }
  if (to?.strips_per_pack) return { unit: 'strip', qty: item.qty };
  return { unit: 'pack', qty: Math.min(10, Math.max(1, Math.ceil(item.qty / (from?.strips_per_pack || 1)))) };
}
