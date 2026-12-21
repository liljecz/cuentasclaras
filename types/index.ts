export interface Settings {
  id: number;
  business_name: string;
  exchange_rate_bcv: number | null;
  rate_updated_at: string | null;
  currency_base: string;
  updated_at: string;
}

export interface Client {
  id: string;
  name: string;
  phone: string;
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
  note: string | null;
  created_at: string;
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
}
