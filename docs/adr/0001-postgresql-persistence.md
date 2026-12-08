# PostgreSQL persistence for operations

Use a modular monolith with one PostgreSQL database and one scoped EF Core context per request. Infrastructure owns the model and migrations. Keep the same provider for local PostgreSQL and Neon. The initial migration establishes the application schema. Add tables with the vertical slices that use them.

Paginate lists with deterministic ordering, project read models in SQL, and index actual filter and sort patterns. Before introducing a second mapper, measure representative queries and examine their PostgreSQL plans. Keep SQL-based reports behind application contracts if profiling or maintainability warrants them.

Apply migrations explicitly before rollout. Multiple API instances can serve the same schema without competing to migrate it on startup. Add database constraints, concurrency checks and idempotency keys with the business operations they protect.

Each posted delivery line records both a stock exit and consumption of the same quantity from that order line's reservation. Derive both balances from the delivery ledger. Require physical stock and an existing reservation for each delivered unit, and validate both inside the serializable write transaction. Keep a completed delivery as an audit record with the staff member who posted it and the recipient's name.

Record delivery incidents against the sales order as separate audit events. Staff in Admin or Delivery may record them with a reason and details, including after a partial delivery when some goods could not be handed over. Registering an incident alone does not move stock, release reservations, or change delivered quantities.

Admin can attach issued CFDI 4.0 income invoices in MXN to a sales order. Limit uploads to 1 MiB and validate the XML structure and required import fields without resolving external resources. Verify the receiver RFC when the customer has one on file. Retain original bytes and an audit record in PostgreSQL. Use the UUID as the unique key and compare the order and SHA-256 on replay. Store the stated issue time without a time-zone conversion. CONTPAQi owns issuance and stamping. Local import does not verify digital signatures, check SAT status, or recognize payments.

Register each internal collection as one positive application to an existing MXN invoice. Store the receipt date as a calendar date, with future dates evaluated in Cancun, and keep the registration timestamp and staff ID for audit. Derive the balance from invoice total minus recorded applications. Use a serializable check-and-insert transaction and stable request ID to prevent over-application or duplicate submission. This slice records partial collections without producing a fiscal document. Shared deposits, reversals, and aging rules remain separate business decisions.

The receivables report uses the same posted payments and shows the calendar days since the CFDI issue date, measured against the current date in Cancun. Contractual due dates and overdue status require a confirmed credit-term start date. Report totals apply to all matching rows and are read from the same database snapshot as the current page.

The dashboard counts order registrations and posted delivery events during the selected calendar period in Cancun. It groups invoice totals by the issue date stated in the CFDI and receipts by their recorded receipt date. Outstanding orders and receivables are current balances across all dates. An order remains outstanding while at least one line has unfulfilled units. These measures do not estimate profit or use a provisional inventory costing method.

The order financial summary uses the contracted sales subtotal, recorded purchase quantities at their respective unit costs, and supplier receipts at the original purchase cost. Purchases pending receipt are the difference between recorded and received amounts. The CFDI total and internal cash collections are presented separately, and their difference is the remaining receivable. The report does not assign a value to inventory used for delivery or treat supplier receipts as payments.
