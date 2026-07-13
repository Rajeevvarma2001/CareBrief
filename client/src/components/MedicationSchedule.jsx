const SLOTS = ["Morning", "Afternoon", "Evening", "Night"];

// Map a free-text frequency ("twice daily", "every evening", "500mg three
// times daily") onto time-of-day slots for the visual schedule.
function slotsFor(frequency = "") {
  const f = frequency.toLowerCase();
  const slots = new Set();
  if (/morning/.test(f)) slots.add("Morning");
  if (/afternoon|noon|midday/.test(f)) slots.add("Afternoon");
  if (/evening/.test(f)) slots.add("Evening");
  if (/night|bedtime/.test(f)) slots.add("Night");
  if (!slots.size) {
    if (/four times|4 times|qid/.test(f)) SLOTS.forEach((s) => slots.add(s));
    else if (/three times|3 times|tid/.test(f)) ["Morning", "Afternoon", "Night"].forEach((s) => slots.add(s));
    else if (/twice|two times|2 times|bid/.test(f)) ["Morning", "Night"].forEach((s) => slots.add(s));
    else if (/as needed|prn/.test(f)) slots.add("as-needed");
    else slots.add("Morning");
  }
  return slots;
}

export default function MedicationSchedule({ prescriptions = [] }) {
  if (!prescriptions.length) return null;
  return (
    <div className="med-schedule">
      <h3>Medication schedule at a glance</h3>
      <div className="med-grid" style={{ gridTemplateColumns: `minmax(120px, 1.4fr) repeat(${SLOTS.length}, 1fr)` }}>
        <div className="med-grid-head">Medication</div>
        {SLOTS.map((s) => (
          <div key={s} className="med-grid-head">{s === "Morning" ? "🌅" : s === "Afternoon" ? "☀️" : s === "Evening" ? "🌆" : "🌙"} {s}</div>
        ))}
        {prescriptions.map((p, i) => {
          const slots = slotsFor(p.frequency);
          const asNeeded = slots.has("as-needed");
          return [
            <div key={`${i}-name`} className="med-grid-name">
              <strong>{p.name}</strong>
              <span className="muted">{asNeeded ? "Take as needed" : p.frequency}</span>
            </div>,
            ...SLOTS.map((s) => (
              <div key={`${i}-${s}`} className={`med-grid-cell ${slots.has(s) ? "dose" : ""}`}>
                {slots.has(s) ? "💊" : asNeeded ? "·" : ""}
              </div>
            )),
          ];
        })}
      </div>
      <p className="muted">A visual guide only — always follow the exact instructions from your doctor.</p>
    </div>
  );
}
