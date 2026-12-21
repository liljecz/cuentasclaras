export interface Settings {
  user_id: string;
  business_name: string;
  exchange_rate_bcv: number | null;
  rate_updated_at: string | null;
  currency_base: string;
  whatsapp_include_bs?: boolean;
  keep_session_open?: boolean;
  coffee_enabled?: boolean;
  coffee_price_per_kg?: number | null;
  updated_at: string;
  is_admin?: boolean;
  username?: string;
}

export interface TenantUser {
  id: string;
  username: string;
  business_name: string;
  is_active: boolean;
  is_admin: boolean;
  clients_count: number;
  created_at: string;
}

export interface InviteCode {
  code: string;
  note: string | null;
  max_uses: number;
  uses: number;
  is_active: boolean;
  created_at: string;
}

export interface Client {
  id: string;
  name: string;
  phone: string | null;
  cedula: string | null;
  telegram_username: string | null;
  initial_debt: number;
  total_debt: number;
  created_at: string;
}

export interface Account {
  id: string;
  client_id: string;
  description: string;
  amount: number;
  balance: number;
  is_paid: boolean;
  paid_at: string | null;
  created_at: string;
}

export interface Payment {
  id: string;
  client_id: string;
  account_id: string | null;
  amount: number;
  coffee_kg?: number | null;
  coffee_price_per_kg?: number | null;
  note: string | null;
  created_at: string;
}

export interface CoffeeSale {
  id: string;
  kg_sold: number;
  price_per_kg_sold: number;
  total_received_usd: number;
  note: string | null;
  created_at: string;
}

export interface CoffeeEntry {
  id: string;
  client_id: string;
  client_name: string;
  amount: number;
  coffee_kg: number;
  coffee_price_per_kg: number;
  note: string | null;
  created_at: string;
}

export interface CoffeeStats {
  total_received_kg: number;
  total_received_usd: number;
  total_sold_kg: number;
  total_sold_usd: number;
  stock_kg: number;
  entries: CoffeeEntry[];
  sales: CoffeeSale[];
}

export type Movement =
  | ({ kind: "account" } & Account)
  | ({ kind: "payment" } & Payment);

export interface BackupData {
  app: "CuentasClaras";
  version: 1;
  exported_at: string;
  settings: Partial<Settings>;
  clients: Client[];
  accounts: Account[];
  payments: Payment[];
  coffee_sales?: CoffeeSale[];
}
