export type Lang = 'fr' | 'en';
export type UserRole = 'admin' | 'reseller' | 'vendor';

// Vendeur indépendant vu par l'admin : jamais de clé ni de vente détaillée
export interface VendorSummary {
  login: string;
  name: string;
  phone: string;
  enabled: boolean;
  notes: string;
  created_at: number;
  last_login_at: number | null;
  active_sessions: number;
  api_key_configured?: boolean;
  api_key_mode?: 'live' | 'test' | null;
  totals?: { succeeded_orders: number; revenue_fcfa: number; today_revenue: number };
}

export interface AppDownloadInfo {
  version_name: string;
  version_code: number;
  size: number;
  url: string;
}

export interface CommunityLink {
  title: string;
  url: string;
}

export interface PaymentPhones {
  mtn?: string;
  orange?: string;
  locked_at?: number | null;
}

export interface PortalMe {
  signed_in: boolean;
  login?: string;
  name?: string;
  role?: UserRole;
  phones?: PaymentPhones | null;
  phones_required?: boolean;
  modes?: { direct: boolean; wallet: boolean };
  direct_enabled?: boolean;
  wallet_enabled?: boolean;
  apps?: {
    android?: AppDownloadInfo;
    windows?: AppDownloadInfo;
    linux?: AppDownloadInfo;
  };
  guide?: {
    url: string;
    size: number;
  };
  community?: CommunityLink[];
  vendor_key_configured?: boolean;
  promoted?: boolean;
  level?: number;
  parent_name?: string;
  gains_enabled?: boolean;
  retirable?: boolean;
  prix_fixe?: boolean; // distributeurs et revendeurs (23/12) : prix fixe, pas de gains ni de retraits
}

export interface Plan {
  id: string;
  name: string;
  quota_bytes: number | null;
  duration_value: number;
  duration_unit: 'hours' | 'days' | string;
  window?: string | null;
  device_limit?: number | null;
  price_fcfa: number;
  wholesale_fcfa?: number;
  public_price: number;
  customer_price: { min: number; max: number; default: number } | null;
  modes: string[];
  free?: boolean;
  featured?: boolean;
}

export interface OperatorInfo {
  id: 'mtn' | 'orange' | string;
  name: string;
  short: string;
  prefixes: string[];
}

export interface ShopCatalog {
  source: 'live_api';
  livemode: boolean;
  direct_enabled: boolean;
  wallet_enabled: boolean;
  reseller_name: string;
  domain: string;
  currency: string;
  plans: Plan[];
  operators: OperatorInfo[];
  apps: {
    android: AppDownloadInfo;
    windows: AppDownloadInfo;
    linux?: AppDownloadInfo;
  };
  guide: {
    url: string;
    size: number;
  };
  community: CommunityLink[];
}

export interface ShopOrder {
  order_ref: string;
  reference: string;
  reseller_login?: string;
  plan_id: string;
  plan_name: string;
  mode: 'direct' | 'wallet';
  status: 'pending' | 'succeeded' | 'failed' | 'expired' | 'refunded';
  final: boolean;
  currency: string;
  wholesale_price: number;
  customer_price: number;
  margin: number;
  customer: {
    phone: string;
    operator: string;
    name?: string;
  };
  payment?: {
    requires_otp: boolean;
    otp_instruction?: string;
  } | null;
  code?: string | null;
  code_kind?: 'new' | 'topup' | null;
  code_balance?: any;
  failure?: { code?: string; message?: string } | null;
  failure_reason?: string;
  created_at: number;
  updated_at: number;
  code_at?: number;
  order_token?: string;
}

export interface CodeLookupResult {
  object?: string;
  rechargeable?: boolean;
  balance?: {
    plan_name?: string;
    status?: 'unused' | 'active' | 'expired' | 'used_up' | string;
    quota_bytes?: number | null;
    remaining_bytes?: number | null;
    expires_at?: number | null;
    duration_value?: number;
    duration_unit?: string;
    trial?: boolean;
  };
  plans?: Array<{
    id: string;
    wholesale_price: number;
    customer_price: { min: number; max: number; default: number } | null;
    effect: 'stack' | 'renew' | 'replace' | 'start' | string;
    remaining_bytes?: number | null;
    expires_at?: number | null;
  }>;
  error?: string;
  code?: string;
}

export interface FinancialAlertItem {
  id: string;
  type: 'wallet.low_balance' | 'wallet.credited' | 'earnings.paid_out' | string;
  title: string;
  message: string;
  amount?: number;
  balance?: number;
  threshold?: number;
  reference?: string;
  created_at: number;
  read: boolean;
}

export interface GenyOrderSummary {
  order_ref: string;
  reference?: string;
  livemode?: boolean;
  mode: 'direct' | 'wallet' | string;
  status: string;
  final?: boolean;
  plan?: { id: string; name: string };
  currency?: string;
  wholesale_price?: number;
  customer_price?: number;
  margin?: number;
  customer?: { phone?: string; operator?: string; name?: string };
  code_kind?: string | null;
  failure?: { code?: string; message?: string } | null;
  created_at: number;
  updated_at?: number;
  is_local?: boolean;
  reseller_login?: string | null;
}

export interface ResellerRecord {
  login: string;
  name: string;
  phone: string;
  payment_phones?: PaymentPhones;
  enabled: boolean;
  modes: { direct: boolean; wallet: boolean };
  custom_prices: Record<string, number>;
  base_prices?: Record<string, number>;
  earnings?: { earned: number; paid: number; pending: number; available: number };
  notes: string;
  created_at: number;
  last_login_at: number | null;
  active_sessions?: number;
  devices?: { label: string; type: string; last_seen_at: number | null }[];
  blocked_devices_count?: number;
  promoted?: boolean;
  level?: number;
  parent?: string | null;
  parent_name?: string | null;
  children_count?: number;
  stats?: {
    total_orders: number;
    succeeded_orders: number;
    revenue_fcfa: number;
    margin_fcfa: number;
  };
}

export interface ResellerSessionItem {
  session_key: string;
  device_id: string;
  label: string;
  device_type: 'mobile' | 'tablet' | 'desktop';
  ip: string;
  created_at: number | null;
  last_seen_at: number | null;
  expires_at: number;
}

export interface BlockedDeviceItem {
  device_id: string;
  label: string;
  ip: string;
  blocked_at: number;
}

export interface AdminAnalytics {
  totals: {
    total_orders: number;
    succeeded_orders: number;
    pending_orders: number;
    failed_orders: number;
    revenue_fcfa: number;
    margin_fcfa: number;
    today_orders: number;
    today_succeeded: number;
    today_revenue: number;
    today_margin: number;
  };
  days: Array<{
    date: string;
    label: string;
    total_orders: number;
    succeeded_orders: number;
    revenue_fcfa: number;
    margin_fcfa: number;
  }>;
  operators: {
    mtn: { count: number; revenue: number };
    orange: { count: number; revenue: number };
    free: { count: number; revenue: number };
    wallet: { count: number; revenue: number };
  };
  top_plans: Array<{
    plan_id: string;
    plan_name: string;
    total: number;
    succeeded: number;
    revenue: number;
    margin: number;
  }>;
  top_resellers: Array<{
    login: string;
    name: string;
    total: number;
    succeeded: number;
    revenue: number;
    margin: number;
  }>;
}
