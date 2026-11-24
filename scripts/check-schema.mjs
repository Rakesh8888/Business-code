import { readFileSync } from "node:fs";

const sql = readFileSync(new URL("../database/migrations/001_initial.sql", import.meta.url), "utf8");
const required = [
  "UNIQUE (id, tenant_id)",
  "FOREIGN KEY (purchase_id, tenant_id) REFERENCES purchases(id, tenant_id) ON DELETE CASCADE",
  "FOREIGN KEY (product_id, tenant_id) REFERENCES products(id, tenant_id)",
  "unit_cost numeric(14,2) NOT NULL CHECK (unit_cost >= 0)",
  "purchase_items_tenant_purchase_idx",
];
const missing = required.filter((fragment) => !sql.includes(fragment));
if (missing.length) {
  console.error("Database tenant-isolation schema check failed. Missing:", missing.join("; "));
  process.exit(1);
}
if (sql.includes("purchase_id uuid NOT NULL REFERENCES purchases(id)")) {
  console.error("Unsafe single-column purchase foreign key found.");
  process.exit(1);
}
console.log("Database schema guard passed: purchase rows cannot cross tenant boundaries.");
