import test from 'node:test';
import assert from 'node:assert/strict';
import {
  autoAssignDncrpOfficer,
  autoAssignPoliceOfficer,
  buildCsvDocument,
  calculateOverpricing,
  computeHistoricalCrimeSummary,
  findNearestThana,
  generateTrackingId,
  validateBangladeshNid,
} from './logic';
import type { CrimeCase, Thana, User } from './types';

test('validateBangladeshNid accepts valid 10, 13, and 17 digit NIDs', () => {
  assert.equal(validateBangladeshNid('1995269104').valid, true);
  assert.equal(validateBangladeshNid('1995-269-104').normalized, '1995269104');
  assert.equal(validateBangladeshNid('2691048573921').valid, true);
  assert.equal(validateBangladeshNid('19962691048573921').valid, true);
});

test('validateBangladeshNid rejects invalid length, non-digits, and bad birth years', () => {
  assert.equal(validateBangladeshNid('12345').valid, false);
  assert.equal(validateBangladeshNid('199526910A').valid, false);
  assert.equal(validateBangladeshNid('20992691048573921').valid, false);
});

test('calculateOverpricing computes delta, percentage, and severity tiers', () => {
  const compliant = calculateOverpricing(175, 175);
  assert.equal(compliant.isOverpriced, false);
  assert.equal(compliant.severity, 'Compliant');

  const moderate = calculateOverpricing(200, 215);
  assert.equal(moderate.isOverpriced, true);
  assert.equal(moderate.differenceBdt, 15);
  assert.equal(moderate.percentAboveMrp, 7.5);
  assert.equal(moderate.severity, 'Moderate Overcharge');

  const severe = calculateOverpricing(100, 120);
  assert.equal(severe.severity, 'Severe Overcharge');

  const critical = calculateOverpricing(100, 140);
  assert.equal(critical.severity, 'Critical Profiteering');
});

test('findNearestThana selects closest police station via Haversine distance', () => {
  const thanas: Thana[] = [
    {
      id: 'th-gulshan',
      name: 'Gulshan Thana',
      districtId: 'dist-dhaka',
      stationCode: 'DMP-GUL',
      address: 'Road 71, Gulshan-2, Dhaka',
      lat: 23.7925,
      lng: 90.4078,
      dutyPhone: '01320-041101',
    },
    {
      id: 'th-dhanmondi',
      name: 'Dhanmondi Thana',
      districtId: 'dist-dhaka',
      stationCode: 'DMP-DHN',
      address: 'Road 6, Dhanmondi, Dhaka',
      lat: 23.7461,
      lng: 90.3742,
      dutyPhone: '01320-041102',
    },
  ];

  const nearGulshan = findNearestThana(23.791, 90.412, thanas);
  assert.equal(nearGulshan?.thana.id, 'th-gulshan');

  const nearDhanmondi = findNearestThana(23.742, 90.372, thanas);
  assert.equal(nearDhanmondi?.thana.id, 'th-dhanmondi');
});

test('autoAssignPoliceOfficer and autoAssignDncrpOfficer match jurisdiction', () => {
  const users: User[] = [
    {
      id: 'u-p1',
      name: 'Inspector Rafiq',
      email: 'rafiq@sentinelx.gov.bd',
      role: 'POLICE',
      provider: 'LOCAL',
      districtId: 'dist-dhaka',
      thanaId: 'th-gulshan',
      createdAt: '2026-01-01T00:00:00Z',
    },
    {
      id: 'u-d1',
      name: 'AD Farhana',
      email: 'farhana@sentinelx.gov.bd',
      role: 'DNCRP',
      provider: 'LOCAL',
      districtId: 'dist-dhaka',
      createdAt: '2026-01-01T00:00:00Z',
    },
  ];
  assert.equal(autoAssignPoliceOfficer('th-gulshan', users)?.id, 'u-p1');
  assert.equal(autoAssignDncrpOfficer('dist-dhaka', users)?.id, 'u-d1');
});

test('generateTrackingId formats IDs deterministically', () => {
  assert.equal(generateTrackingId('CR', 7, 2026), 'SX-CR-2026-0007');
  assert.equal(generateTrackingId('GD', 42, 2026), 'SX-GD-2026-0042');
  assert.equal(generateTrackingId('DN', 105, 2026), 'SX-DN-2026-0105');
  assert.equal(generateTrackingId('SOS', 3), 'SX-SOS-0003');
});

test('buildCsvDocument escapes quotes, commas, and spreadsheet formulas', () => {
  const csv = buildCsvDocument(
    ['ID', 'Title', 'Formula'],
    [['SX-CR-2026-0001', 'Theft at "Circle 2", Gulshan', '=SUM(A1:A5)']],
  );
  assert.equal(
    csv,
    'ID,Title,Formula\r\nSX-CR-2026-0001,"Theft at ""Circle 2"", Gulshan",\'=SUM(A1:A5)',
  );
});

test('computeHistoricalCrimeSummary aggregates counts by thana and category', () => {
  const cases: CrimeCase[] = [
    {
      id: 'SX-CR-2026-0001',
      type: 'CRIME',
      category: 'Snatching / Mugging',
      title: 'Phone snatched near Gulshan 1',
      description: 'Details',
      districtId: 'dist-dhaka',
      thanaId: 'th-gulshan',
      policeStationName: 'Gulshan Thana',
      landmark: 'Gulshan 1 Circle',
      lat: 23.78,
      lng: 90.41,
      incidentDate: '2026-12-01',
      incidentTime: '21:30',
      citizenId: 'u-1',
      citizenName: 'Tanvir',
      assignedOfficerId: 'u-p1',
      assignedOfficerName: 'Inspector Rafiq',
      status: 'Under Investigation',
      evidence: [],
      updates: [],
      createdAt: '2026-12-01T15:30:00Z',
      updatedAt: '2026-12-01T16:00:00Z',
    },
    {
      id: 'SX-GD-2026-0002',
      type: 'GD',
      category: 'Lost Document / Phone (GD)',
      title: 'Lost Passport',
      description: 'Details',
      districtId: 'dist-dhaka',
      thanaId: 'th-dhanmondi',
      policeStationName: 'Dhanmondi Thana',
      landmark: 'Satmasjid Road',
      lat: 23.74,
      lng: 90.37,
      incidentDate: '2026-12-02',
      incidentTime: '14:00',
      citizenId: 'u-1',
      citizenName: 'Tanvir',
      assignedOfficerId: 'u-p2',
      assignedOfficerName: 'SI Mahmud',
      status: 'Resolved',
      evidence: [],
      updates: [],
      createdAt: '2026-12-02T14:00:00Z',
      updatedAt: '2026-12-02T14:00:00Z',
    },
  ];

  const summary = computeHistoricalCrimeSummary(cases, 'th-gulshan');
  assert.equal(summary.totalCases, 1);
  assert.equal(summary.unresolvedCount, 1);
  assert.equal(summary.byCategory['Snatching / Mugging'], 1);
});
