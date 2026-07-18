import { v4 as uuid } from "uuid";
import type {
  ApprovalWorkflow,
  Company,
  Customer,
  ERPState,
  Item,
  RequestContext,
  Role,
  Session,
  Supplier,
  User,
  Warehouse,
} from "./models.js";

const defaultPrefixes = {
  quotation: "QTN-",
  sales_order: "SO-",
  sales_invoice: "SINV-",
  purchase_order: "PO-",
  purchase_receipt: "PREC-",
  purchase_invoice: "PINV-",
  payment_entry: "PAY-",
  journal_entry: "JV-",
  stock_entry: "STE-",
} as const;

export class ERPStore {
  public state: ERPState;

  constructor() {
    this.state = {
      companies: [],
      users: [],
      sessions: [],
      customers: [],
      suppliers: [],
      items: [],
      warehouses: [],
      leads: [],
      quotations: [],
      salesOrders: [],
      salesInvoices: [],
      purchaseOrders: [],
      purchaseReceipts: [],
      purchaseInvoices: [],
      paymentEntries: [],
      journalEntries: [],
      stockEntries: [],
      stockLedgerEntries: [],
      glEntries: [],
      projects: [],
      tasks: [],
      timesheets: [],
      approvalWorkflows: [],
      comments: [],
      attachments: [],
      auditLogs: [],
    };

    this.bootstrap();
  }

  now() {
    return new Date().toISOString();
  }

  id() {
    return uuid();
  }

  base(companyId: string, createdBy: string) {
    const timestamp = this.now();
    return {
      id: this.id(),
      companyId,
      createdAt: timestamp,
      updatedAt: timestamp,
      createdBy,
    };
  }

  nextNumber(company: Company, documentType: keyof Company["numberingPrefixes"]) {
    company.numberingCounters[documentType] += 1;
    const prefix = company.numberingPrefixes[documentType];
    const sequence = String(company.numberingCounters[documentType]).padStart(5, "0");
    return `${prefix}${sequence}`;
  }

  getCompany(companyId: string) {
    const company = this.state.companies.find((entry) => entry.id === companyId);
    if (!company) {
      throw new Error("Company not found");
    }

    return company;
  }

  assertContextCompany(user: User, requestedCompanyId?: string): RequestContext {
    const companyId = requestedCompanyId ?? user.companyIds[0];
    if (!companyId || !user.companyIds.includes(companyId)) {
      throw new Error("Forbidden company scope");
    }

    return { user, companyId };
  }

  createCompanyRecord(name: string, createdBy: string, overrides?: Partial<Company>): Company {
    const companyId = this.id();
    return {
      ...this.base(companyId, createdBy),
      name,
      currency: "USD",
      fiscalYearStartMonth: 1,
      numberingPrefixes: { ...defaultPrefixes },
      numberingCounters: {
        quotation: 0,
        sales_order: 0,
        sales_invoice: 0,
        purchase_order: 0,
        purchase_receipt: 0,
        purchase_invoice: 0,
        payment_entry: 0,
        journal_entry: 0,
        stock_entry: 0,
      },
      defaultAccounts: {
        accountsReceivable: "Accounts Receivable",
        accountsPayable: "Accounts Payable",
        cash: "Bank",
        sales: "Sales Revenue",
        costOfGoodsSold: "Cost of Goods Sold",
        inventory: "Inventory Asset",
        goodsReceivedNotBilled: "Goods Received Not Billed",
        retainedEarnings: "Retained Earnings",
      },
      ...overrides,
      id: companyId,
      companyId,
    } as Company;
  }

  private bootstrap() {
    const systemUserId = this.id();
    const companyId = this.id();
    const timestamp = this.now();

    const company: Company = {
      id: companyId,
      companyId,
      createdAt: timestamp,
      updatedAt: timestamp,
      createdBy: systemUserId,
      name: "Acme Manufacturing",
      currency: "USD",
      fiscalYearStartMonth: 1,
      address: "100 Market Street",
      taxId: "US-ACME-001",
      numberingPrefixes: { ...defaultPrefixes },
      numberingCounters: {
        quotation: 0,
        sales_order: 0,
        sales_invoice: 0,
        purchase_order: 0,
        purchase_receipt: 0,
        purchase_invoice: 0,
        payment_entry: 0,
        journal_entry: 0,
        stock_entry: 0,
      },
      defaultAccounts: {
        accountsReceivable: "Accounts Receivable",
        accountsPayable: "Accounts Payable",
        cash: "Bank",
        sales: "Sales Revenue",
        costOfGoodsSold: "Cost of Goods Sold",
        inventory: "Inventory Asset",
        goodsReceivedNotBilled: "Goods Received Not Billed",
        retainedEarnings: "Retained Earnings",
      },
    };

    const users: User[] = [
      {
        id: systemUserId,
        email: "system@erp.local",
        name: "System Admin",
        roles: ["system_admin"],
        companyIds: [companyId],
        password: "password",
      },
      this.demoUser(companyId, "admin@acme.local", "Company Admin", ["company_admin", "accounting_user"]),
      this.demoUser(companyId, "sales@acme.local", "Sales User", ["sales_user"]),
      this.demoUser(companyId, "purchase@acme.local", "Purchase User", ["purchase_user"]),
      this.demoUser(companyId, "inventory@acme.local", "Inventory User", ["inventory_user"]),
      this.demoUser(companyId, "accounts@acme.local", "Accounting User", ["accounting_user"]),
      this.demoUser(companyId, "projects@acme.local", "Project User", ["project_user"]),
      this.demoUser(companyId, "audit@acme.local", "Auditor", ["auditor"]),
    ];

    const sessions: Session[] = users.map((user) => ({
      token: `${user.email}-token`,
      userId: user.id,
    }));

    const customer: Customer = {
      ...this.base(companyId, users[1].id),
      name: "Northwind Retail",
      code: "CUST-001",
      contactEmail: "ap@northwind.local",
      billingAddress: "200 Pine Street",
      status: "active",
    };

    const supplier: Supplier = {
      ...this.base(companyId, users[1].id),
      name: "Steel Supplies Co",
      code: "SUP-001",
      contactEmail: "sales@steelsupplies.local",
      billingAddress: "300 Dock Road",
      status: "active",
    };

    const item: Item = {
      ...this.base(companyId, users[1].id),
      sku: "FG-100",
      name: "Finished Widget",
      description: "Core saleable widget",
      uom: "Nos",
      itemGroup: "Finished Goods",
      isStockItem: true,
      standardCost: 35,
      salesPrice: 75,
      purchasePrice: 30,
    };

    const warehouse: Warehouse = {
      ...this.base(companyId, users[1].id),
      name: "Main Warehouse",
      code: "WH-001",
    };

    const approvalWorkflow: ApprovalWorkflow = {
      ...this.base(companyId, users[1].id),
      documentType: "purchase_order",
      minAmount: 1000,
      approverRoles: ["company_admin", "accounting_user"],
    };

    this.state.companies.push(company);
    this.state.users.push(...users);
    this.state.sessions.push(...sessions);
    this.state.customers.push(customer);
    this.state.suppliers.push(supplier);
    this.state.items.push(item);
    this.state.warehouses.push(warehouse);
    this.state.approvalWorkflows.push(approvalWorkflow);
  }

  private demoUser(companyId: string, email: string, name: string, roles: Role[]): User {
    return {
      id: this.id(),
      email,
      name,
      roles,
      companyIds: [companyId],
      password: "password",
    };
  }
}
