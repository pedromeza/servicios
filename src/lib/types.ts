export const PROVIDERS = ["Autodesk", "Microsoft", "Adobe", "Google", "Otro"] as const;
export type Provider = (typeof PROVIDERS)[number];

export const PRODUCTS_BY_PROVIDER: Record<Provider, string[]> = {
  Autodesk: [
    "AutoCAD",
    "AutoCAD LT",
    "Revit",
    "Civil 3D",
    "Inventor",
    "3ds Max",
    "Maya",
    "Navisworks Manage",
    "Fusion",
    "Colección AEC",
    "Colección PD&M",
    "Colección M&E",
  ],
  Microsoft: [
    "Windows 11 Pro",
    "Windows 11 Home",
    "Windows 10 Pro",
    "Windows Server 2022",
    "Office 2021 Professional Plus",
    "Office 2024 Professional Plus",
    "Microsoft 365 Personal",
    "Microsoft 365 Familia",
    "Microsoft 365 Empresa",
  ],
  Adobe: ["Creative Cloud (todas las apps)", "Photoshop", "Illustrator", "Acrobat Pro", "Premiere Pro"],
  Google: ["Google Workspace", "Google One"],
  Otro: [],
};

export const LICENSE_PRODUCTS = [
  // Microsoft
  "Windows 11 Pro",
  "Windows 11 Home",
  "Windows 10 Pro",
  "Windows 10 Home",
  "Windows Server 2022",
  "Windows Server 2025",
  "Office 2021 Professional Plus",
  "Office 2024 Professional Plus",
  "Office 2019 Professional Plus",
  "Office 2021 Hogar y Empresas (Mac)",
  "Microsoft 365 Personal",
  "Microsoft 365 Familia",
  "Microsoft 365 Empresa",
  "Visio Professional",
  "Project Professional",
  // Antivirus
  "Kaspersky Standard",
  "Kaspersky Plus",
  "Kaspersky Premium",
  "ESET NOD32 Antivirus",
  "ESET Internet Security",
  "Norton 360 Deluxe",
  "McAfee Total Protection",
  "Bitdefender Total Security",
  "Avast Premium Security",
  // Adobe y otros
  "Adobe Acrobat Pro",
  "Adobe Creative Cloud",
  "Adobe Photoshop",
  "CorelDRAW Graphics Suite",
  "SketchUp Pro",
  "Autodesk AutoCAD LT",
  "Google Workspace",
  "Canva Pro",
];

/** Dónde se hizo una venta (mismas opciones que la plataforma del cliente). */
export const SALE_PLATFORMS = ["Mercado Libre", "WhatsApp", "Facebook", "Instagram", "Directo", "Recomendación", "Otra"] as const;

export const ACCOUNT_ROLES = { admin: "Administrador", user: "Usuario" } as const;
export type AccountRole = keyof typeof ACCOUNT_ROLES;

export const SUB_PLANS = { individual: "Producto individual", suite: "Suite / colección completa" } as const;
export type SubPlan = keyof typeof SUB_PLANS;

export const SUB_STATUS = { active: "Activa", expired: "Vencida", not_renewed: "No renovada", cancelled: "Cancelada" } as const;
export type SubStatus = keyof typeof SUB_STATUS;

export const LICENSE_STATUS = { available: "Disponible", used: "Utilizada" } as const;
export type LicenseStatus = keyof typeof LICENSE_STATUS;

export const LICENSE_KINDS = { key: "Clave de producto (serial)", account: "Cuenta (correo y contraseña)" } as const;
export type LicenseKind = keyof typeof LICENSE_KINDS;

export const LICENSE_TERMS = { perpetual: "Permanente", annual: "Anual" } as const;
export type LicenseTerm = keyof typeof LICENSE_TERMS;

export const MAX_LICENSE_SEATS = 50;

export const CURRENCIES = ["MXN", "USD"] as const;

/** Compatibilidad: etiquetas de 1 a 3 años (la vigencia ahora se guarda en meses, ver src/lib/terms.ts). */
export const ACCOUNT_TERMS = { 1: "1 año", 2: "2 años", 3: "3 años" } as const;

export type Option = { value: string; label: string; meta?: string };

export type Client = {
  id: string;
  name: string;
  contact: string | null;
  platform: string | null;
  platform_ref: string | null;
  notes: string | null;
  created_at: string;
  deleted_at: string | null;
  accounts_count: number;
  subscriptions_count: number;
  active_subscriptions: number; // activas (no vencidas, no canceladas, no en papelera)
  active_products: string[]; // programas activos, con repetidos si tiene varios puestos: ["AutoCAD", "AutoCAD", "Revit"]
  next_renewal: string | null; // la renovación activa más cercana
  licenses_count: number;
};

export type Account = {
  id: string;
  provider: string;
  label: string;
  username: string;
  has_password: boolean;
  role: AccountRole;
  parent_account_id: string | null;
  parent_label: string | null;
  client_id: string | null;
  client_name: string | null;
  contracted_at: string | null;
  term_months: number | null; // vigencia en meses (cuentas propias)
  expires_at: string | null;
  notes: string | null;
  created_at: string;
  deleted_at: string | null;
  subscriptions_count: number;
  children_count: number;
};

