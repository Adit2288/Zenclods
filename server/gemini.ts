import { GoogleGenAI } from '@google/genai';
import type {
  ConsumerComplaint,
  CrimeCase,
  CrimeIntelReport,
  District,
  PrefillPayload,
  RiskLevel,
  SosAlert,
  Thana,
} from '../src/shared/types.ts';
import { computeHistoricalCrimeSummary } from '../src/shared/logic.ts';

const MODEL = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Please check Settings > Secrets in AI Studio.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export async function generateCrimeIntelligenceReport(params: {
  district: District;
  thana: Thana;
  weather: string;
  dayOfWeek: string;
  date: string;
  timeSlot: string;
  cases: CrimeCase[];
}): Promise<Omit<CrimeIntelReport, 'id' | 'generatedAt'>> {
  const ai = getGeminiClient();
  const history = computeHistoricalCrimeSummary(params.cases, params.thana.id);

  const prompt = [
    `Analyze crime probability for ${params.thana.name} (${params.district.name} District, Bangladesh).`,
    `Conditions: Weather="${params.weather}", Day="${params.dayOfWeek}", Date="${params.date}", Time="${params.timeSlot}".`,
    `Historical Zenclods records for this Thana: totalCases=${history.totalCases}, unresolved=${history.unresolvedCount}, categoryBreakdown=${JSON.stringify(history.byCategory)}.`,
    `Recent incidents: ${history.recentTitles.length > 0 ? history.recentTitles.join('; ') : 'None recorded yet in this Thana'}.`,
    `Provide a calibrated probabilityScore (0-100), riskLevel (Low, Medium, High, Critical), 3-4 concrete riskFactors, 2-4 actionable Bangladesh Police patrolRecommendations, and a concise 3-4 sentence intelligenceReport tailored to local urban conditions in Bangladesh.`,
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: MODEL,
    input: prompt,
    system_instruction:
      'You are the Zenclods National Crime Intelligence Analyst for Bangladesh Police. Produce strictly factual, operational, concise JSON assessments based on the supplied historical records and environmental factors.',
    store: false,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          probabilityScore: { type: 'integer', description: 'Estimated crime probability from 0 to 100.' },
          riskLevel: {
            type: 'string',
            enum: ['Low', 'Medium', 'High', 'Critical'],
          },
          riskFactors: {
            type: 'array',
            items: { type: 'string' },
          },
          patrolRecommendations: {
            type: 'array',
            items: { type: 'string' },
          },
          intelligenceReport: { type: 'string' },
        },
        required: [
          'probabilityScore',
          'riskLevel',
          'riskFactors',
          'patrolRecommendations',
          'intelligenceReport',
        ],
      },
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Gemini API returned an empty crime intelligence response.');
  }

  const parsed = JSON.parse(rawText) as {
    probabilityScore: number;
    riskLevel: RiskLevel;
    riskFactors: string[];
    patrolRecommendations: string[];
    intelligenceReport: string;
  };

  return {
    districtId: params.district.id,
    thanaId: params.thana.id,
    thanaName: params.thana.name,
    weather: params.weather,
    dayOfWeek: params.dayOfWeek,
    date: params.date,
    timeSlot: params.timeSlot,
    probabilityScore: Math.min(100, Math.max(0, Math.round(parsed.probabilityScore))),
    riskLevel: parsed.riskLevel,
    riskFactors: Array.isArray(parsed.riskFactors) ? parsed.riskFactors.slice(0, 5) : [],
    patrolRecommendations: Array.isArray(parsed.patrolRecommendations)
      ? parsed.patrolRecommendations.slice(0, 5)
      : [],
    intelligenceReport: parsed.intelligenceReport || '',
    historicalCount: history.totalCases,
  };
}

