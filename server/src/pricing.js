// What each kind of cargo can travel on, best choice first.
export const CARGO = {
  household: { name: 'Household goods', trucks: ['pickup', 'light', 'medium'] },
  building: { name: 'Building materials', trucks: ['light', 'medium', 'flatbed', 'tipper', 'pickup'] },
  loose: { name: 'Sand, stone or ore', trucks: ['tipper'] },
  produce: { name: 'Farm produce', trucks: ['light', 'medium', 'flatbed', 'pickup', 'reefer'] },
  chilled: { name: 'Chilled or frozen goods', trucks: ['reefer'] },
  retail: { name: 'Shop and wholesale stock', trucks: ['light', 'medium', 'pickup', 'flatbed'] },
  machinery: { name: 'Machinery and equipment', trucks: ['flatbed', 'lowbed', 'medium'] },
};

/** Base fee plus distance. A full truck pays the full rate per km, an empty one 75% of it. */
export function priceFor(type, km, tonnes, discountPct = 0) {
  const load = Math.min(1, tonnes / type.max_tonnes);
  const distance = Math.round(km * type.per_km * (0.75 + 0.25 * load));
  const subtotal = type.base_fee + distance;
  const discount = Math.round((subtotal * discountPct) / 100);
  return { base: type.base_fee, distance, discount, total: subtotal - discount };
}

export const commissionFor = (price, pct) => Math.round((price * pct) / 100);