export type Subscription = {
  id: string;
  account_id: string;
  account_label: string;
  account_provider: string;
  client_id: string | null;
  client_name: string | null;
  email: string | null; // todos los correos, separados por coma (como se capturaron)
  emails: string[];
  mailboxes: string[]; // correos PGPM generados en el servidor de correo para esta suscripción
  plan: SubPlan;
  products: string[];
  seats: number;
  purchased_at: string | null;
  cost: number;
  price: number;
  currency: string;
  renews_at: string | null;
  promo_months: number;
  renewals: number;
  status: SubStatus;
  deleted_at: string | null; // en la papelera si tiene valor
  notes: string | null;
  created_at: string;
};

export type LicenseSeat = {
  id: string;
  email: string | null;
  client_id: string | null;
  client_name: string | null;
};

export type License = {
  id: string;
  product: string;
  kind: LicenseKind;
  key_hint: string;
  account_email: string | null;
  has_account_password: boolean;
  seats: number;
  seat_assignments: LicenseSeat[];
  term: LicenseTerm;
  purchased_at: string | null;
  expires_at: string | null;
  status: LicenseStatus;
  client_id: string | null;
  client_name: string | null;
  used_at: string | null;
  price: number; // lo vendiste en
  cost: number; // te costó
  currency: string;
  platform: string | null; // por dónde se vendió
  notes: string | null;
  created_at: string;
  deleted_at: string | null;
};

/** Venta suelta: lo que no es licencia ni suscripción (servicio, instalación, hardware…). */
export type Sale = {
  id: string;
  client_id: string | null;
  client_name: string | null;
  concept: string;
  sold_at: string;
  price: number;
  cost: number;
  currency: string;
  platform: string | null;
  notes: string | null;
  created_at: string;
  deleted_at: string | null;
};

/** Link de pago de Mercado Pago generado desde la app. */
export type PaymentLink = {
  id: string;
  subscription_id: string | null;
  client_id: string | null;
  client_name: string | null;
  phone: string | null; // WhatsApp del cliente, sacado de su contacto
  concept: string;
  amount: number;
  currency: string;
  months: number;
  url: string | null;
  status: "pending" | "paid" | "cancelled" | "refunded";
  paid_at: string | null;
  refunded_at: string | null; // cuándo Mercado Pago avisó del reembolso o contracargo
  created_at: string;
};

export const SALE_KINDS = { subscription: "Suscripción", renewal: "Renovación", license: "Licencia", other: "Otra venta" } as const;
export type SaleKind = keyof typeof SALE_KINDS;

/** Un renglón del libro de ventas: todo lo cobrado, venga de donde venga. */
export type LedgerRow = {
  key: string;
  kind: SaleKind;
  ref_id: string; // id de la suscripción, licencia o venta
  date: string; // YYYY-MM-DD: el día de la venta o del cobro
  renews_at: string | null; // cuándo renueva o vence lo vendido (null si no aplica)
  client_id: string | null;
  client_name: string | null;
  concept: string;
  detail: string;
  platform: string | null;
  price: number;
  cost: number;
  currency: string;
  href: string; // a dónde lleva el renglón
};

export type LedgerMonth = { month: string; label: string; count: number; price: number; cost: number };

export type ReminderCandidate = {
  subscription_id: string;
  client_id: string | null;
  client_name: string;
  platform: string | null;
  emails: string[]; // correos de la suscripción, o el del contacto del cliente si lo tiene
  phone: string | null; // número para wa.me, sacado del contacto del cliente
  plan: SubPlan;
  provider: string;
  products: string[];
  purchased_at: string | null;
  renews_at: string;
  days: number;
  price: number;
  currency: string;
  last_reminder_at: string | null;
  reminders_sent: number;
};

export type PriceItem = {
  id: string;
  product: string;
  term_months: number; // 0 = permanente
  price: number;
  cost: number;
  currency: string;
  notes: string | null;
  active: boolean;
  sort: number;
};

export type AuditEntry = {
  id: number;
  action: string;
  entity: string;
  entity_id: string | null;
  detail: string | null;
  actor_email: string | null;
  created_at: string;
};

export type RenewalEvent = {
  id: string;
  subscription_id: string;
  renewed_at: string;
  amount: number;
  cost: number;
  currency: string;
  from_date: string | null;
  to_date: string | null;
  plan: SubPlan | null;
  products: string[]; // qué programas cubrió esa renovación (vacío si no se registró)
};

/** Dinero: lo cobrado en ventas, lo cobrado en renovaciones y lo que se espera cobrar al renovar lo activo. */
export type RenewalMoney = {
  sales: number; // precio de venta de las suscripciones (cobro original)
  renewals_collected: number; // suma de cobros de renovación registrados
  renewals_count: number;
  upcoming_30: number; // precio de las activas que vencen en ≤30 días
  upcoming_90: number;
  upcoming_year: number; // todas las activas con fecha (lo que generarían al renovar)
  overdue: number; // activas ya vencidas sin renovar
};

export type DashboardData = {
  activeSubs: number;
  renewingSoon: number;
  overdue: number;
  availableLicenses: number;
  usedLicenses: number;
  revenue: number;
  cost: number;
  profit: number;
  money: RenewalMoney;
  month: { count: number; price: number; cost: number }; // ventas del mes en curso (todo el libro de ventas)
  upcoming: Subscription[];
  licensesByProduct: { product: string; available: number; used: number }[];
  accountsByProvider: { provider: string; count: number }[];
};
