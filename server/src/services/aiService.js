import Anthropic from "@anthropic-ai/sdk";

// Claude powers both CareBrief moments. When ANTHROPIC_API_KEY is not set,
// deterministic mock briefs are generated so the app runs out of the box.
const MODEL = process.env.ANTHROPIC_MODEL || "claude-opus-4-8";
const hasApiKey = Boolean(process.env.ANTHROPIC_API_KEY);
const client = hasApiKey ? new Anthropic() : null;

export const aiProvider = hasApiKey ? `anthropic:${MODEL}` : "mock";

const CLINICAL_BRIEF_SYSTEM = `You are CareBrief, a clinical pre-consultation assistant used by doctors in a hospital.
Given a patient's record and the reason for today's visit, produce a one-page clinical brief in Markdown that a doctor can scan in under a minute.

Structure it exactly as:
## Patient Snapshot
## Relevant Medical History
## Current Medications
## Allergies
## Key Risks & Flags
## Suggested Focus for Today's Visit

Rules:
- Everything important, nothing unnecessary. Be concise and factual.
- Only use information present in the record; never invent history, lab values, or diagnoses.
- Highlight drug-allergy or drug-condition interactions worth noticing under Key Risks & Flags.
- You support the doctor; you do not diagnose or prescribe.`;

const PATIENT_SUMMARY_SYSTEM = `You are CareBrief, a patient communication assistant.
After a consultation, translate the doctor's diagnosis and plan into language anyone can understand (about an 8th-grade reading level). Produce Markdown structured exactly as:

## What We Found
## Why Your Medications Were Prescribed
## Your Medication Schedule
## Follow-Up Instructions
## When to Seek Help

Rules:
- Warm, reassuring, plain English. No medical jargon without a simple explanation in parentheses.
- Present the medication schedule as a Markdown table with columns: Medication, When to Take, With Food?, Why.
- Only use information from the visit record; never add medications or instructions the doctor didn't give.
- Remind the patient to contact their care team with questions. Do not give new medical advice.`;

function patientContext(patient, pastVisits = []) {
  return JSON.stringify(
    {
      name: patient.name,
      dob: patient.dob,
      sex: patient.sex,
      allergies: patient.allergies,
      conditions: patient.conditions,
      medications: patient.medications,
      history: patient.history,
      past_visits: pastVisits.map((v) => ({
        date: v.scheduled_at,
        reason: v.reason,
        diagnosis: v.diagnosis,
        notes: v.doctor_notes,
      })),
    },
    null,
    2
  );
}

async function callClaude(system, userText) {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 16000,
    thinking: { type: "adaptive" },
    system,
    messages: [{ role: "user", content: userText }],
  });
  if (response.stop_reason === "refusal") {
    throw new Error("The AI declined to generate this content.");
  }
  return response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}

export async function generateClinicalBrief(patient, visit, pastVisits) {
  if (client) {
    const userText = `Today's visit — scheduled: ${visit.scheduled_at}, reason: ${visit.reason || "not stated"}.

Patient record:
${patientContext(patient, pastVisits)}

Generate the pre-consultation clinical brief.`;
    return callClaude(CLINICAL_BRIEF_SYSTEM, userText);
  }
  return mockClinicalBrief(patient, visit, pastVisits);
}

export async function generatePatientSummary(patient, visit) {
  if (client) {
    const userText = `Visit record:
- Reason for visit: ${visit.reason || "not stated"}
- Doctor's diagnosis: ${visit.diagnosis || "not recorded"}
- Doctor's notes: ${visit.doctor_notes || "none"}
- Prescriptions: ${JSON.stringify(visit.prescriptions)}
- Follow-up: ${visit.follow_up || "none specified"}

Patient: ${patient.name}, known allergies: ${JSON.stringify(patient.allergies)}.

Generate the patient-friendly visit summary.`;
    return callClaude(PATIENT_SUMMARY_SYSTEM, userText);
  }
  return mockPatientSummary(patient, visit);
}

// ---------------------------------------------------------------------------
// Mock generators — used when no ANTHROPIC_API_KEY is configured.
// ---------------------------------------------------------------------------

function mockClinicalBrief(patient, visit, pastVisits = []) {
  const meds = patient.medications.length
    ? patient.medications.map((m) => `- ${m.name} ${m.dose || ""} ${m.frequency || ""}`.trim()).join("\n")
    : "- No current medications on record";
  const past = pastVisits.length
    ? pastVisits
        .slice(0, 5)
        .map((v) => `- ${(v.scheduled_at || "").slice(0, 10)}: ${v.reason || "visit"}${v.diagnosis ? ` — ${v.diagnosis}` : ""}`)
        .join("\n")
    : "- No previous visits on record";
  return `> *Mock brief — set ANTHROPIC_API_KEY to enable Claude-generated briefs.*

## Patient Snapshot
**${patient.name}** — DOB ${patient.dob || "unknown"}, ${patient.sex || "sex not recorded"}. Visit reason: **${visit.reason || "not stated"}**.

## Relevant Medical History
${patient.conditions.length ? patient.conditions.map((c) => `- ${c}`).join("\n") : "- No chronic conditions on record"}
${patient.history ? `\n${patient.history}` : ""}

**Previous visits:**
${past}

## Current Medications
${meds}

## Allergies
${patient.allergies.length ? patient.allergies.map((a) => `- ⚠️ ${a}`).join("\n") : "- No known allergies"}

## Key Risks & Flags
- Review medication list against today's presenting complaint.
${patient.allergies.length ? `- Confirm allergy list before any new prescription (${patient.allergies.join(", ")}).` : "- None flagged from available data."}

## Suggested Focus for Today's Visit
- Address the stated reason for the visit: ${visit.reason || "not stated"}.
- Reconcile the medication list with the patient.`;
}

function mockPatientSummary(patient, visit) {
  const medRows = (visit.prescriptions || [])
    .map((p) => `| ${p.name} | ${p.frequency || "as directed"} | ${p.withFood ? "Yes" : "No"} | ${p.purpose || "as prescribed by your doctor"} |`)
    .join("\n");
  return `> *Mock summary — set ANTHROPIC_API_KEY to enable Claude-generated summaries.*

## What We Found
Your doctor diagnosed: **${visit.diagnosis || "see your doctor's notes"}**.

${visit.doctor_notes ? visit.doctor_notes : ""}

## Why Your Medications Were Prescribed
${(visit.prescriptions || []).length ? (visit.prescriptions || []).map((p) => `- **${p.name}**: ${p.purpose || "prescribed to help treat your condition"}.`).join("\n") : "No new medications were prescribed at this visit."}

## Your Medication Schedule
${medRows ? `| Medication | When to Take | With Food? | Why |\n|---|---|---|---|\n${medRows}` : "No medication schedule for this visit."}

## Follow-Up Instructions
${visit.follow_up || "No specific follow-up was scheduled. Contact the clinic if your symptoms change."}

## When to Seek Help
If your symptoms get worse, you have a reaction to a medication, or you feel something isn't right, contact your care team right away.`;
}
