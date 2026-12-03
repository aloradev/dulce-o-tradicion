---
name: contpaqi-integration
description: Plan or review the Dulce o Tradición CONTPAQi Factura Electrónica boundary, import of issued CFDI XML, linkage to orders, and internal receivables and payment records.
---

# CONTPAQi integration

- Read `docs/PRODUCT.md` and locate any implemented invoice or payment routes, models and migrations. Plan missing pieces as work to implement. CONTPAQi Factura Electrónica issues and stamps the CFDI. The MVP imports documents already issued.
- Treat uploaded XML as untrusted. Enforce request size and parser limits, prohibit DTD and external resolution, and validate expected namespaces and required fields for the supported CFDI version. Establish supported versions and field meanings from official SAT documentation when the task requires them.
- Normalize and uniquely constrain the fiscal UUID. Handle identical imports idempotently and surface inconsistent duplicate data for review. Persist the imported metadata, order links and supported audit record in one transaction. Keep XML content and customer tax identifiers out of logs and use synthetic fixtures.
- Keep invoice issuance, internal payment application and any SAT payment complement distinct. Support partial applications according to the confirmed business rules. Avoid treating XML parsing or import success as proof of SAT status.
- Consider direct CONTPAQi exchange only when requested. Confirm product version and documented interface, required access, data mapping and error handling before proposing a connector.