export interface SentinelPrimeResult {
  reply: string;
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

export async function runSentinelPrimeAssistant(params: {
  message: string;
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
  cases: CrimeCase[];
  complaints: ConsumerComplaint[];
  sosAlerts: SosAlert[];
  districts: District[];
  thanas: Thana[];
}): Promise<SentinelPrimeResult> {
  // Deterministic live Case / Complaint / SOS ID lookup from authenticated user's visible state
  const idMatch = params.message.toUpperCase().match(/SX-(CR|GD|DN|SOS)(?:-\d{4})?-\d{4}/);
  let matchedRecord: SentinelPrimeResult['matchedRecord'];

  if (idMatch) {
    const id = idMatch[0];
    const foundCase = params.cases.find((c) => c.id.toUpperCase() === id);
    if (foundCase) {
      matchedRecord = {
        kind: 'CASE',
        id: foundCase.id,
        title: foundCase.title,
        status: foundCase.status,
        assignedOfficer: `${foundCase.assignedOfficerName} (${foundCase.policeStationName})`,
        latestUpdate: foundCase.updates[foundCase.updates.length - 1]?.message,
      };
    } else {
      const foundComplaint = params.complaints.find((c) => c.id.toUpperCase() === id);
      if (foundComplaint) {
        matchedRecord = {
          kind: 'COMPLAINT',
          id: foundComplaint.id,
          title: `${foundComplaint.productName} at ${foundComplaint.shopName}`,
          status: `${foundComplaint.status} · Reward: ${foundComplaint.rewardStatus}`,
          assignedOfficer: `${foundComplaint.assignedOfficerName} (${foundComplaint.districtName} DNCRP)`,
          latestUpdate:
            foundComplaint.enforcementAction ||
            foundComplaint.updates[foundComplaint.updates.length - 1]?.message,
        };
      } else {
        const foundSos = params.sosAlerts.find((s) => s.id.toUpperCase() === id);
        if (foundSos) {
          matchedRecord = {
            kind: 'SOS',
            id: foundSos.id,
            title: `Emergency SOS at ${foundSos.landmark}`,
            status: foundSos.status,
            assignedOfficer: foundSos.respondingOfficerName || foundSos.thanaName,
          };
        }
      }
    }
  }

  const ai = getGeminiClient();

  const districtsRef = params.districts.map((d) => `${d.id}:${d.name}`).join(', ');
  const thanasRef = params.thanas
    .map((t) => `${t.id}:${t.name}(${t.districtId})`)
    .join(', ');

  const recentRecordsContext = [
    `User's visible Crime/GD cases: ${params.cases.slice(0, 8).map((c) => `${c.id} [${c.status}] ${c.title}`).join(' | ') || 'None'}`,
    `User's visible DNCRP complaints: ${params.complaints.slice(0, 8).map((c) => `${c.id} [${c.status}] ${c.productName} at ${c.shopName} (MRP ${c.registeredMrp}, Paid ${c.sellingPrice})`).join(' | ') || 'None'}`,
    matchedRecord ? `Direct ID Lookup Match: ${JSON.stringify(matchedRecord)}` : 'No specific tracking ID queried.',
  ].join('\n');

  const conversationSnippet = params.history
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'Citizen' : 'Sentinel Prime'}: ${m.text}`)
    .join('\n');

  const fullPrompt = [
    `Available Districts: ${districtsRef}`,
    `Available Thanas: ${thanasRef}`,
    recentRecordsContext,
    conversationSnippet ? `Recent conversation:\n${conversationSnippet}` : '',
    `Latest Citizen Message: ${params.message}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const interaction = await ai.interactions.create({
    model: MODEL,
    input: fullPrompt,
    system_instruction: `You are Sentinel Prime, the official AI Citizen Assistant of Zenclods Bangladesh.
Help citizens with:
1. Bangladeshi civic and legal guidance (General Diary / GD under CrPC, FIR / Crime Reporting, National Emergency 999, Consumer Rights Protection Act 2009 Section 40 overpricing penalties & 25% citizen reward rule, BSTI Act 2018 MRP rules).
2. Live Case/Complaint ID status lookup using the provided context.
3. Smart Form Prefill extraction: If the citizen describes a real crime/GD incident (e.g. phone snatched, lost NID, theft, scam) OR a consumer overpricing/shop complaint (e.g. shop charged more than MRP for oil/rice/milk), set prefillTarget to "CRIME" or "COMPLAINT" and fill the relevant structured fields (matching valid districtId and thanaId from the Available list whenever mentioned). Otherwise set prefillTarget to "NONE".
Keep replies crisp, clear, helpful, and under 140 words.`,
    store: false,
    generation_config: { thinking_level: 'low' },
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          reply: { type: 'string' },
          prefillTarget: { type: 'string', enum: ['NONE', 'CRIME', 'COMPLAINT'] },
          crimePrefill: {
            type: 'object',
            properties: {
              type: { type: 'string', enum: ['CRIME', 'GD'] },
              category: { type: 'string' },
              title: { type: 'string' },
              description: { type: 'string' },
              districtId: { type: 'string' },
              thanaId: { type: 'string' },
              landmark: { type: 'string' },
            },
          },
          complaintPrefill: {
            type: 'object',
            properties: {
              shopName: { type: 'string' },
              shopAddress: { type: 'string' },
              districtId: { type: 'string' },
              productName: { type: 'string' },
              registeredMrp: { type: 'number' },
              sellingPrice: { type: 'number' },
              description: { type: 'string' },
            },
          },
        },
        required: ['reply', 'prefillTarget'],
      },
    },
  });

  const rawText = interaction.output_text?.trim();
  if (!rawText) {
    throw new Error('Gemini API returned an empty Sentinel Prime response.');
  }

  const parsed = JSON.parse(rawText) as {
    reply: string;
    prefillTarget: 'NONE' | 'CRIME' | 'COMPLAINT';
    crimePrefill?: Record<string, unknown>;
    complaintPrefill?: Record<string, unknown>;
  };

  let prefillAction: PrefillPayload | undefined;
  if (parsed.prefillTarget === 'CRIME' && parsed.crimePrefill) {
    prefillAction = {
      target: 'CRIME',
      type: parsed.crimePrefill.type === 'GD' ? 'GD' : 'CRIME',
      category:
        typeof parsed.crimePrefill.category === 'string'
          ? (parsed.crimePrefill.category as any)
          : undefined,
      title: typeof parsed.crimePrefill.title === 'string' ? parsed.crimePrefill.title : undefined,
      description:
        typeof parsed.crimePrefill.description === 'string'
          ? parsed.crimePrefill.description
          : undefined,
      districtId:
        typeof parsed.crimePrefill.districtId === 'string'
          ? parsed.crimePrefill.districtId
          : undefined,
      thanaId:
        typeof parsed.crimePrefill.thanaId === 'string' ? parsed.crimePrefill.thanaId : undefined,
      landmark:
        typeof parsed.crimePrefill.landmark === 'string'
          ? parsed.crimePrefill.landmark
          : undefined,
    };
  } else if (parsed.prefillTarget === 'COMPLAINT' && parsed.complaintPrefill) {
    prefillAction = {
      target: 'COMPLAINT',
      shopName:
        typeof parsed.complaintPrefill.shopName === 'string'
          ? parsed.complaintPrefill.shopName
          : undefined,
      shopAddress:
        typeof parsed.complaintPrefill.shopAddress === 'string'
          ? parsed.complaintPrefill.shopAddress
          : undefined,
      districtId:
        typeof parsed.complaintPrefill.districtId === 'string'
          ? parsed.complaintPrefill.districtId
          : undefined,
      productName:
        typeof parsed.complaintPrefill.productName === 'string'
          ? parsed.complaintPrefill.productName
          : undefined,
      registeredMrp:
        typeof parsed.complaintPrefill.registeredMrp === 'number'
          ? parsed.complaintPrefill.registeredMrp
          : undefined,
      sellingPrice:
        typeof parsed.complaintPrefill.sellingPrice === 'number'
          ? parsed.complaintPrefill.sellingPrice
          : undefined,
      description:
        typeof parsed.complaintPrefill.description === 'string'
          ? parsed.complaintPrefill.description
          : undefined,
    };
  }

  return {
    reply: parsed.reply,
    matchedRecord,
    prefillAction,
  };
}
