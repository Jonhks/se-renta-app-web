export const DEFAULT_COMMUNITY_CONFIG = {
  reportExpiryDays: 14,
  trustedExpiryDays: 20,
  fraudThreshold: 3,
  inactiveThreshold: 2,
  trustedScore: 20,
  servicesEnabled: false,
  legalCalculatorEnabled: false,
} as const;

export type CommunityConfig = {
  reportExpiryDays: number;
  trustedExpiryDays: number;
  fraudThreshold: number;
  inactiveThreshold: number;
  trustedScore: number;
  servicesEnabled: boolean;
  legalCalculatorEnabled: boolean;
};

export function validateCommunityConfig(value: CommunityConfig): string[] {
  const errors: string[] = [];
  const ranges = {
    reportExpiryDays: [1, 90],
    trustedExpiryDays: [1, 90],
    fraudThreshold: [2, 100],
    inactiveThreshold: [2, 100],
    trustedScore: [1, 10000],
  } as const;
  for (const key of Object.keys(ranges) as (keyof typeof ranges)[]) {
    const [min, max] = ranges[key];
    if (!Number.isInteger(value[key]) || value[key] < min || value[key] > max)
      errors.push(key + ": valor fuera de rango");
  }
  if (value.trustedExpiryDays < value.reportExpiryDays)
    errors.push("La vigencia extendida debe ser igual o mayor a la normal.");
  for (const key of ["servicesEnabled", "legalCalculatorEnabled"] as const)
    if (typeof value[key] !== "boolean") errors.push(key + ": valor inválido");
  return errors;
}
