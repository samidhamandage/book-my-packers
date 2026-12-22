export const SERVICE_CODES = ["SERVICE_1", "SERVICE_2", "SERVICE_3"] as const;
export type ServiceCode = (typeof SERVICE_CODES)[number];

export const DEFAULT_MONTHLY_QUOTA = 10;
export const REQUIRED_PROVIDERS_PER_LEAD = 3;
export const DEFAULT_SUBSCRIPTION_AMOUNT_INR = 999;

export interface ServiceSeedDefinition {
  name: string;
  code: ServiceCode;
  description: string;
  active: boolean;
}

export const SERVICE_SEEDS: readonly ServiceSeedDefinition[] = [
  {
    name: "Service 1",
    code: "SERVICE_1",
    description: "Home & Local Shifting — Mandatory Provider 1 + 2 rotating from Providers 2, 3, 4",
    active: true,
  },
  {
    name: "Service 2",
    code: "SERVICE_2",
    description: "Office & Commercial Relocation — Mandatory Provider 5 + 2 rotating from Providers 6, 7, 8",
    active: true,
  },
  {
    name: "Service 3",
    code: "SERVICE_3",
    description: "Intercity & Vehicle Transport — Mandatory Providers 1 & 4 + 1 rotating from Providers 2, 3, 5, 6, 7, 8",
    active: true,
  },
] as const;

export interface ProviderSeedDefinition {
  name: string;
  providerNumber: number;
  // Clearly marked RFC 2606 test placeholder email addresses (replace with real addresses in production)
  email: string;
  servicesOffered: ServiceCode[];
  monthlyQuota: number;
  active: boolean;
}

export const PROVIDER_SEEDS: readonly ProviderSeedDefinition[] = [
  {
    name: "Provider 1",
    providerNumber: 1,
    email: "provider1.test@example.com",
    servicesOffered: ["SERVICE_1", "SERVICE_3"],
    monthlyQuota: DEFAULT_MONTHLY_QUOTA,
    active: true,
  },
  {
    name: "Provider 2",
    providerNumber: 2,
    email: "provider2.test@example.com",
    servicesOffered: ["SERVICE_1", "SERVICE_3"],
    monthlyQuota: DEFAULT_MONTHLY_QUOTA,
    active: true,
  },
  {
    name: "Provider 3",
    providerNumber: 3,
    email: "provider3.test@example.com",
    servicesOffered: ["SERVICE_1", "SERVICE_3"],
    monthlyQuota: DEFAULT_MONTHLY_QUOTA,
    active: true,
  },
  {
    name: "Provider 4",
    providerNumber: 4,
    email: "provider4.test@example.com",
    servicesOffered: ["SERVICE_1", "SERVICE_3"],
    monthlyQuota: DEFAULT_MONTHLY_QUOTA,
    active: true,
  },
  {
    name: "Provider 5",
    providerNumber: 5,
    email: "provider5.test@example.com",
    servicesOffered: ["SERVICE_2", "SERVICE_3"],
    monthlyQuota: DEFAULT_MONTHLY_QUOTA,
    active: true,
  },
  {
    name: "Provider 6",
    providerNumber: 6,
    email: "provider6.test@example.com",
    servicesOffered: ["SERVICE_2", "SERVICE_3"],
    monthlyQuota: DEFAULT_MONTHLY_QUOTA,
    active: true,
  },
  {
    name: "Provider 7",
    providerNumber: 7,
    email: "provider7.test@example.com",
    servicesOffered: ["SERVICE_2", "SERVICE_3"],
    monthlyQuota: DEFAULT_MONTHLY_QUOTA,
    active: true,
  },
  {
    name: "Provider 8",
    providerNumber: 8,
    email: "provider8.test@example.com",
    servicesOffered: ["SERVICE_2", "SERVICE_3"],
    monthlyQuota: DEFAULT_MONTHLY_QUOTA,
    active: true,
  },
] as const;

export interface DistributionRule {
  mandatory: readonly number[];
  optionalPool: readonly number[];
  optionalCount: number;
  stateKey: string;
}

export const DISTRIBUTION_RULES: Record<ServiceCode, DistributionRule> = {
  SERVICE_1: {
    mandatory: [1],
    optionalPool: [2, 3, 4],
    optionalCount: 2,
    stateKey: "SERVICE_1_OPTIONAL_ROTATION",
  },
  SERVICE_2: {
    mandatory: [5],
    optionalPool: [6, 7, 8],
    optionalCount: 2,
    stateKey: "SERVICE_2_OPTIONAL_ROTATION",
  },
  SERVICE_3: {
    mandatory: [1, 4],
    optionalPool: [2, 3, 5, 6, 7, 8],
    optionalCount: 1,
    stateKey: "SERVICE_3_OPTIONAL_ROTATION",
  },
};

export const SERVICE_LABEL_MAP: Record<string, string> = {
  SERVICE_1: "Service 1",
  SERVICE_2: "Service 2",
  SERVICE_3: "Service 3",
};
