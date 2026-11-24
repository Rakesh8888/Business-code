export type Product = { id: string; name: string; sku: string; price: number; stock: number; taxRate: number };
export type CartLine = { product: Product; quantity: number };
export function calculateBill(lines: CartLine[], taxMode: "gst" | "non-gst") {
  const items = lines.map(({ product, quantity }) => { if (!Number.isInteger(quantity) || quantity < 1) throw new Error("Quantity must be a positive whole number."); if (quantity > product.stock) throw new Error(`Insufficient stock for ${product.name}.`); const taxable = product.price * quantity; const tax = taxMode === "gst" ? taxable * product.taxRate / 100 : 0; return { productId: product.id, name: product.name, quantity, unitPrice: product.price, taxable, tax, total: taxable + tax }; });
  const subtotal = items.reduce((n, x) => n + x.taxable, 0); const tax = items.reduce((n, x) => n + x.tax, 0); return { items, subtotal, tax, grandTotal: subtotal + tax };
}
