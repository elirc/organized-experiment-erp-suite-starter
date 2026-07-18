import Fastify from "fastify";
import { ERPService } from "./domain/erp-service.js";
import { ERPStore } from "./domain/store.js";

export function buildApp() {
  const app = Fastify({
    logger: false,
  });

  const store = new ERPStore();
  const service = new ERPService(store);
  const authAttempts = new Map<string, { count: number; resetAt: number }>();

  const getContext = (request: { headers: Record<string, unknown> }) => {
    const authorization = String(request.headers.authorization ?? "");
    const token = authorization.startsWith("Bearer ") ? authorization.slice(7) : undefined;
    const companyIdHeader = request.headers["x-company-id"];
    const companyId = typeof companyIdHeader === "string" ? companyIdHeader : undefined;
    return service.authenticate(token, companyId);
  };

  const rateLimitLogin = (ip: string) => {
    const now = Date.now();
    const existing = authAttempts.get(ip);
    if (!existing || existing.resetAt < now) {
      authAttempts.set(ip, { count: 1, resetAt: now + 60_000 });
      return;
    }

    if (existing.count >= 10) {
      throw new Error("Too many login attempts, please retry in a minute");
    }

    existing.count += 1;
  };

  app.get("/health", async () => ({
    ok: true,
    service: "erp-suite-starter",
  }));

  app.post("/auth/login", async (request) => {
    rateLimitLogin(request.ip);
    return service.login(request.body);
  });

  app.get("/auth/me", async (request) => service.listMe(getContext(request)));

  app.get("/companies", async (request) => service.listCompanies(getContext(request)));
  app.post("/companies", async (request) => service.createCompany(getContext(request), request.body));

  app.get("/customers", async (request) => service.listCustomers(getContext(request)));
  app.post("/customers", async (request) => service.createCustomer(getContext(request), request.body));

  app.get("/suppliers", async (request) => service.listSuppliers(getContext(request)));
  app.post("/suppliers", async (request) => service.createSupplier(getContext(request), request.body));

  app.get("/items", async (request) => service.listItems(getContext(request)));
  app.post("/items", async (request) => service.createItem(getContext(request), request.body));

  app.get("/warehouses", async (request) => service.listWarehouses(getContext(request)));
  app.post("/warehouses", async (request) => service.createWarehouse(getContext(request), request.body));

  app.get("/crm/leads", async (request) => service.listLeads(getContext(request)));
  app.post("/crm/leads", async (request) => service.createLead(getContext(request), request.body));

  app.get("/sales/quotations", async (request) => service.listQuotations(getContext(request)));
  app.post("/sales/quotations", async (request) => service.createQuotation(getContext(request), request.body));
  app.post("/sales/quotations/:id/submit", async (request) =>
    service.submitQuotation(getContext(request), String((request.params as { id: string }).id)),
  );
  app.post("/sales/quotations/:id/convert", async (request) =>
    service.convertQuotationToSalesOrder(getContext(request), String((request.params as { id: string }).id)),
  );

  app.get("/sales/orders", async (request) => service.listSalesOrders(getContext(request)));
  app.post("/sales/orders", async (request) => service.createSalesOrder(getContext(request), request.body));
  app.post("/sales/orders/:id/submit", async (request) =>
    service.submitSalesOrder(getContext(request), String((request.params as { id: string }).id)),
  );

  app.get("/sales/invoices", async (request) => service.listSalesInvoices(getContext(request)));
  app.post("/sales/invoices", async (request) => service.createSalesInvoice(getContext(request), request.body));
  app.post("/sales/invoices/:id/submit", async (request) =>
    service.submitSalesInvoice(getContext(request), String((request.params as { id: string }).id)),
  );

  app.get("/buying/orders", async (request) => service.listPurchaseOrders(getContext(request)));
  app.post("/buying/orders", async (request) => service.createPurchaseOrder(getContext(request), request.body));
  app.post("/buying/orders/:id/submit", async (request) =>
    service.submitPurchaseOrder(getContext(request), String((request.params as { id: string }).id)),
  );
  app.post("/buying/orders/:id/approve", async (request) =>
    service.approvePurchaseOrder(getContext(request), String((request.params as { id: string }).id)),
  );

  app.get("/buying/receipts", async (request) => service.listPurchaseReceipts(getContext(request)));
  app.post("/buying/receipts", async (request) =>
    service.createPurchaseReceipt(getContext(request), request.body),
  );
  app.post("/buying/receipts/:id/submit", async (request) =>
    service.submitPurchaseReceipt(getContext(request), String((request.params as { id: string }).id)),
  );

  app.get("/buying/invoices", async (request) => service.listPurchaseInvoices(getContext(request)));
  app.post("/buying/invoices", async (request) =>
    service.createPurchaseInvoice(getContext(request), request.body),
  );
  app.post("/buying/invoices/:id/submit", async (request) =>
    service.submitPurchaseInvoice(getContext(request), String((request.params as { id: string }).id)),
  );

  app.get("/accounting/payments", async (request) => service.listPayments(getContext(request)));
  app.post("/accounting/payments", async (request) => service.createPayment(getContext(request), request.body));
  app.post("/accounting/payments/:id/submit", async (request) =>
    service.submitPayment(getContext(request), String((request.params as { id: string }).id)),
  );

  app.get("/accounting/journal-entries", async (request) => service.listJournalEntries(getContext(request)));
  app.post("/accounting/journal-entries", async (request) =>
    service.createJournalEntry(getContext(request), request.body),
  );
  app.post("/accounting/journal-entries/:id/submit", async (request) =>
    service.submitJournalEntry(getContext(request), String((request.params as { id: string }).id)),
  );

  app.get("/inventory/stock-entries", async (request) => service.listStockEntries(getContext(request)));
  app.post("/inventory/stock-entries", async (request) =>
    service.createStockEntry(getContext(request), request.body),
  );
  app.post("/inventory/stock-entries/:id/submit", async (request) =>
    service.submitStockEntry(getContext(request), String((request.params as { id: string }).id)),
  );
  app.get("/inventory/stock-balance", async (request) => service.stockBalance(getContext(request)));
  app.get("/inventory/stock-ledger", async (request) => service.stockLedger(getContext(request)));

  app.get("/projects", async (request) => service.listProjects(getContext(request)));
  app.post("/projects", async (request) => service.createProject(getContext(request), request.body));
  app.get("/projects/tasks", async (request) => service.listTasks(getContext(request)));
  app.post("/projects/tasks", async (request) => service.createTask(getContext(request), request.body));
  app.get("/projects/timesheets", async (request) => service.listTimesheets(getContext(request)));
  app.post("/projects/timesheets", async (request) =>
    service.createTimesheet(getContext(request), request.body),
  );

  app.get("/documents/:entityType/:id/comments", async (request) => {
    const params = request.params as { entityType: string; id: string };
    return service.listComments(getContext(request), params.entityType, params.id);
  });
  app.post("/documents/:entityType/:id/comments", async (request) => {
    const params = request.params as { entityType: string; id: string };
    const body = request.body as { body: string };
    return service.addComment(getContext(request), params.entityType, params.id, body.body);
  });
  app.get("/documents/:entityType/:id/attachments", async (request) => {
    const params = request.params as { entityType: string; id: string };
    return service.listAttachments(getContext(request), params.entityType, params.id);
  });
  app.post("/documents/:entityType/:id/attachments", async (request) => {
    const params = request.params as { entityType: string; id: string };
    const body = request.body as { fileName: string; url: string };
    return service.addAttachment(getContext(request), params.entityType, params.id, body.fileName, body.url);
  });

  app.get("/dashboards/summary", async (request) => service.dashboard(getContext(request)));
  app.get("/search", async (request) => {
    const query = String((request.query as { q?: string }).q ?? "");
    return service.search(getContext(request), query);
  });

  app.get("/reports/trial-balance", async (request) => service.trialBalance(getContext(request)));
  app.get("/reports/profit-and-loss", async (request) => service.profitAndLoss(getContext(request)));
  app.get("/reports/balance-sheet", async (request) => service.balanceSheet(getContext(request)));
  app.get("/reports/aging", async (request) => service.aging(getContext(request)));
  app.get("/reports/export/:collection", async (request, reply) => {
    const collection = String((request.params as { collection: string }).collection);
    const csv = service.exportCollection(getContext(request), collection);
    reply.header("content-type", "text/csv; charset=utf-8");
    return csv;
  });
  app.get("/audit-logs", async (request) => service.auditLogs(getContext(request)));

  app.setErrorHandler((error, request, reply) => {
    const message = error instanceof Error ? error.message : "Unknown error";
    const statusCode =
      message.includes("Forbidden")
        ? 403
        : message.includes("Missing bearer token") || message.includes("Invalid session")
          ? 401
          : message.includes("Too many login attempts")
            ? 429
            : message.includes("not found")
              ? 404
              : 400;

    reply.status(statusCode).send({
      error: message,
      requestId: request.id,
    });
  });

  return app;
}
