import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowLeft, ArrowRight, Check, FileUp, MapPin, ShieldAlert, Trash2 } from 'lucide-react';
import { api } from '../lib/api';
import { calculateOverpricing, findNearestThana } from '../shared/logic';
import type {
  BstiProduct,
  ConsumerComplaint,
  CrimeCase,
  CrimeCategory,
  CrimeReportType,
  District,
  EvidenceItem,
  PrefillComplaintPayload,
  PrefillCrimePayload,
  Thana,
} from '../shared/types';
import { CrimeHeatmap } from './CrimeHeatmap';

const CRIME_CATEGORIES: CrimeCategory[] = [
  'Snatching / Mugging',
  'Burglary / Theft',
  'Cybercrime / Fraud',
  'Assault / Harassment',
  'Lost Document / Phone (GD)',
  'Extortion / Threat',
  'Traffic / Hit & Run',
  'Suspicious Activity',
];

function readFileAsEvidence(file: File): Promise<EvidenceItem> {
  return new Promise((resolve, reject) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
    if (!allowed.includes(file.type)) {
      reject(new Error('Only PNG, JPEG, WEBP images or PDF receipts are supported.'));
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      reject(new Error('File size must be under 2 MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      resolve({
        id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        mimeType: file.type,
        size: file.size,
        dataUrl: String(reader.result),
        uploadedAt: new Date().toISOString(),
      });
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

function StepProgress({
  current,
  labels,
}: {
  current: number;
  labels: string[];
}) {
  return (
    <div className="mb-6">
      <div className="flex items-center justify-between text-xs text-[#8A8A8A]">
        <span className="font-mono text-white tabular-nums">
          Step {current} of {labels.length}
        </span>
        <span className="truncate font-medium text-[#D4D4D4]">{labels[current - 1]}</span>
      </div>
      <div className="mt-2.5 grid grid-cols-5 gap-1.5">
        {labels.map((label, idx) => {
          const stepNum = idx + 1;
          const active = stepNum <= current;
          return (
            <div
              key={label}
              className={`h-1 rounded-full transition-colors duration-200 ${
                active ? 'bg-white' : 'bg-[#222222]'
              }`}
            />
          );
        })}
      </div>
    </div>
  );
}

// --- 5-STEP CRIME REPORT & GD WIZARD ---

interface CrimeWizardProps {
  districts: District[];
  thanas: Thana[];
  prefill?: PrefillCrimePayload | null;
  onSubmitted: (newCase: CrimeCase) => void;
  onClearPrefill?: () => void;
}

export function CrimeReportWizard({
  districts,
  thanas,
  prefill,
  onSubmitted,
  onClearPrefill,
}: CrimeWizardProps) {
  const [step, setStep] = useState(1);
  const [type, setType] = useState<CrimeReportType>('CRIME');
  const [category, setCategory] = useState<CrimeCategory>('Snatching / Mugging');
  const [districtId, setDistrictId] = useState(districts[0]?.id ?? 'dist-dhaka');
  const [thanaId, setThanaId] = useState(thanas[0]?.id ?? 'th-gulshan');
  const [landmark, setLandmark] = useState('');
  const [pinCoords, setPinCoords] = useState<{ lat: number; lng: number }>({
    lat: thanas[0]?.lat ?? 23.7925,
    lng: thanas[0]?.lng ?? 90.4078,
  });
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [incidentDate, setIncidentDate] = useState(new Date().toISOString().slice(0, 10));
  const [incidentTime, setIncidentTime] = useState('20:30');
  const [evidence, setEvidence] = useState<EvidenceItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submittedCase, setSubmittedCase] = useState<CrimeCase | null>(null);

  useEffect(() => {
    if (!prefill) return;
    setSubmittedCase(null);
    setStep(1);
    if (prefill.type) setType(prefill.type);
    if (prefill.category && CRIME_CATEGORIES.includes(prefill.category)) {
      setCategory(prefill.category);
    }
    if (prefill.districtId && districts.some((d) => d.id === prefill.districtId)) {
      setDistrictId(prefill.districtId);
    }
    if (prefill.thanaId && thanas.some((t) => t.id === prefill.thanaId)) {
      const t = thanas.find((item) => item.id === prefill.thanaId)!;
      setThanaId(t.id);
      setDistrictId(t.districtId);
      setPinCoords({ lat: t.lat, lng: t.lng });
    }
    if (prefill.landmark) setLandmark(prefill.landmark);
    if (prefill.title) setTitle(prefill.title);
    if (prefill.description) setDescription(prefill.description);
    onClearPrefill?.();
  }, [prefill]);

  const districtThanas = useMemo(
    () => thanas.filter((t) => t.districtId === districtId),
    [thanas, districtId],
  );

  const selectedThana = useMemo(
    () => thanas.find((t) => t.id === thanaId) ?? districtThanas[0] ?? thanas[0],
    [thanas, thanaId, districtThanas],
  );

  const handleDistrictChange = (newDistId: string) => {
    setDistrictId(newDistId);
    const first = thanas.find((t) => t.districtId === newDistId);
    if (first) {
      setThanaId(first.id);
      setPinCoords({ lat: first.lat, lng: first.lng });
    }
  };

  const handleThanaChange = (newThanaId: string) => {
    setThanaId(newThanaId);
    const found = thanas.find((t) => t.id === newThanaId);
    if (found) {
      setPinCoords({ lat: found.lat, lng: found.lng });
    }
  };

  const handleMapPinSelect = (lat: number, lng: number) => {
    setPinCoords({ lat, lng });
    const nearest = findNearestThana(lat, lng, thanas);
    if (nearest) {
      setThanaId(nearest.thana.id);
      setDistrictId(nearest.thana.districtId);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const item = await readFileAsEvidence(file);
      setEvidence((prev) => [...prev.slice(0, 3), item]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid evidence file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleNext = () => {
    setError(null);
    if (step === 2 && !landmark.trim()) {
      setError('Please enter a nearby street, intersection, or landmark.');
      return;
    }
    if (step === 3) {
      if (title.trim().length < 4) {
        setError('Incident headline must be at least 4 characters.');
        return;
      }
      if (description.trim().length < 10) {
        setError('Please provide at least 10 characters describing what happened.');
        return;
      }
    }
    setStep((s) => Math.min(5, s + 1));
  };

  const handleSubmit = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.createCase({
        type,
        category,
        title,
        description,
        districtId,
        thanaId: selectedThana?.id,
        landmark,
        lat: pinCoords.lat,
        lng: pinCoords.lng,
        incidentDate,
        incidentTime,
        evidence,
      });
      setSubmittedCase(res.case);
      onSubmitted(res.case);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetWizard = () => {
    setSubmittedCase(null);
    setStep(1);
    setTitle('');
    setDescription('');
    setLandmark('');
    setEvidence([]);
  };

  if (submittedCase) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl border border-[#262626] bg-[#0A0A0A] p-6 sm:p-8"
      >
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-black">
          <Check className="h-5 w-5 stroke-[2.5]" />
        </div>
        <h3 className="mt-4 text-xl font-bold text-white">
          {submittedCase.type === 'GD' ? 'General Diary Logged' : 'Crime Report Filed'}
        </h3>
        <p className="mt-1 text-sm text-[#A3A3A3]">
          Your filing has been automatically routed to {submittedCase.policeStationName} and
          assigned to {submittedCase.assignedOfficerName}.
        </p>

        <div className="mt-6 grid grid-cols-1 gap-4 border-y border-[#1F1F1F] py-5 sm:grid-cols-3">
          <div>
            <p className="text-xs text-[#737373]">Tracking Case ID</p>
            <p className="mt-1 font-mono text-base font-semibold text-white">{submittedCase.id}</p>
          </div>
          <div>
            <p className="text-xs text-[#737373]">Police Station</p>
            <p className="mt-1 text-sm font-medium text-white">{submittedCase.policeStationName}</p>
          </div>
          <div>
            <p className="text-xs text-[#737373]">Assigned Officer</p>
            <p className="mt-1 text-sm font-medium text-white">
              {submittedCase.assignedOfficerName}
            </p>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={resetWizard}
            className="rounded-lg bg-white px-4 py-2.5 text-xs font-semibold text-black hover:bg-[#E5E5E5]"
          >
            File Another Report
          </button>
        </div>
      </motion.div>
    );
  }

  return (
    <div className="rounded-2xl border border-[#1F1F1F] bg-[#0A0A0A] p-5 sm:p-7">
      <StepProgress
        current={step}
        labels={[
          'Category & Filing Type',
          'Location & Auto Police Station',
          'Incident Details & Time',
          'Evidence Upload',
          'Review & Submit',
        ]}
      />

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-white/40 bg-[#141414] px-4 py-3 text-xs text-white"
        >
          {error}
        </div>
      )}

      <AnimatePresence mode="wait">
        {step === 1 && (
          <motion.div
            key="crime-s1"
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -14 }}
            transition={{ duration: 0.2 }}
            className="space-y-5"
          >
            <div>
              <p className="text-xs font-medium text-[#D4D4D4]">Select Filing Type</p>
              <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {(
                  [
                    {
                      id: 'CRIME',
                      title: 'Crime Report (FIR Intake)',
                      desc: 'Snatching, theft, fraud, assault, extortion, or active offenses.',
                    },
                    {
                      id: 'GD',
                      title: 'General Diary (GD)',
                      desc: 'Lost NID, passport, smartphone, safety threat log, or civic record.',
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setType(opt.id)}
                    className={`rounded-xl border p-4 text-left transition-colors ${
                      type === opt.id
                        ? 'border-white bg-white text-black'
                        : 'border-[#262626] bg-black text-white hover:border-[#525252]'
                    }`}
                  >
                    <span className="block text-sm font-semibold">{opt.title}</span>
                    <span
                      className={`mt-1 block text-xs ${
                        type === opt.id ? 'text-[#262626]' : 'text-[#8A8A8A]'
                      }`}
                    >
                      {opt.desc}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="crime-category" className="block text-xs font-medium text-[#D4D4D4]">
                Incident Category
              </label>
              <select
                id="crime-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as CrimeCategory)}
                className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white focus:border-white focus:outline-none"
              >
                {CRIME_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </motion.div>
        )}

        {step === 2 && (
          <motion.div
            key="crime-s2"
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -14 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="crime-district" className="block text-xs font-medium text-[#D4D4D4]">
                  District
                </label>
                <select
                  id="crime-district"
                  value={districtId}
                  onChange={(e) => handleDistrictChange(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white focus:border-white focus:outline-none"
                >
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="crime-thana" className="block text-xs font-medium text-[#D4D4D4]">
                  Thana / Police Station
                </label>
                <select
                  id="crime-thana"
                  value={thanaId}
                  onChange={(e) => handleThanaChange(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white focus:border-white focus:outline-none"
                >
                  {districtThanas.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label htmlFor="crime-landmark" className="block text-xs font-medium text-[#D4D4D4]">
                Exact Landmark / Road Address
              </label>
              <input
                id="crime-landmark"
                type="text"
                value={landmark}
                onChange={(e) => setLandmark(e.target.value)}
                placeholder="e.g., Gulshan-2 Circle, near Road 71 bus stop"
                className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
              />
            </div>

            {selectedThana && (
              <div className="flex items-start gap-3 rounded-xl border border-[#262626] bg-black p-3.5 text-xs">
                <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-white" />
                <div>
                  <p className="font-semibold text-white">
                    Auto-Identified Station: {selectedThana.name} ({selectedThana.stationCode})
                  </p>
                  <p className="mt-0.5 text-[#8A8A8A]">
                    {selectedThana.address} · Duty Officer Phone {selectedThana.dutyPhone}
                  </p>
                </div>
              </div>
            )}

            <div>
              <p className="mb-2 text-xs text-[#8A8A8A]">
                Tap the map to pin the incident location (automatically detects nearest Thana):
              </p>
              <CrimeHeatmap
                cases={[]}
                center={[pinCoords.lat, pinCoords.lng]}
                zoom={13}
                heightClass="h-[220px]"
                showRiskZones={false}
                interactivePin={{
                  lat: pinCoords.lat,
                  lng: pinCoords.lng,
                  onSelect: handleMapPinSelect,
                }}
              />
            </div>
          </motion.div>
        )}

        {step === 3 && (
          <motion.div
            key="crime-s3"
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -14 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            <div>
              <label htmlFor="crime-title" className="block text-xs font-medium text-[#D4D4D4]">
                Incident Title
              </label>
              <input
                id="crime-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Concise summary of the incident"
                className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="crime-date" className="block text-xs font-medium text-[#D4D4D4]">
                  Incident Date
                </label>
                <input
                  id="crime-date"
                  type="date"
                  value={incidentDate}
                  onChange={(e) => setIncidentDate(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 font-mono text-sm text-white focus:border-white focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="crime-time" className="block text-xs font-medium text-[#D4D4D4]">
                  Approximate Time
                </label>
                <input
                  id="crime-time"
                  type="time"
                  value={incidentTime}
                  onChange={(e) => setIncidentTime(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 font-mono text-sm text-white focus:border-white focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label htmlFor="crime-desc" className="block text-xs font-medium text-[#D4D4D4]">
                Detailed Statement
              </label>
              <textarea
                id="crime-desc"
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe suspect descriptions, vehicle registration, stolen items, or GD document numbers..."
                className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
              />
            </div>
          </motion.div>
        )}

        {step === 4 && (
          <motion.div
            key="crime-s4"
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -14 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            <div>
              <p className="text-sm font-semibold text-white">Attach Evidence (Optional)</p>
              <p className="mt-1 text-xs text-[#8A8A8A]">
                Upload photos, CCTV stills, screenshots, or PDF documents (max 2 MB per file).
              </p>
            </div>

            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#333333] bg-black px-6 py-8 text-center transition-colors hover:border-white">
              <FileUp className="h-6 w-6 text-white" />
              <span className="mt-2 text-xs font-medium text-white">
                Click to select image or PDF evidence
              </span>
              <span className="mt-1 text-[11px] text-[#737373]">PNG, JPG, WEBP, or PDF</span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>

            {evidence.length > 0 && (
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {evidence.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#262626] bg-black p-3"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      {ev.mimeType.startsWith('image/') ? (
                        <img
                          src={ev.dataUrl}
                          alt={ev.name}
                          className="h-10 w-10 rounded-md object-cover grayscale"
                        />
                      ) : (
                        <div className="flex h-10 w-10 items-center justify-center rounded-md border border-[#262626] font-mono text-[10px] text-white">
                          PDF
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-white">{ev.name}</p>
                        <p className="font-mono text-[11px] text-[#737373]">
                          {Math.round(ev.size / 1024)} KB
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setEvidence((prev) => prev.filter((item) => item.id !== ev.id))}
                      aria-label={`Remove ${ev.name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-[#737373] hover:text-white"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}

        {step === 5 && (
          <motion.div
            key="crime-s5"
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -14 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            <h3 className="text-base font-semibold text-white">Review Filing Before Submission</h3>
            <dl className="divide-y divide-[#1F1F1F] rounded-xl border border-[#262626] bg-black text-xs">
              <div className="grid grid-cols-3 gap-2 px-4 py-3">
                <dt className="text-[#737373]">Type &amp; Category</dt>
                <dd className="col-span-2 font-medium text-white">
                  {type} · {category}
                </dd>
              </div>
              <div className="grid grid-cols-3 gap-2 px-4 py-3">
                <dt className="text-[#737373]">Jurisdiction</dt>
                <dd className="col-span-2 font-medium text-white">
                  {selectedThana?.name} · {landmark}
                </dd>
              </div>
              <div className="grid grid-cols-3 gap-2 px-4 py-3">
                <dt className="text-[#737373]">Incident Time</dt>
                <dd className="col-span-2 font-mono text-white">
                  {incidentDate} · {incidentTime}
                </dd>
              </div>
              <div className="grid grid-cols-3 gap-2 px-4 py-3">
                <dt className="text-[#737373]">Headline</dt>
                <dd className="col-span-2 font-medium text-white">{title}</dd>
              </div>
              <div className="grid grid-cols-3 gap-2 px-4 py-3">
                <dt className="text-[#737373]">Statement</dt>
                <dd className="col-span-2 text-[#D4D4D4]">{description}</dd>
              </div>
              <div className="grid grid-cols-3 gap-2 px-4 py-3">
                <dt className="text-[#737373]">Attachments</dt>
                <dd className="col-span-2 font-mono text-white">{evidence.length} file(s)</dd>
              </div>
            </dl>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Wizard Navigation Bar */}
      <div className="mt-7 flex items-center justify-between border-t border-[#1F1F1F] pt-5">
        <button
          type="button"
          onClick={() => {
            setError(null);
            setStep((s) => Math.max(1, s - 1));
          }}
          disabled={step === 1}
          className="inline-flex items-center gap-2 rounded-lg border border-[#262626] px-4 py-2.5 text-xs font-medium text-white transition-colors hover:border-white disabled:opacity-35"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>

        {step < 5 ? (
          <button
            type="button"
            onClick={handleNext}
            className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs font-semibold text-black transition-transform active:scale-95 hover:bg-[#E5E5E5]"
          >
            Continue
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs font-semibold text-black transition-transform active:scale-95 hover:bg-[#E5E5E5] disabled:opacity-50"
          >
            {submitting ? 'Filing Report...' : 'Submit Report & Generate Case ID'}
          </button>
        )}
      </div>
    </div>
  );
}

// --- 5-STEP DNCRP CONSUMER COMPLAINT WIZARD ---

interface ComplaintWizardProps {
  districts: District[];
  bstiProducts: BstiProduct[];
  prefill?: PrefillComplaintPayload | null;
  onSubmitted: (complaint: ConsumerComplaint) => void;
  onClearPrefill?: () => void;
}

export function ConsumerComplaintWizard({
  districts,
  bstiProducts,
  prefill,
  onSubmitted,
  onClearPrefill,
}: ComplaintWizardProps) {
  const [step, setStep] = useState(1);
  const [shopName, setShopName] = useState('');
  const [shopAddress, setShopAddress] = useState('');
  const [districtId, setDistrictId] = useState(districts[0]?.id ?? 'dist-dhaka');
  const [productName, setProductName] = useState('');
  const [barcode, setBarcode] = useState('');
  const [bstiLicense, setBstiLicense] = useState('');
  const [registeredMrp, setRegisteredMrp] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [description, setDescription] = useState('');
  const [evidence, setEvidence] = useState<EvidenceItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<ConsumerComplaint | null>(null);

  useEffect(() => {
    if (!prefill) return;
    setSubmitted(null);
    setStep(1);
    if (prefill.shopName) setShopName(prefill.shopName);
    if (prefill.shopAddress) setShopAddress(prefill.shopAddress);
    if (prefill.districtId && districts.some((d) => d.id === prefill.districtId)) {
      setDistrictId(prefill.districtId);
    }
    if (prefill.productName) setProductName(prefill.productName);
    if (prefill.barcode) setBarcode(prefill.barcode);
    if (prefill.bstiLicense) setBstiLicense(prefill.bstiLicense);
    if (prefill.registeredMrp !== undefined) setRegisteredMrp(String(prefill.registeredMrp));
    if (prefill.sellingPrice !== undefined) setSellingPrice(String(prefill.sellingPrice));
    if (prefill.description) setDescription(prefill.description);
    onClearPrefill?.();
  }, [prefill]);

  const overpricing = useMemo(
    () => calculateOverpricing(Number(registeredMrp), Number(sellingPrice)),
    [registeredMrp, sellingPrice],
  );

  const selectedDistrict = districts.find((d) => d.id === districtId) ?? districts[0];

  const handleSelectBstiPreset = (bc: string) => {
    const product = bstiProducts.find((p) => p.barcode === bc);
    if (!product) return;
    setBarcode(product.barcode);
    setProductName(product.name);
    setBstiLicense(product.bstiLicense);
    setRegisteredMrp(String(product.registeredMrp));
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const item = await readFileAsEvidence(file);
      setEvidence((prev) => [...prev.slice(0, 3), item]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid receipt file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleNext = () => {
    setError(null);
    if (step === 1 && shopName.trim().length < 2) {
      setError('Please enter the merchant or shop name.');
      return;
    }
    if (step === 2) {
      if (productName.trim().length < 2) {
        setError('Please enter or select the product name.');
        return;
      }
      if (!Number.isFinite(Number(registeredMrp)) || Number(registeredMrp) <= 0) {
        setError('Registered MRP must be greater than 0 BDT.');
        return;
      }
      if (!Number.isFinite(Number(sellingPrice)) || Number(sellingPrice) <= 0) {
        setError('Selling price must be greater than 0 BDT.');
        return;
      }
    }
    if (step === 3 && description.trim().length < 10) {
      setError('Please describe the consumer rights violation (at least 10 characters).');
      return;
    }
    setStep((s) => Math.min(5, s + 1));
  };

  const handleSubmit = async () => {
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.createComplaint({
        shopName,
        shopAddress,
        districtId,
        productName,
        barcode,
        bstiLicense,
        registeredMrp: Number(registeredMrp),
        sellingPrice: Number(sellingPrice),
        description,
        evidence,
      });
      setSubmitted(res.complaint);
      onSubmitted(res.complaint);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit complaint.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl border border-[#262626] bg-[#0A0A0A] p-6 sm:p-8"
      >
        <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white text-black">
          <Check className="h-5 w-5 stroke-[2.5]" />
        </div>
        <h3 className="mt-4 text-xl font-bold text-white">DNCRP Complaint Registered</h3>
        <p className="mt-1 text-sm text-[#A3A3A3]">
          Automatically assigned to {submitted.assignedOfficerName} ({submitted.districtName}{' '}
          District DNCRP). Under Section 76 of CRPA 2009, verified complaints qualify for a 25%
          citizen reward from imposed fines.
        </p>

        <div className="mt-6 grid grid-cols-1 gap-4 border-y border-[#1F1F1F] py-5 sm:grid-cols-3">
          <div>
            <p className="text-xs text-[#737373]">Complaint ID</p>
            <p className="mt-1 font-mono text-base font-semibold text-white">{submitted.id}</p>
          </div>
          <div>
            <p className="text-xs text-[#737373]">Overcharge Logged</p>
            <p className="mt-1 font-mono text-sm font-semibold text-white tabular-nums">
              +BDT {submitted.overchargeAmount} ({submitted.overchargePercent}%)
            </p>
          </div>
          <div>
            <p className="text-xs text-[#737373]">Reward Status</p>
            <p className="mt-1 text-sm font-medium text-white">{submitted.rewardStatus}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setSubmitted(null);
            setStep(1);
            setShopName('');
            setShopAddress('');
            setProductName('');
            setBarcode('');
            setRegisteredMrp('');
            setSellingPrice('');
            setDescription('');
            setEvidence([]);
          }}
          className="mt-6 rounded-lg bg-white px-4 py-2.5 text-xs font-semibold text-black hover:bg-[#E5E5E5]"
        >
          Submit Another Complaint
        </button>
      </motion.div>
    );
  }

  return (
    <div className="rounded-2xl border border-[#1F1F1F] bg-[#0A0A0A] p-5 sm:p-7">
      <StepProgress
        current={step}
        labels={[
          'Shop & District Routing',
          'Product & MRP Comparison',
          'Violation Details',
          'Receipt & Evidence',
          'Review & Submit',
        ]}
      />

      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-white/40 bg-[#141414] px-4 py-3 text-xs text-white"
        >
          {error}
        </div>
      )}

      <AnimatePresence mode="wait">
        {step === 1 && (
          <motion.div
            key="dncrp-s1"
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -14 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            <div>
              <label htmlFor="dncrp-shop" className="block text-xs font-medium text-[#D4D4D4]">
                Shop / Merchant Name
              </label>
              <input
                id="dncrp-shop"
                type="text"
                value={shopName}
                onChange={(e) => setShopName(e.target.value)}
                placeholder="e.g., Mayer Doa Departmental Store"
                className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="dncrp-district" className="block text-xs font-medium text-[#D4D4D4]">
                  District (Auto-Assigns DNCRP Office)
                </label>
                <select
                  id="dncrp-district"
                  value={districtId}
                  onChange={(e) => setDistrictId(e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white focus:border-white focus:outline-none"
                >
                  {districts.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.division})
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="dncrp-address" className="block text-xs font-medium text-[#D4D4D4]">
                  Market / Street Address
                </label>
                <input
                  id="dncrp-address"
                  type="text"
                  value={shopAddress}
                  onChange={(e) => setShopAddress(e.target.value)}
                  placeholder="e.g., Karwan Bazar Stall 19, Dhaka"
                  className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
                />
              </div>
            </div>

            {selectedDistrict && (
              <p className="rounded-xl border border-[#262626] bg-black px-4 py-3 text-xs text-[#A3A3A3]">
                Jurisdiction Desk: <strong className="text-white">{selectedDistrict.name} District DNCRP</strong> · Hotline{' '}
                <span className="font-mono text-white">{selectedDistrict.dncrpHotline}</span>
              </p>
            )}
          </motion.div>
        )}

        {step === 2 && (
          <motion.div
            key="dncrp-s2"
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -14 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            <div>
              <label htmlFor="dncrp-preset" className="block text-xs font-medium text-[#D4D4D4]">
                Quick Fill from BSTI Product Registry (Optional)
              </label>
              <select
                id="dncrp-preset"
                value={barcode}
                onChange={(e) => handleSelectBstiPreset(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white focus:border-white focus:outline-none"
              >
                <option value="">-- Select BSTI Registered Product --</option>
                {bstiProducts.map((p) => (
                  <option key={p.barcode} value={p.barcode}>
                    {p.name} — MRP BDT {p.registeredMrp} ({p.barcode})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="dncrp-product" className="block text-xs font-medium text-[#D4D4D4]">
                Product Name
              </label>
              <input
                id="dncrp-product"
                type="text"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="e.g., Fresh Fortified Soyabean Oil (1 Litre)"
                className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="dncrp-mrp" className="block text-xs font-medium text-[#D4D4D4]">
                  Registered MRP (BDT)
                </label>
                <input
                  id="dncrp-mrp"
                  type="number"
                  min="1"
                  step="0.5"
                  value={registeredMrp}
                  onChange={(e) => setRegisteredMrp(e.target.value)}
                  placeholder="168"
                  className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 font-mono text-sm text-white focus:border-white focus:outline-none"
                />
              </div>
              <div>
                <label htmlFor="dncrp-selling" className="block text-xs font-medium text-[#D4D4D4]">
                  Price Charged by Shop (BDT)
                </label>
                <input
                  id="dncrp-selling"
                  type="number"
                  min="1"
                  step="0.5"
                  value={sellingPrice}
                  onChange={(e) => setSellingPrice(e.target.value)}
                  placeholder="205"
                  className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 font-mono text-sm text-white focus:border-white focus:outline-none"
                />
              </div>
            </div>

            {Number(registeredMrp) > 0 && Number(sellingPrice) > 0 && (
              <div
                className={`rounded-xl border p-4 ${
                  overpricing.isOverpriced
                    ? 'border-white bg-white text-black'
                    : 'border-[#262626] bg-black text-white'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-xs font-bold">
                    <ShieldAlert className="h-4 w-4" />
                    {overpricing.isOverpriced
                      ? `Overpricing Detected · ${overpricing.severity}`
                      : 'Within Registered MRP'}
                  </span>
                  <span className="font-mono text-sm font-bold tabular-nums">
                    {overpricing.isOverpriced
                      ? `+BDT ${overpricing.differenceBdt} (+${overpricing.percentAboveMrp}%)`
                      : 'BDT 0 Delta'}
                  </span>
                </div>
              </div>
            )}
          </motion.div>
        )}

        {step === 3 && (
          <motion.div
            key="dncrp-s3"
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -14 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            <div>
              <label htmlFor="dncrp-desc" className="block text-xs font-medium text-[#D4D4D4]">
                Complaint Statement
              </label>
              <textarea
                id="dncrp-desc"
                rows={5}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Explain what occurred (e.g., merchant scratched off printed MRP, refused cash memo, sold expired or overpriced item)..."
                className="mt-1.5 w-full rounded-lg border border-[#262626] bg-black px-3.5 py-2.5 text-sm text-white placeholder-[#525252] focus:border-white focus:outline-none"
              />
            </div>
          </motion.div>
        )}

        {step === 4 && (
          <motion.div
            key="dncrp-s4"
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -14 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            <div>
              <p className="text-sm font-semibold text-white">Upload Cash Memo / Price Label Photo</p>
              <p className="mt-1 text-xs text-[#8A8A8A]">
                Receipts and MRP label photographs accelerate DNCRP enforcement and reward approval.
              </p>
            </div>
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-[#333333] bg-black px-6 py-8 text-center transition-colors hover:border-white">
              <FileUp className="h-6 w-6 text-white" />
              <span className="mt-2 text-xs font-medium text-white">
                Click to attach receipt image or PDF
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                onChange={handleFileChange}
                className="sr-only"
              />
            </label>
            {evidence.length > 0 && (
              <div className="space-y-2">
                {evidence.map((ev) => (
                  <div
                    key={ev.id}
                    className="flex items-center justify-between rounded-xl border border-[#262626] bg-black px-3.5 py-2.5 text-xs"
                  >
                    <span className="truncate text-white">{ev.name}</span>
                    <button
                      type="button"
                      onClick={() => setEvidence((p) => p.filter((x) => x.id !== ev.id))}
                      aria-label={`Remove ${ev.name}`}
                      className="text-[#737373] hover:text-white"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </motion.div>
        )}

        {step === 5 && (
          <motion.div
            key="dncrp-s5"
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: -14 }}
            transition={{ duration: 0.2 }}
            className="space-y-4"
          >
            <h3 className="text-base font-semibold text-white">Confirm DNCRP Filing</h3>
            <dl className="divide-y divide-[#1F1F1F] rounded-xl border border-[#262626] bg-black text-xs">
              <div className="grid grid-cols-3 gap-2 px-4 py-3">
                <dt className="text-[#737373]">Merchant</dt>
                <dd className="col-span-2 font-medium text-white">
                  {shopName} · {selectedDistrict?.name}
                </dd>
              </div>
              <div className="grid grid-cols-3 gap-2 px-4 py-3">
                <dt className="text-[#737373]">Product</dt>
                <dd className="col-span-2 font-medium text-white">
                  {productName} {barcode ? `(${barcode})` : ''}
                </dd>
              </div>
              <div className="grid grid-cols-3 gap-2 px-4 py-3">
                <dt className="text-[#737373]">Pricing</dt>
                <dd className="col-span-2 font-mono text-white tabular-nums">
                  MRP BDT {registeredMrp} vs Charged BDT {sellingPrice}{' '}
                  {overpricing.isOverpriced
                    ? `(+BDT ${overpricing.differenceBdt} / +${overpricing.percentAboveMrp}%)`
                    : ''}
                </dd>
              </div>
              <div className="grid grid-cols-3 gap-2 px-4 py-3">
                <dt className="text-[#737373]">Statement</dt>
                <dd className="col-span-2 text-[#D4D4D4]">{description}</dd>
              </div>
              <div className="grid grid-cols-3 gap-2 px-4 py-3">
                <dt className="text-[#737373]">Receipts</dt>
                <dd className="col-span-2 font-mono text-white">{evidence.length} file(s)</dd>
              </div>
            </dl>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="mt-7 flex items-center justify-between border-t border-[#1F1F1F] pt-5">
        <button
          type="button"
          onClick={() => {
            setError(null);
            setStep((s) => Math.max(1, s - 1));
          }}
          disabled={step === 1}
          className="inline-flex items-center gap-2 rounded-lg border border-[#262626] px-4 py-2.5 text-xs font-medium text-white hover:border-white disabled:opacity-35"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back
        </button>

        {step < 5 ? (
          <button
            type="button"
            onClick={handleNext}
            className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs font-semibold text-black hover:bg-[#E5E5E5]"
          >
            Continue
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="button"
            disabled={submitting}
            onClick={handleSubmit}
            className="inline-flex items-center gap-2 rounded-lg bg-white px-5 py-2.5 text-xs font-semibold text-black hover:bg-[#E5E5E5] disabled:opacity-50"
          >
            {submitting ? 'Submitting...' : 'Submit DNCRP Complaint'}
          </button>
        )}
      </div>
    </div>
  );
}
