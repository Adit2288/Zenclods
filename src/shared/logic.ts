import type { CrimeCase, CrimeReportType, Thana, User } from './types.ts';

export interface NidValidationResult {
  valid: boolean;
  normalized: string;
  reason?: string;
}

/**
 * Validates Bangladesh National ID (NID) numbers.
 * Valid formats: 10-digit Smart NID, 13-digit legacy NID, or 17-digit NID (4-digit birth year + 13).
 */
export function validateBangladeshNid(raw: string): NidValidationResult {
  const normalized = raw.replace(/[\s-]/g, '');
  if (!/^\d+$/.test(normalized)) {
    return { valid: false, normalized, reason: 'NID must contain only digits.' };
  }
  if (![10, 13, 17].includes(normalized.length)) {
    return {
      valid: false,
      normalized,
      reason: 'Bangladesh NID must be 10 (Smart NID), 13, or 17 digits.',
    };
  }
  if (normalized.length === 17) {
    const year = Number(normalized.slice(0, 4));
    if (year < 1920 || year > 2012) {
      return {
        valid: false,
        normalized,
        reason: '17-digit NID must begin with a valid 4-digit birth year.',
      };
    }
  }
  return { valid: true, normalized };
}

export interface OverpricingAssessment {
  isOverpriced: boolean;
  differenceBdt: number;
  percentAboveMrp: number;
  severity: 'Compliant' | 'Moderate Overcharge' | 'Severe Overcharge' | 'Critical Profiteering';
}

export function calculateOverpricing(
  registeredMrp: number,
  sellingPrice: number,
): OverpricingAssessment {
  if (!Number.isFinite(registeredMrp) || registeredMrp <= 0) {
    return {
      isOverpriced: false,
      differenceBdt: 0,
      percentAboveMrp: 0,
      severity: 'Compliant',
    };
  }
  if (!Number.isFinite(sellingPrice) || sellingPrice <= registeredMrp) {
    return {
      isOverpriced: false,
      differenceBdt: Math.round((sellingPrice - registeredMrp) * 100) / 100,
      percentAboveMrp: 0,
      severity: 'Compliant',
    };
  }
  const differenceBdt = Math.round((sellingPrice - registeredMrp) * 100) / 100;
  const percentAboveMrp = Math.round((differenceBdt / registeredMrp) * 1000) / 10;

  let severity: OverpricingAssessment['severity'] = 'Moderate Overcharge';
  if (percentAboveMrp >= 30) {
    severity = 'Critical Profiteering';
  } else if (percentAboveMrp >= 12) {
    severity = 'Severe Overcharge';
  }

  return {
    isOverpriced: true,
    differenceBdt,
    percentAboveMrp,
    severity,
  };
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 100) / 100;
}

export function findNearestThana(
  lat: number,
  lng: number,
  thanas: Thana[],
): { thana: Thana; distanceKm: number } | null {
  if (thanas.length === 0) return null;
  let best = thanas[0];
  let bestDist = haversineDistanceKm(lat, lng, best.lat, best.lng);
  for (let i = 1; i < thanas.length; i++) {
    const candidate = thanas[i];
    const dist = haversineDistanceKm(lat, lng, candidate.lat, candidate.lng);
    if (dist < bestDist) {
      best = candidate;
      bestDist = dist;
    }
  }
  return { thana: best, distanceKm: bestDist };
}

export function autoAssignPoliceOfficer(thanaId: string, users: User[]): User | null {
  const exact = users.find((u) => u.role === 'POLICE' && u.thanaId === thanaId);
  if (exact) return exact;
  return users.find((u) => u.role === 'POLICE') ?? null;
}

export function autoAssignDncrpOfficer(districtId: string, users: User[]): User | null {
  const exact = users.find((u) => u.role === 'DNCRP' && u.districtId === districtId);
  if (exact) return exact;
  return users.find((u) => u.role === 'DNCRP') ?? null;
}

export function generateTrackingId(
  prefix: 'CR' | 'GD' | 'DN' | 'SOS',
  sequenceNumber: number,
  year = 2026,
): string {
  const padded = String(Math.max(1, sequenceNumber)).padStart(4, '0');
  if (prefix === 'SOS') {
    return `SX-SOS-${padded}`;
  }
  return `SX-${prefix}-${year}-${padded}`;
}

export function crimeTypeToPrefix(type: CrimeReportType): 'CR' | 'GD' {
  return type === 'GD' ? 'GD' : 'CR';
}

function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? '' : String(value);
  // Neutralize spreadsheet formula injection
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvDocument(headers: string[], rows: Array<Array<unknown>>): string {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [headerLine, ...dataLines].join('\r\n');
}

export interface ThanaHistoricalSummary {
  totalCases: number;
  byCategory: Record<string, number>;
  recentTitles: string[];
  unresolvedCount: number;
}

export function computeHistoricalCrimeSummary(
  cases: CrimeCase[],
  thanaId: string,
): ThanaHistoricalSummary {
  const filtered = cases.filter((c) => c.thanaId === thanaId);
  const byCategory: Record<string, number> = {};
  let unresolvedCount = 0;
  for (const item of filtered) {
    byCategory[item.category] = (byCategory[item.category] ?? 0) + 1;
    if (item.status !== 'Resolved') unresolvedCount += 1;
  }
  return {
    totalCases: filtered.length,
    byCategory,
    recentTitles: filtered.slice(0, 6).map((c) => `${c.category}: ${c.title} (${c.incidentTime})`),
    unresolvedCount,
  };
}
