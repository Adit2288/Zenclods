export type UserRole = 'CITIZEN' | 'POLICE' | 'DNCRP' | 'ADMIN';

export type AuthProvider = 'LOCAL' | 'GOOGLE' | 'FACEBOOK' | 'X';

export interface User {
  id: string;
  name: string;
  email: string;
  nid?: string;
  phone?: string;
  role: UserRole;
  provider: AuthProvider;
  districtId?: string;
  thanaId?: string;
  badgeNumber?: string;
  createdAt: string;
}

export interface StoredUser extends User {
  passwordHash: string;
}

export interface District {
  id: string;
  name: string;
  division: string;
  lat: number;
  lng: number;
  dncrpHotline: string;
}

export interface Thana {
  id: string;
  name: string;
  districtId: string;
  stationCode: string;
  address: string;
  lat: number;
  lng: number;
  dutyPhone: string;
}

export type CrimeReportType = 'CRIME' | 'GD';

export type CrimeCategory =
  | 'Snatching / Mugging'
  | 'Burglary / Theft'
  | 'Cybercrime / Fraud'
  | 'Assault / Harassment'
  | 'Lost Document / Phone (GD)'
  | 'Extortion / Threat'
  | 'Traffic / Hit & Run'
  | 'Suspicious Activity';

export type CaseStatus = 'Pending' | 'Under Investigation' | 'Resolved';

export interface EvidenceItem {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  dataUrl: string;
  uploadedAt: string;
}

export interface CaseUpdate {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: UserRole;
  message: string;
  statusAfter?: string;
  createdAt: string;
}

export interface CrimeCase {
  id: string;
  type: CrimeReportType;
  category: CrimeCategory;
  title: string;
  description: string;
  districtId: string;
  thanaId: string;
  policeStationName: string;
  landmark: string;
  lat: number;
  lng: number;
  incidentDate: string;
  incidentTime: string;
  citizenId: string;
  citizenName: string;
  citizenNid?: string;
  assignedOfficerId: string;
  assignedOfficerName: string;
  status: CaseStatus;
  evidence: EvidenceItem[];
  updates: CaseUpdate[];
  createdAt: string;
  updatedAt: string;
}

export type ComplaintStatus = 'Submitted' | 'Under Review' | 'Action Taken' | 'Resolved';
export type RewardStatus = 'Pending' | 'Eligible' | 'Approved' | 'Disbursed';

export interface ConsumerComplaint {
  id: string;
  shopName: string;
  shopAddress: string;
  districtId: string;
  districtName: string;
  productName: string;
  barcode?: string;
  bstiLicense?: string;
  registeredMrp: number;
  sellingPrice: number;
  overchargeAmount: number;
  overchargePercent: number;
  description: string;
  citizenId: string;
  citizenName: string;
  assignedOfficerId: string;
  assignedOfficerName: string;
  status: ComplaintStatus;
  enforcementAction?: string;
  fineAmountBdt?: number;
  rewardStatus: RewardStatus;
  evidence: EvidenceItem[];
  updates: CaseUpdate[];
  createdAt: string;
  updatedAt: string;
}

export type SosStatus = 'Active' | 'Accepted' | 'Dispatched' | 'Resolved' | 'Cancelled';

export interface SosAlert {
  id: string;
  citizenId: string;
  citizenName: string;
  citizenPhone?: string;
  districtId: string;
  thanaId: string;
  thanaName: string;
  landmark: string;
  note: string;
  lat: number;
  lng: number;
  status: SosStatus;
  respondingOfficerId?: string;
  respondingOfficerName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BstiProduct {
  barcode: string;
  name: string;
  brand: string;
  category: string;
  unit: string;
  registeredMrp: number;
  bstiLicense: string;
  bstiStatus: 'Verified' | 'Suspended' | 'Under Audit';
  manufacturer: string;
  lastUpdated: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: UserRole;
  action: string;
  targetType: 'AUTH' | 'CASE' | 'COMPLAINT' | 'SOS' | 'USER' | 'JURISDICTION' | 'AI';
  targetId: string;
  details: string;
  timestamp: string;
}

export type RiskLevel = 'Low' | 'Medium' | 'High' | 'Critical';

export interface CrimeIntelReport {
  id: string;
  districtId: string;
  thanaId: string;
  thanaName: string;
  weather: string;
  dayOfWeek: string;
  date: string;
  timeSlot: string;
  probabilityScore: number;
  riskLevel: RiskLevel;
  riskFactors: string[];
  patrolRecommendations: string[];
  intelligenceReport: string;
  historicalCount: number;
  generatedAt: string;
}

export interface PrefillCrimePayload {
  target: 'CRIME';
  type?: CrimeReportType;
  category?: CrimeCategory;
  title?: string;
  description?: string;
  districtId?: string;
  thanaId?: string;
  landmark?: string;
}

export interface PrefillComplaintPayload {
  target: 'COMPLAINT';
  shopName?: string;
  shopAddress?: string;
  districtId?: string;
  productName?: string;
  barcode?: string;
  bstiLicense?: string;
  registeredMrp?: number;
  sellingPrice?: number;
  description?: string;
}

export type PrefillPayload = PrefillCrimePayload | PrefillComplaintPayload;

export interface SentinelPrimeMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  matchedRecord?: {
    kind: 'CASE' | 'COMPLAINT' | 'SOS';
    id: string;
    title: string;
    status: string;
    assignedOfficer: string;
    latestUpdate?: string;
  };
  prefillAction?: PrefillPayload;
}

export interface BootstrapPayload {
  user: User;
  districts: District[];
  thanas: Thana[];
  bstiProducts: BstiProduct[];
  cases: CrimeCase[];
  complaints: ConsumerComplaint[];
  sosAlerts: SosAlert[];
  users?: User[];
  auditLogs?: AuditLog[];
  intelReports?: CrimeIntelReport[];
  oauthProviders: {
    google: boolean;
    facebook: boolean;
    x: boolean;
  };
}
