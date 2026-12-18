# Member 3 · Consumer rights and product pricing

Four tables store products, immutable price versions, complaints and enforcement events. A filing references its district and selected officer. Historical prices stay separate from the current catalog. Monetary calculations use DECIMAL and BigDecimal.

- As admin, enter a product with a barcode, manufacturer, license reference, source and MRP. The searchable catalog is maintained locally. There is no live BSTI feed. Use a camera over HTTPS or localhost with permission, or type the barcode.
- Change a price and try to submit the old amount with that barcode. The server rejects a stale MRP. Missing catalog products can be filed with a blank barcode and a self-reported price.
- Use the five-step claim form, attach a receipt and compare the officer's district totals against the SQL query. The office handles the record through SUBMITTED, REVIEW, ACTION and RESOLVED.
- Verify a premature payment is refused. An approved amount can be recorded as disbursed only after actual confirmation outside the application. Reward limits here are workflow rules for the project, not a legal entitlement.
