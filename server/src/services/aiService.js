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

// Uploaded documents become Claude content blocks: PDFs and images are passed
// natively; text files are inlined; other binaries are referenced by name only.
function documentBlocks(documents = []) {
  const blocks = [];
  for (const doc of documents) {
    if (doc.content_base64 && doc.mime_type === "application/pdf") {
      blocks.push({
        type: "document",
        source: { type: "base64", media_type: "application/pdf", data: doc.content_base64 },
        title: doc.filename,
      });
    } else if (doc.content_base64 && /^image\/(png|jpeg|gif|webp)$/.test(doc.mime_type || "")) {
      blocks.push({
        type: "image",
        source: { type: "base64", media_type: doc.mime_type, data: doc.content_base64 },
      });
    } else if (doc.content) {
      blocks.push({
        type: "text",
        text: `Uploaded document "${doc.filename}"${doc.note ? ` (note: ${doc.note})` : ""}:\n${doc.content.slice(0, 8000)}`,
      });
    } else {
      blocks.push({
        type: "text",
        text: `Uploaded document "${doc.filename}" (${doc.mime_type || "unknown type"}) — content not readable as text.`,
      });
    }
  }
  return blocks;
}

function intakeContext(intake) {
  if (!intake) return "No pre-visit intake submitted.";
  return [
    intake.symptoms ? `- Current symptoms (patient-reported): ${intake.symptoms}` : null,
    intake.symptom_duration ? `- Symptom duration: ${intake.symptom_duration}` : null,
    intake.medication_changes ? `- Recent medication changes: ${intake.medication_changes}` : null,
    intake.history_text ? `- History note from patient: ${intake.history_text}` : null,
    intake.summary ? `- AI intake summary:\n${intake.summary}` : null,
  ].filter(Boolean).join("\n") || "Intake submitted with no details.";
}

async function callClaude(system, content) {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 16000,
    thinking: { type: "adaptive" },
    system,
    messages: [{ role: "user", content }],
  });
  if (response.stop_reason === "refusal") {
    throw new Error("The AI declined to generate this content.");
  }
  return response.content
    .filter((block) => block.type === "text")
    .map((block) => block.text)
    .join("\n");
}

export async function generateClinicalBrief(patient, visit, pastVisits, intake = null, documents = []) {
  if (client) {
    const userText = `Today's visit — scheduled: ${visit.scheduled_at}, reason: ${visit.reason || "not stated"}.

Patient record:
${patientContext(patient, pastVisits)}

Pre-visit intake:
${intakeContext(intake)}

Generate the pre-consultation clinical brief. Incorporate anything relevant from the uploaded documents below.`;
    return callClaude(CLINICAL_BRIEF_SYSTEM, [
      { type: "text", text: userText },
      ...documentBlocks(documents),
    ]);
  }
  return mockClinicalBrief(patient, visit, pastVisits, intake, documents);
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

export async function generateIntakeSummary(patient, intake, documents = []) {
  if (client) {
    const userText = `Patient: ${patient.name}

Patient record context:
- Conditions: ${JSON.stringify(patient.conditions || [])}
- Allergies: ${JSON.stringify(patient.allergies || [])}
- Medications: ${JSON.stringify(patient.medications || [])}

Pre-visit intake (patient-reported):
${intakeContext(intake)}

Summarize the intake and the uploaded documents below into a concise doctor-facing one-page brief in Markdown with sections: ## Summary, ## Key Findings, ## Follow-Up Questions.`;
    return callClaude(
      `You are CareBrief, a clinical assistant. Summarize prior medical documents and patient-reported history for a doctor in a concise, factual Markdown format. Only use information provided; never invent findings.`,
      [{ type: "text", text: userText }, ...documentBlocks(documents)]
    );
  }
  return mockIntakeSummary(patient, intake, documents);
}

// ---------------------------------------------------------------------------
// Mock generators — used when no ANTHROPIC_API_KEY is configured.
// ---------------------------------------------------------------------------

function mockClinicalBrief(patient, visit, pastVisits = [], intake = null, documents = []) {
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

**Pre-visit intake:**
${intake ? intakeContext(intake) : "- No pre-visit intake submitted"}
${documents.length ? `\n**Uploaded documents:** ${documents.map((d) => d.filename).join(", ")}` : ""}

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

function mockIntakeSummary(patient, intake = null, documents = []) {
  const docs = documents.length ? documents.map((doc) => `- ${doc.filename}${doc.note ? ` — ${doc.note}` : ""}`).join("\n") : "- No documents uploaded";
  return `> *Mock intake summary — set ANTHROPIC_API_KEY to enable Claude-generated briefs.*

## Summary
Patient ${patient.name} has shared prior medical information for review before the consultation.

## Key Findings
${intake?.symptoms ? `- Current symptoms: ${intake.symptoms}` : "- No symptoms reported"}
${intake?.symptom_duration ? `- Duration: ${intake.symptom_duration}` : ""}
${intake?.medication_changes ? `- Medication changes: ${intake.medication_changes}` : ""}
${intake?.history_text ? `- Patient note: ${intake.history_text}` : "- No history note provided"}
${docs}

## Follow-Up Questions
- Are there urgent issues that need same-day attention?
- Should the doctor request additional tests or specialist review?`;
}
