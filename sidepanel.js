'use strict';

const SLOTS = [
  { id: "gynecological",      label: "1 · Gynecological history / Historique gynécologique" },
  { id: "medical_history",    label: "2 · Medical history / Antécédents médicaux" },
  { id: "medication_symptom", label: "3 · Medications & Symptom Mgmt / Gestion des médicaments" },
  { id: "womens_symptoms",    label: "4 · Women's health symptoms / Symptômes féminins" },
  { id: "lifestyle",          label: "5 · Lifestyle & habits / Mode de vie" },
];

const QUESTIONNAIRE_LABELS = {
  gynecological:      { en: "Gynecological history",       fr: "Historique gynécologique" },
  medical_history:    { en: "Medical history",              fr: "Antécédents médicaux" },
  medication_symptom: { en: "Medication & Symptom Mgmt",   fr: "Gestion des médicaments" },
  womens_symptoms:    { en: "Women's health symptoms",      fr: "Symptômes de santé féminine" },
  lifestyle:          { en: "Lifestyle & habits",           fr: "Mode de vie" },
  hw_medical:         { en: "Healthy Weight — Medical",     fr: "Poids santé — Médicaments & symptômes" },
  hw_lifestyle:       { en: "Healthy Weight — Lifestyle",   fr: "Poids santé — Mode de vie" },
  hw_bmi:             { en: "Healthy Weight — Measurements",fr: "Poids santé — Taille/poids/IMC" },
};

const SECTION_META = [
  { key: "active_problems",     label: "Active Problems" },
  { key: "medical_history",     label: "Medical History" },
  { key: "surgical_history",    label: "Surgical History" },
  { key: "psychiatric_history", label: "Psychiatric History" },
  { key: "obstetrical_history", label: "Obstetrical History" },
  { key: "family_history",      label: "Family History" },
  { key: "social_habits",       label: "Social Habits" },
  { key: "active_medications",  label: "Active Medications" },
];

const SYSTEM_PROMPT = `You are a medical data transcription assistant. Extract and organize patient data from Coral health questionnaires into MYLE KARDEX sections. Preserve the original language of the questionnaire exactly (French stays French, English stays English).

SECTION MAPPING:

ACTIVE PROBLEMS — ONLY from Women Health Symptoms questionnaire:
- First entry always: diagnosis="Echelle des symptomes", description="0=Pas du tout\n1=Un peu\n2=Moderement\n3=Souvent\n4=Extremement" (or English equivalent if questionnaire is English)
- Then one entry per symptom category that has at least one non-zero response
- diagnosis = category name (e.g. Vasomoteurs, Neurologiques, Cardiovasculaires, Perturbations du sommeil, Sante gynecologique et sexuelle, Urinaires, Gastro-intestinaux, Musculosquelettiques, Cutanes et capillaires, Emotionnels et psychologiques, Impact sur la vie)
- description = each symptom on its own line: "Symptom name - Response X/4" (skip Pas du tout/Not at all)

MEDICAL HISTORY — from Antecedents medicaux, all True/positive conditions only (exclude surgical/family/obstetrical sections)

SURGICAL HISTORY — from Antecedents chirurgicaux, include procedure name, year, details

OBSTETRICAL HISTORY — from Historique gynecologique AND reproductive section of Antecedents medicaux:
- One entry for menstrual status and cycle details
- One entry for SPM/PMS symptoms if present
- One entry for pregnancy/delivery history
- GTPALS: extract G (total pregnancies), T (term deliveries), P (premature), A (abortions/miscarriages), L (living children), S (stillbirths)

FAMILY HISTORY — from Antecedents familiaux:
- member: MUST be exactly one of: Mother, Father, Daughter, Son, Sister, Brother, Cousin, Maternal Grandfather, Maternal Grandmother, Maternal Sibling, Paternal Grandfather, Paternal Grandmother, Paternal Sibling, Other
- Map French to English: Mere/Maman=Mother, Pere/Papa=Father, Frere=Brother, Soeur=Sister, Fille=Daughter, Fils=Son
- condition: MUST be a standard ICD-10 searchable English medical term (sleep apnea, obesity, hysterectomy, hormone replacement therapy) — never vague terms
- description: any additional context

SOCIAL HABITS — from TWO sources, one entry per category:
Source 1 - Gestion des symptomes / Medications questionnaire (alternative treatments + new approaches sections):
  - habit="Traitements alternatifs", detail=what tried + symptoms targeted + what effective + rating
  - habit="Nouvelles approches", detail=openness + interests + support needs
Source 2 - Mode de vie et habitudes, in this order:
  - habit="Echelles mode de vie", detail="Echelle sante: 1-Tres mediocre; 2-Mediocre; 3-Correcte; 4-Bonne; 5-Excellente | Echelle sommeil: 1-Tres faible; 2-Faible; 3-Moyenne; 4-Bonne; 5-Excellente" (or English if questionnaire is English)
  - habit="Sante generale", detail=health rating + fatigue frequency
  - habit="Sommeil", detail=hours + quality rating + schedule + how rested
  - habit="Bien-etre mental", detail=mental health rating + mood swings + stress + concentration + social support
  - habit="Activite physique", detail=frequency + duration + types + satisfaction
  - habit="Nutrition", detail=diet type + meals/day + fruits/veg + water + hunger awareness + satisfaction
  - habit="Substances", detail=caffeine + alcohol + tobacco
- habit field: NEVER empty, always the category label above
- detail field: all the values/answers for that category

ACTIVE MEDICATIONS — from Medications questionnaire, supplements and medications sections only:
- name, dosage, frequency, route, instructions (include duration if mentioned)

Return ONLY valid JSON, no markdown, no explanation:
{"language":"fr","checklist":{"gynecological":true,"medical_history":true,"medication_symptom":true,"womens_symptoms":true,"lifestyle":true},"formatted_text":"full formatted text","myle_data":{"active_problems":[{"diagnosis":"string","description":"string"}],"medical_history":[{"diagnosis":"string","description":"string"}],"surgical_history":[{"diagnosis":"string","description":"string"}],"psychiatric_history":[],"obstetrical_history":[{"diagnosis":"string","description":"string"}],"obstetrical_gtpalss":{"G":null,"T":null,"P":null,"A":null,"L":null,"S":null},"family_history":[{"member":"Mother|Father|Daughter|Son|Sister|Brother|Cousin|Maternal Grandfather|Maternal Grandmother|Maternal Sibling|Paternal Grandfather|Paternal Grandmother|Paternal Sibling|Other","condition":"ICD10 searchable English term","description":"string"}],"social_habits":[{"habit":"category label never empty","detail":"string"}],"active_medications":[{"name":"string","dosage":"string","frequency":"string","route":"Oral","instructions":"string"}]}}`

let extractedData = null;
let fillAborted = false;

// ── INIT ──────────────────────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
  buildPasteSlots();
  loadSavedState();
  wireButtons();
});

// ── WIRE ALL BUTTONS VIA addEventListener ─────────────────────────────────────
function wireButtons() {
  document.getElementById("processBtn").addEventListener("click", processWithAI);
  document.getElementById("testModeBtn").addEventListener("click", loadTestData);
  document.getElementById("btnRepaste").addEventListener("click", () => goTo(0));
  document.getElementById("btnFill").addEventListener("click", startFill);
  document.getElementById("btnStop").addEventListener("click", async () => {
    fillAborted = true;
    await chrome.storage.local.set({ fillAborted: true });
    document.getElementById("btnStop").textContent = "⏹ Stopping...";
    document.getElementById("btnStop").disabled = true;
    appendLog("⏹ Stop requested — will stop after current entry...");
  });
  document.getElementById("btnStop").addEventListener("click", () => {
    fillAborted = true;
    document.getElementById("btnStop").textContent = "⏹ Stopping...";
    document.getElementById("btnStop").disabled = true;
    appendLog("⏹ Stop requested — finishing current entry then stopping...");
  });
  document.getElementById("doneBtn").addEventListener("click", resetAll);
  document.getElementById("apiKey").addEventListener("input", saveSlotState);
}

// ── BUILD PASTE SLOTS ─────────────────────────────────────────────────────────
function buildPasteSlots() {
  const container = document.getElementById("pasteSlots");
  container.innerHTML = "";

  SLOTS.forEach(slot => {
    const wrapper = document.createElement("div");
    wrapper.style.cssText = "border:1px solid #ddd;border-radius:6px;overflow:hidden;margin-bottom:7px;";

    const header = document.createElement("div");
    header.style.cssText = "display:flex;align-items:center;justify-content:space-between;padding:8px 11px;background:#f0f0f0;cursor:pointer;user-select:none;";

    const labelSpan = document.createElement("span");
    labelSpan.style.cssText = "font-size:11px;font-weight:600;color:#333;flex:1;";
    labelSpan.textContent = slot.label;

    const right = document.createElement("span");
    right.style.cssText = "display:flex;align-items:center;gap:8px;";

    const indicator = document.createElement("span");
    indicator.id = "ind_" + slot.id;
    indicator.style.cssText = "font-size:10px;padding:2px 7px;border-radius:8px;background:#e8e8e8;color:#888;font-weight:500;";
    indicator.textContent = "empty";

    const arrow = document.createElement("span");
    arrow.style.cssText = "font-size:10px;color:#999;width:10px;";
    arrow.textContent = "▶";

    right.appendChild(indicator);
    right.appendChild(arrow);
    header.appendChild(labelSpan);
    header.appendChild(right);

    const ta = document.createElement("textarea");
    ta.id = "txt_" + slot.id;
    ta.placeholder = "Paste questionnaire text here...";
    ta.style.cssText = "display:none;width:100%;height:120px;padding:9px 11px;font-size:11px;font-family:monospace;border:none;border-top:1px solid #ddd;background:#fff;color:#1a1a1a;resize:vertical;line-height:1.5;box-sizing:border-box;";

    // Toggle open/close
    header.addEventListener("click", () => {
      const isOpen = ta.style.display === "block";
      // Close all
      SLOTS.forEach(s => {
        const t = document.getElementById("txt_" + s.id);
        if (t) t.style.display = "none";
      });
      document.querySelectorAll("[data-arrow]").forEach(a => { a.textContent = "▶"; });

      if (!isOpen) {
        ta.style.display = "block";
        arrow.textContent = "▼";
        setTimeout(() => ta.focus(), 30);
      } else {
        arrow.textContent = "▶";
      }
    });

    arrow.dataset.arrow = "1";

    ta.addEventListener("input", () => {
      const val = ta.value.trim();
      indicator.textContent = val ? "✓ filled" : "empty";
      indicator.style.background = val ? "#d4edda" : "#e8e8e8";
      indicator.style.color = val ? "#1e7a4e" : "#888";
      saveSlotState();
    });

    wrapper.appendChild(header);
    wrapper.appendChild(ta);
    container.appendChild(wrapper);
  });
}

// ── PERSIST STATE ─────────────────────────────────────────────────────────────
function saveSlotState() {
  const state = {};
  SLOTS.forEach(s => { state["slot_" + s.id] = document.getElementById("txt_" + s.id)?.value || ""; });
  state.apiKey = document.getElementById("apiKey")?.value || "";
  chrome.storage.local.set(state);
}

function loadSavedState() {
  const keys = SLOTS.map(s => "slot_" + s.id).concat(["apiKey", "extractedData"]);
  chrome.storage.local.get(keys, result => {
    SLOTS.forEach(s => {
      const val = result["slot_" + s.id] || "";
      const ta = document.getElementById("txt_" + s.id);
      const ind = document.getElementById("ind_" + s.id);
      if (ta && val) {
        ta.value = val;
        if (ind) {
          ind.textContent = "✓ filled";
          ind.style.background = "#d4edda";
          ind.style.color = "#1e7a4e";
        }
      }
    });
    const apiInput = document.getElementById("apiKey");
    if (apiInput && result.apiKey) apiInput.value = result.apiKey;

    // Restore last processed data — skip re-running AI
    if (result.extractedData) {
      try {
        extractedData = JSON.parse(result.extractedData);
        renderChecklist(extractedData.checklist, extractedData.language);
        renderPreview(extractedData.formatted_text);
        renderProgressList(extractedData.myle_data);
        renderSectionToggles(extractedData.myle_data);
        // Show a banner so user knows data was restored
        setStatus("processStatus", "✓ Previous results restored — click Review to continue.", "success");
        // Add a "Go to Review" button
        const existing = document.getElementById("btnGoReview");
        if (!existing) {
          const btn = document.createElement("button");
          btn.id = "btnGoReview";
          btn.className = "btn btn-outline";
          btn.style.marginTop = "6px";
          btn.textContent = "→ Go to Review (last patient)";
          btn.addEventListener("click", () => goTo(1));
          document.getElementById("processBtn").insertAdjacentElement("afterend", btn);
        }
      } catch(e) {
        // Corrupt data — ignore
      }
    }
  });
}

// ── NAVIGATION ────────────────────────────────────────────────────────────────
function goTo(step) {
  for (let i = 0; i < 3; i++) {
    document.getElementById("pane" + i).classList.toggle("active", i === step);
    const tab = document.getElementById("tab" + i);
    tab.classList.toggle("active", i === step);
    tab.classList.toggle("done", i < step);
  }
  document.getElementById("headerBadge").textContent = "Step " + (step + 1) + " of 3";
}

// ── PROCESS WITH AI ───────────────────────────────────────────────────────────
function loadTestData() {
  extractedData = {
    language: "en",
    checklist: { gynecological: true, medical_history: true, medication_symptom: true, womens_symptoms: true, lifestyle: true },
    formatted_text: "TEST MODE - All sections populated with test data.",
    myle_data: {
      active_problems: [
        { diagnosis: "Echelle des symptomes", description: "0=Pas du tout\n1=Un peu\n2=Moderement\n3=Souvent\n4=Extremement" },
        { diagnosis: "Symptomes vasomoteurs", description: "Bouffees de chaleur - Moderement 2/4\nTranspiration nocturne - Un peu 1/4\nRougeur - Un peu 1/4" },
        { diagnosis: "Symptomes neurologiques", description: "Fatigue mentale - Souvent 3/4\nDifficulte a se concentrer - Moderement 2/4\nBrouillard mental - Moderement 2/4\nCephalees - Moderement 2/4" }
      ],
      medical_history: [
        { diagnosis: "Irritable bowel syndrome", description: "" }
      ],
      surgical_history: [
        { diagnosis: "Tonsillectomy", description: "1992" }
      ],
      psychiatric_history: [],
      obstetrical_history: [
        { diagnosis: "Peri-menopause", description: "Irregular cycles, occasional spotting" },
        { diagnosis: "Vaginal delivery", description: "2 pregnancies, 2 children, no complications" }
      ],
      obstetrical_gtpalss: { G: 2, T: 2, P: 0, A: 0, L: 2, S: 0 },
      family_history: [
        { member: "Father", condition: "sleep apnea", description: "" },
        { member: "Brother", condition: "obesity", description: "" }
      ],
      social_habits: [
        { habit: "Echelles mode de vie", detail: "Echelle sante: 1-Tres mediocre; 2-Mediocre; 3-Correcte; 4-Bonne; 5-Excellente | Echelle sommeil: 1-Tres faible; 2-Faible; 3-Moyenne; 4-Bonne; 5-Excellente" },
        { habit: "Auto-evaluation sante", detail: "Sante generale - Bonne 4/5 | Fatigue - Parfois" },
        { habit: "Sommeil", detail: "8-9h/nuit | Se sent parfois reposee | Qualite moyenne 3/5 | Horaire principalement constant" },
        { habit: "Bien-etre mental", detail: "Sante mentale - Bonne 4/5 | Sautes d'humeur occasionnelles | Stress occasionnel | Gestion par exercice | Concentration legerement pire qu'avant | Soutien emotionnel modere" },
        { habit: "Activite physique", detail: "Quotidienne, 30-60 min | Cardio et entrainement en force | Tres satisfaite | Aucune limitation" },
        { habit: "Nutrition", detail: "Aucun regime specifique | 3 repas/jour | Fruits et legumes 2-3x/jour | Eau 3-4L/jour | Quelque peu insatisfaite des habitudes" },
        { habit: "Substances", detail: "Cafeine: 1-2 tasses/jour | Alcool: hebdomadairement 1-2x/semaine | Tabac: jamais" },
        { habit: "Traitements alternatifs", detail: "Aucun traitement explore | Efficacite: faible" },
        { habit: "Nouvelles approches", detail: "Ouverte aux nouvelles approches | Interessee par changements alimentaires | Importance approches scientifiques: neutre" }
      ],
      active_medications: [
        { name: "magnesium", dosage: "130mg", frequency: "Avant le coucher", route: "Oral", instructions: "Diglycinate de magnesium, depuis 3-4 mois" }
      ]
    }
  };

  renderChecklist(extractedData.checklist, extractedData.language);
  renderPreview(extractedData.formatted_text);
  renderProgressList(extractedData.myle_data);
  renderSectionToggles(extractedData.myle_data);
  chrome.storage.local.set({ extractedData: JSON.stringify(extractedData) });
  goTo(1);
  setStatus("processStatus", "", "");
}

async function processWithAI() {
  // Collect slot texts
  const slots = {};
  let hasContent = false;
  SLOTS.forEach(s => {
    const val = document.getElementById("txt_" + s.id)?.value.trim() || "";
    slots[s.id] = val;
    if (val) hasContent = true;
  });

  if (!hasContent) {
    setStatus("processStatus", "Paste at least one questionnaire first.", "error");
    return;
  }

  saveSlotState();
  const btn = document.getElementById("processBtn");
  btn.disabled = true;

  // API key optional — only used for family history ICD normalization
  const apiKey = document.getElementById("apiKey").value.trim();
  const apiNote = apiKey ? "" : " (no API key — family history as raw text)";

  document.getElementById("processStatus").innerHTML =
    '<div class="spinner"></div><span class="status-text">Parsing questionnaires' + apiNote + '...</span>';

  try {
    extractedData = await parseQuestionnaires(slots, apiKey);
    chrome.storage.local.set({ extractedData: JSON.stringify(extractedData) });
    renderChecklist(extractedData.checklist, extractedData.language);
    renderPreview(extractedData.formatted_text);
    renderProgressList(extractedData.myle_data);
    renderSectionToggles(extractedData.myle_data);
    goTo(1);
    setStatus("processStatus", "", "");
  } catch (err) {
    setStatus("processStatus", "Error: " + err.message, "error");
    console.error("KARDEX parse error:", err);
  }

  btn.disabled = false;
}

function setStatus(id, msg, cls) {
  const el = document.getElementById(id);
  if (!el) return;
  el.innerHTML = msg ? '<span class="status-text ' + cls + '">' + msg + "</span>" : "";
}

// ── CHECKLIST ─────────────────────────────────────────────────────────────────
function renderChecklist(checklist, lang) {
  const container = document.getElementById("checklist");
  container.innerHTML = "";

  // Determine which questionnaire set is being used
  const isHealthyWeight = checklist.hw_medical || checklist.hw_lifestyle || checklist.hw_bmi;
  const isMenopause = checklist.gynecological || checklist.womens_symptoms || checklist.medication_symptom || checklist.lifestyle;

  if (isHealthyWeight && !isMenopause) {
    // Show only HW checklist items
    ["hw_medical","hw_lifestyle","hw_bmi","medical_history"].forEach(k => {
      const present = checklist[k];
      const labelObj = QUESTIONNAIRE_LABELS[k];
      if (!labelObj) return;
      const lbl = (lang === "fr") ? labelObj.fr : labelObj.en;
      const div = document.createElement("div");
      div.className = "check-item " + (present ? "present" : "optional");
      div.textContent = (present ? "✅ " : "➖ ") + lbl;
      container.appendChild(div);
    });
  } else {
    // Show menopause checklist items (default)
    ["gynecological","medical_history","medication_symptom","womens_symptoms","lifestyle"].forEach(k => {
      const present = checklist[k];
      const labelObj = QUESTIONNAIRE_LABELS[k];
      if (!labelObj) return;
      const lbl = (lang === "fr") ? labelObj.fr : labelObj.en;
      const div = document.createElement("div");
      div.className = "check-item " + (present ? "present" : "optional");
      div.textContent = (present ? "✅ " : "➖ ") + lbl;
      container.appendChild(div);
    });
    // Also show any HW items if mixed
    ["hw_medical","hw_lifestyle","hw_bmi"].forEach(k => {
      if (!checklist[k]) return;
      const labelObj = QUESTIONNAIRE_LABELS[k];
      if (!labelObj) return;
      const lbl = (lang === "fr") ? labelObj.fr : labelObj.en;
      const div = document.createElement("div");
      div.className = "check-item present";
      div.textContent = "✅ " + lbl;
      container.appendChild(div);
    });
  }
}

// ── PREVIEW ───────────────────────────────────────────────────────────────────
function renderPreview(text) {
  if (!text) return;
  const html = text
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+?)\*/g, "<em>$1</em>")
    .replace(/\n/g, "<br>");
  document.getElementById("previewBox").innerHTML = html;
}

// ── SECTION TOGGLES ──────────────────────────────────────────────────────────
function renderSectionToggles(myData) {
  const container = document.getElementById("sectionToggles");
  if (!container) return;
  container.innerHTML = "";

  // All/None buttons
  const allRow = document.createElement("div");
  allRow.className = "toggle-all-row";
  const allBtn = document.createElement("button");
  allBtn.textContent = "Select all";
  allBtn.onclick = () => container.querySelectorAll('input[type="checkbox"]').forEach(cb => cb.checked = true);
  const noneBtn = document.createElement("button");
  noneBtn.textContent = "None";
  noneBtn.onclick = () => container.querySelectorAll('input[type="checkbox"]').forEach(cb => cb.checked = false);
  allRow.appendChild(allBtn);
  allRow.appendChild(noneBtn);
  container.appendChild(allRow);

  SECTION_META.forEach(sec => {
    let count = (myData[sec.key] || []).length;
    if (sec.key === "obstetrical_history") {
      const g = myData.obstetrical_gtpalss || {};
      if (Object.values(g).some(v => v !== null && v !== undefined)) count += 1;
    }

    const row = document.createElement("div");
    row.className = "section-toggle";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.id = "toggle_" + sec.key;
    cb.checked = count > 0; // auto-check sections with data
    cb.disabled = count === 0;

    const lbl = document.createElement("label");
    lbl.htmlFor = "toggle_" + sec.key;
    lbl.textContent = sec.label;

    const cnt = document.createElement("span");
    cnt.className = "toggle-count";
    cnt.textContent = count > 0 ? count + " item" + (count !== 1 ? "s" : "") : "empty";

    row.appendChild(cb);
    row.appendChild(lbl);
    row.appendChild(cnt);
    container.appendChild(row);
  });
}

function getEnabledSections() {
  const enabled = new Set();
  SECTION_META.forEach(sec => {
    const cb = document.getElementById("toggle_" + sec.key);
    if (cb && cb.checked) enabled.add(sec.key);
  });
  return enabled;
}

// ── PROGRESS LIST ─────────────────────────────────────────────────────────────
function renderProgressList(myData) {
  const list = document.getElementById("progressList");
  list.innerHTML = "";
  SECTION_META.forEach(sec => {
    let count = (myData[sec.key] || []).length;
    if (sec.key === "obstetrical_history") {
      const g = myData.obstetrical_gtpalss || {};
      if (Object.values(g).some(v => v !== null && v !== undefined)) count += 1;
    }
    if (count === 0) return;
    const div = document.createElement("div");
    div.className = "section-row";
    div.id = "prog_" + sec.key;
    div.innerHTML =
      '<span class="sec-name">' + sec.label + "</span>" +
      '<span class="sec-count">' + count + " item" + (count !== 1 ? "s" : "") + "</span>" +
      '<span class="sec-status pending" id="progStatus_' + sec.key + '">waiting</span>';
    list.appendChild(div);
  });
}

// ── START FILL ────────────────────────────────────────────────────────────────
async function startFill() {
  if (!extractedData) return;
  goTo(2);
  appendLog("Looking for MYLE tab...");
  document.getElementById("btnStop").style.display = "inline-block";
  document.getElementById("btnStop").disabled = false;
  document.getElementById("btnStop").textContent = "⏹ Stop";
  fillAborted = false;
  await chrome.storage.local.set({ fillAborted: false });

  try {
    const allTabs = await chrome.tabs.query({ currentWindow: true });

    // Log all tabs so user can see what's available
    allTabs.forEach(t => appendLog("Tab: " + (t.title||"").slice(0,40) + " | " + (t.url||"").slice(0,50)));

    // Priority 1: tab with /patients in URL (MYLE KARDEX page)
    let targetTab = allTabs.find(t => t.url && t.url.includes("/patients"));

    // Priority 2: any medfarsolutions tab
    if (!targetTab) targetTab = allTabs.find(t => t.url && t.url.includes("medfarsolutions.com"));

    // Priority 3: ask user to pick — show error
    if (!targetTab) {
      appendLog("ERROR: Could not find MYLE tab. Make sure the MYLE KARDEX page is open.");
      appendLog("Open https://coralhealth.medfarsolutions.com/html5/patients in a tab, open a patient KARDEX, then click Fill MYLE again.");
      return;
    }

    appendLog("Targeting: " + (targetTab.title || targetTab.url).slice(0, 60));

    const tabId = targetTab.id;
    const enabledSections = getEnabledSections();
    // Filter myle_data to only include enabled sections
    const filteredData = {};
    Object.keys(extractedData.myle_data).forEach(k => {
      const sectionKey = k.replace("_gtpalss", "");
      if (k === "obstetrical_gtpalss") {
        filteredData[k] = enabledSections.has("obstetrical_history") ? extractedData.myle_data[k] : { G: null, T: null, P: null, A: null, L: null, S: null };
      } else if (Array.isArray(extractedData.myle_data[k])) {
        filteredData[k] = enabledSections.has(k) ? extractedData.myle_data[k] : [];
      } else {
        filteredData[k] = extractedData.myle_data[k];
      }
    });
    appendLog("Sections enabled: " + Array.from(enabledSections).join(", "));
    const dataJson = JSON.stringify(filteredData);

    // Inject the entire fill engine as an inline function
    // This runs in the EXTENSION context (not page context) so CSP cannot block it
    await chrome.scripting.executeScript({
      target: { tabId },
      world: "MAIN",
      func: async (dataStr) => {
        const d = JSON.parse(dataStr);
        const D = { XS: 150, S: 300, M: 600, SAVE: 1500 };
        const sleep = ms => new Promise(r => setTimeout(r, ms));

        // Click at specific screen coordinates to confirm free text entry
        function clickAt(x, y) {
          const el = document.elementFromPoint(x, y);
          if (el) {
            el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientX: x, clientY: y }));
            el.dispatchEvent(new MouseEvent("mouseup",   { bubbles: true, clientX: x, clientY: y }));
            el.dispatchEvent(new MouseEvent("click",     { bubbles: true, clientX: x, clientY: y }));
            return el.tagName + "." + (el.className||"").slice(0,30);
          }
          return "nothing";
        }

        function reactSet(el, value) {
          const proto = el.tagName === "TEXTAREA"
            ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
          const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
          if (setter) setter.call(el, value);
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.dispatchEvent(new Event("change", { bubbles: true }));
        }

        function waitFor(selector, timeout = 8000) {
          return new Promise((resolve, reject) => {
            const el = document.querySelector(selector);
            if (el) return resolve(el);
            const obs = new MutationObserver(() => {
              const found = document.querySelector(selector);
              if (found) { obs.disconnect(); resolve(found); }
            });
            obs.observe(document.body, { childList: true, subtree: true });
            setTimeout(() => { obs.disconnect(); reject(new Error("Timeout: " + selector)); }, timeout);
          });
        }

        async function waitForVisible(selector, timeout = 8000) {
          const el = await waitFor(selector, timeout);
          await new Promise((res, rej) => {
            const check = () => (el.offsetParent !== null || el.offsetWidth > 0) ? res(el) : setTimeout(check, 80);
            check();
            setTimeout(() => rej(new Error("Not visible: " + selector)), timeout);
          });
          return el;
        }

        function log(msg) {
          console.log("[KARDEX]", msg);
          try { chrome.runtime.sendMessage({ type: "KARDEX_PROGRESS", section: "_log", status: "", cls: "running", log: msg }); } catch(e) {}
        }

        function progress(section, status, cls, logMsg) {
          if (logMsg) console.log("[KARDEX]", logMsg);
          try { chrome.runtime.sendMessage({ type: "KARDEX_PROGRESS", section, status, cls, log: logMsg }); } catch(e) {}
        }

        async function openSection(dataCy) {
          // If we are already inside an entry panel (save button visible),
          // don't try to navigate — the panel handles its own reset after Save[+]
          const saveBtn = document.querySelector('[data-cy="medicalItems-save"]');
          if (saveBtn && saveBtn.offsetParent !== null) {
            // Panel still open after Save[+] — click Cancel and reopen with [+]
            // This gives us a clean fresh panel every time
            log("Panel still open after Save[+], cancelling and reopening...");
            const cancelBtn = document.querySelector('[data-cy="medicalItems-cancel"]');
            if (cancelBtn && cancelBtn.offsetParent !== null) {
              cancelBtn.click();
              await sleep(D.M);
              log("  Cancelled, waiting for KARDEX view...");
              // Wait for the KARDEX summary to reappear
              for (let w = 0; w < 20; w++) {
                if (document.querySelector('[data-cy="medicalSummary-ActiveMedication"]')) break;
                await sleep(200);
              }
              await sleep(D.S);
            }
            // Now fall through to click [+] for a fresh panel
          }

          // Panel is closed — we are back on main KARDEX view, click [+]
          await sleep(D.S);
          const container = document.querySelector('[data-cy="' + dataCy + '"]');
          if (!container) { log("Container not found: " + dataCy); return false; }
          const btn = container.querySelector("button");
          if (!btn) { log("Button not found in: " + dataCy); return false; }
          btn.click();
          log("Clicked [+] for " + dataCy);
          return true;
        }

        async function waitForPanel() {
          return waitForVisible('[data-cy="medicalItems-diagnosis-search"]', 7000);
        }

        // Get the correct form input, skipping the sidebar Search box
        // The sidebar search has placeholder="Search" and class="fullWidth"
        // The real field is class="form-control" or "form-control invalid"
        function getRealInput() {
          const inputs = document.querySelectorAll('input[type="text"], input:not([type]), input[type="search"]');
          for (const inp of inputs) {
            if (inp.offsetParent === null || inp.readOnly || inp.disabled) continue;
            if (inp.getAttribute("placeholder") === "Search") continue;
            if (inp.classList.contains("fullWidth")) continue;
            // Must be a form-control or have no special class that marks it as sidebar
            return inp;
          }
          return null;
        }

        function getRealTextarea(skipFirst) {
          const tas = document.querySelectorAll("textarea");
          let count = 0;
          for (const ta of tas) {
            if (ta.offsetParent === null || ta.readOnly) continue;
            if (skipFirst && count === 0) { count++; continue; }
            return ta;
          }
          return null;
        }

        async function fillDesc(text) {
          if (!text) return;
          const ta = document.querySelector("textarea");
          if (ta && ta.offsetParent !== null) { ta.focus(); reactSet(ta, text); await sleep(D.XS); }
        }

        async function selectRadio(label) {
          for (const r of document.querySelectorAll('input[type="radio"]')) {
            const lbl = r.closest("label") || document.querySelector('label[for="' + r.id + '"]');
            const txt = (lbl?.textContent || r.parentElement?.textContent || "").trim();
            if (txt.toLowerCase().includes(label.toLowerCase())) { r.click(); await sleep(D.S); return true; }
          }
          return false;
        }

        async function clickSave(plus) {
          for (let attempt = 0; attempt < 60; attempt++) {
            const allBtns = document.querySelectorAll("button");
            for (const b of allBtns) {
              if (b.offsetParent === null) continue;
              const cy = b.getAttribute("data-cy") || "";
              const txt = b.textContent.trim();
              const isPlus = cy.includes("savePlus") || txt.includes("Save[");
              const isSave = (cy === "medicalItems-save" || txt === "Save") && !isPlus;

              if (plus && isPlus && !b.disabled) {
                log("  Save[+] clicked (attempt " + attempt + ")");
                b.click(); await sleep(D.SAVE); return;
              }
              if (!plus && isSave && !b.disabled) {
                log("  Save clicked (attempt " + attempt + ")");
                b.click(); await sleep(D.SAVE); return;
              }
            }

            // Log button states every 5 attempts
            if (attempt % 5 === 4) {
              const states = Array.from(document.querySelectorAll("button"))
                .filter(b => b.offsetParent !== null)
                .map(b => (b.getAttribute("data-cy")||b.textContent.trim().slice(0,10)) + (b.disabled ? "[DISABLED]" : "[OK]"));
              log("  Buttons at attempt " + attempt + ": " + states.join(" | "));
            }
            await sleep(300);
          }
          throw new Error("Save button not found after 6s");
        }

        // Wait for a specific data-cy element to appear in DOM
        async function waitForEl(dataCy, timeout = 6000) {
          const start = Date.now();
          while (Date.now() - start < timeout) {
            const el = document.querySelector('[data-cy="' + dataCy + '"]');
            if (el && el.offsetParent !== null) return el;
            await sleep(200);
          }
          return null;
        }

        async function cancelPanel() {
          const c = document.querySelector('[data-cy="medicalItems-cancel"]');
          if (c && c.offsetParent !== null) {
            c.click();
            await sleep(D.M);
            // Wait for KARDEX main view to reappear
            for (let w = 0; w < 15; w++) {
              if (document.querySelector('[data-cy="medicalSummary-ActiveMedication"]') ||
                  document.querySelector('[data-cy="medicalSummary-SocialHabits"]') ||
                  document.querySelector('[data-cy="medicalSummary-FamilyHistory"]')) break;
              await sleep(300);
            }
            await sleep(D.S);
          }
        }

        // Abort check — reads chrome.storage flag set by stop button
        async function checkAbort() {
          try {
            const r = await new Promise(res => chrome.storage.local.get("fillAborted", res));
            return r.fillAborted === true;
          } catch(e) { return false; }
        }

        const CYMAP = {
          active_problems:     "medicalSummary-ActiveProblems",
          medical_history:     "medicalSummary-MedicalHistory",
          surgical_history:    "medicalSummary-SurgicalHistory",
          psychiatric_history: "medicalSummary-PsychiatricHistory",
          obstetrical_history: "medicalSummary-ObstetricalHistory",
          family_history:      "medicalSummary-FamilyHistory",
          social_habits:       "medicalSummary-SocialHabits",
          active_medications:  "medicalSummary-ActiveMedication",
        };

        const RADIO = {
          active_problems:     "Active Problems",
          medical_history:     "Past Medical History",
          surgical_history:    "Surgical History",
          psychiatric_history: "Psychiatric History",
          obstetrical_history: "Obstetrical History",
        };

        // Fill diagnosis-type sections
        for (const key of ["active_problems","medical_history","surgical_history","psychiatric_history","obstetrical_history"]) {
          if (await checkAbort()) { log("Fill stopped by user"); return; }
          const items = d[key] || [];
          if (!items.length) continue;
          progress(key, "opening...", "running", "Opening " + key + "...");
          const opened = await openSection(CYMAP[key]);
          if (!opened) { progress(key, "error", "error", "Could not open [+] for " + key); continue; }
          await sleep(D.M);

          for (let i = 0; i < items.length; i++) {
            const item = items[i];
            const isLast = i === items.length - 1;
            progress(key, (i+1)+"/"+items.length, "running", "  -> " + item.diagnosis);
            try {
              const inp = await waitForPanel();
              inp.focus(); reactSet(inp, item.diagnosis); await sleep(D.XS);
              await fillDesc(item.description);
              await selectRadio(RADIO[key]);
              await clickSave(!isLast);
              if (!isLast) {
                await openSection(CYMAP[key]);
                await sleep(D.XS);
              }
            } catch(err) {
              progress(key, "error", "error", "  Error: " + err.message);
              await cancelPanel();
            }
          }
          progress(key, "done", "done", "Done: " + key);
          await sleep(D.M);
        }

        // ── GTPALS ──
        // Click G span to open all fields, then tab through G→T→P→A→L→S, then click Save
        const gtpals = d.obstetrical_gtpalss || {};
        const gtLetterOrder = ["G","T","P","A","L","S"];
        const gtKeys = { G:"Gravida", T:"Term", P:"Premature", A:"Abortion", L:"Live", S:"Stillbirth" };
        const hasGtpals = Object.values(gtpals).some(v => v !== null && v !== undefined);
        if (hasGtpals) {
          progress("obstetrical_history", "gtpals", "running", "Filling G/T/P/A/L/S...");

          // Click the G span to open all GTPALS input fields
          let firstSpan = null;
          for (const s of document.querySelectorAll("span[title]")) {
            if (s.getAttribute("title")?.startsWith("Gravida")) { firstSpan = s; break; }
          }
          if (firstSpan) {
            firstSpan.click();
            await sleep(D.M);

            // All 6 inputs share class="textbox-gtpals-letters" — get them in order
            const gtInputs = document.querySelectorAll("input.textbox-gtpals-letters");
            log("  GTPALS: found " + gtInputs.length + " inputs");

            for (let gi = 0; gi < gtLetterOrder.length; gi++) {
              const letter = gtLetterOrder[gi];
              const value = gtpals[letter];
              const inp = gtInputs[gi];
              if (!inp) { log("  GTPALS: no input at index " + gi); continue; }
              if (value === null || value === undefined) {
                // Tab through without entering value
                inp.focus();
                inp.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Tab", keyCode: 9 }));
                await sleep(D.XS);
                continue;
              }
              inp.focus();
              // Clear existing value first
              reactSet(inp, "");
              await sleep(D.XS);
              reactSet(inp, String(value));
              await sleep(D.S);
              log("  GTPALS " + letter + " = " + value);
              // Tab to next field
              inp.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Tab", keyCode: 9 }));
              await sleep(D.XS);
            }

            // Click the Save button for the GTPALS section
            await sleep(D.S);
            // Find Save button — look for one inside the obstetrical section or the page footer
            const saveBtns = document.querySelectorAll("button");
            for (const btn of saveBtns) {
              const txt = btn.textContent.trim().toLowerCase();
              if ((txt === "save" || txt === "save[+]") && btn.offsetParent !== null && !btn.disabled) {
                btn.click();
                await sleep(D.SAVE);
                log("  GTPALS saved");
                break;
              }
            }
          } else {
            log("  GTPALS: Gravida span not found");
          }
        }

        // ── FAMILY HISTORY ──
        // Panel has: Type (dropdown), Diagnosis (text input), Problem Description (textarea)
        async function waitForFamilyPanel() {
          // Family history diagnosis input — different from medicalItems-diagnosis-search
          // It's a plain text input after the Type dropdown
          return new Promise((resolve, reject) => {
            const check = () => {
              // Look for visible text inputs that are NOT the diagnosis search (that one has data-cy)
              const inputs = document.querySelectorAll("input[type=text], input:not([type])");
              for (const inp of inputs) {
                if (inp.offsetParent !== null && !inp.readOnly && !inp.disabled
                    && !inp.getAttribute("data-cy")) {
                  resolve(inp); return;
                }
              }
              setTimeout(check, 150);
            };
            check();
            setTimeout(() => reject(new Error("Family panel input timeout")), 7000);
          });
        }

        async function setDropdown(selectEl, valueText) {
          // Try to select by option text content
          for (const opt of selectEl.options) {
            if (opt.text.toLowerCase().includes(valueText.toLowerCase())) {
              selectEl.value = opt.value;
              selectEl.dispatchEvent(new Event("change", { bubbles: true }));
              await sleep(D.XS);
              return true;
            }
          }
          return false;
        }

        if (await checkAbort()) { log("Fill stopped by user"); return; }
        const fam = d.family_history || [];
        if (fam.length) {
          progress("family_history", "opening...", "running", "Opening Family History...");
          await openSection(CYMAP.family_history);

          for (let i = 0; i < fam.length; i++) {
            const item = fam[i]; const isLast = i === fam.length - 1;
            progress("family_history", (i+1)+"/"+fam.length, "running", "  -> " + item.member + ": " + item.condition);
            try {
              // Wait for diagnosis field
              const famDiag = await waitForEl("medicalItemsFamilyHistory-diagnosis");
              if (!famDiag) { log("  Family: diagnosis field never appeared"); continue; }

              // STEP 1: Wait for panel to fully reset, then set Type dropdown
              // Wait for diagnosis to be empty (panel reset after Save[+])
              await sleep(D.M);
              const typeSelect = document.querySelector('[data-cy="medicalItemsFamilyHistory-type"]');
              if (typeSelect) {
                // Normalize French member names to English dropdown values
                const frToEn = {
                  "mere":"Mother","maman":"Mother","mother":"Mother",
                  "pere":"Father","papa":"Father","father":"Father",
                  "fille":"Daughter","daughter":"Daughter",
                  "fils":"Son","son":"Son",
                  "soeur":"Sister","sister":"Sister",
                  "frere":"Brother","brother":"Brother",
                  "cousin":"Cousin","cousine":"Cousin",
                  "grand-mere maternelle":"Maternal Grandmother","maternal grandmother":"Maternal Grandmother",
                  "grand-pere maternel":"Maternal Grandfather","maternal grandfather":"Maternal Grandfather",
                  "grand-mere paternelle":"Paternal Grandmother","paternal grandmother":"Paternal Grandmother",
                  "grand-pere paternel":"Paternal Grandfather","paternal grandfather":"Paternal Grandfather",
                  "frere maternel":"Maternal Sibling","soeur maternelle":"Maternal Sibling","maternal sibling":"Maternal Sibling",
                  "frere paternel":"Paternal Sibling","soeur paternelle":"Paternal Sibling","paternal sibling":"Paternal Sibling"
                };
                // Normalize: remove accents, lowercase
                const normalize = s => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g,"");
                const normalizedMember = normalize(item.member);
                const englishMember = frToEn[normalizedMember] || 
                  Object.entries(frToEn).find(([k]) => normalizedMember.includes(k) || k.includes(normalizedMember))?.[1] ||
                  item.member;
                log("  Family member: " + item.member + " -> " + englishMember);

                let matched = false;
                for (let oi = 0; oi < typeSelect.options.length; oi++) {
                  const optText = typeSelect.options[oi].text.trim();
                  if (optText === "") continue;
                  if (optText.toLowerCase() === englishMember.toLowerCase() ||
                      optText.toLowerCase().includes(englishMember.toLowerCase()) ||
                      englishMember.toLowerCase().includes(optText.toLowerCase())) {
                    if (optText === "") continue; // skip blank first option
                    typeSelect.selectedIndex = oi;
                    // Fire multiple events to ensure React picks it up
                    typeSelect.dispatchEvent(new Event("change", { bubbles: true }));
                    typeSelect.dispatchEvent(new Event("input", { bubbles: true }));
                    typeSelect.dispatchEvent(new Event("blur", { bubbles: true }));
                    await sleep(D.M);
                    log("  Family type set to index " + oi + ": " + typeSelect.options[oi].text);
                    matched = true;
                    break;
                  }
                }
                if (!matched) {
                  // Find "Other" option
                  for (let oi = 0; oi < typeSelect.options.length; oi++) {
                    if (typeSelect.options[oi].text.trim() === "Other") {
                      typeSelect.selectedIndex = oi;
                      typeSelect.dispatchEvent(new Event("change", { bubbles: true }));
                      await sleep(D.M);
                      log("  Family type -> Other (no match for: " + item.member + ")");
                      break;
                    }
                  }
                }
              } else log("  Family: type dropdown not found");

              // STEP 2: Click diagnosis field twice (confirmed from manual testing)
              // Just clicking the diagnosis input enables Save — no typing needed to unlock it
              famDiag.scrollIntoView({ block: "center" });
              await sleep(D.S);

              // Simulate real user interaction with dropdown then diagnosis field
              const typeSelectEl = document.querySelector('[data-cy="medicalItemsFamilyHistory-type"]');
              if (typeSelectEl) {
                // Fire full mouse event sequence on dropdown
                typeSelectEl.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
                typeSelectEl.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
                typeSelectEl.dispatchEvent(new MouseEvent("click", { bubbles: true }));
                await sleep(D.S);
                // Fire focus event
                typeSelectEl.dispatchEvent(new FocusEvent("focus", { bubbles: true }));
                await sleep(D.XS);
                // Fire blur to simulate leaving dropdown
                typeSelectEl.dispatchEvent(new FocusEvent("blur", { bubbles: true }));
                await sleep(D.S);
              }

              // Type into diagnosis field then select from ICD autocomplete
              // Autocomplete selection is required to enable Save in this field
              const famRect = famDiag.getBoundingClientRect();
              clickAt(famRect.x + 20, famRect.y + famRect.height / 2);
              famDiag.focus();
              await sleep(D.S);
              // If condition is already an ICD code (e.g. N959), search by code for exact match
              const isIcdCode = /^[A-Z][0-9]/.test(item.condition.trim());
              let searchTerm = isIcdCode ? item.condition.trim().split(' ')[0] : item.condition;
              // Use shorter search terms for conditions that have better autocomplete with fewer words
              const termLow2 = item.condition.toLowerCase();
              if (termLow2.includes('hypercholesterol') || termLow2.includes('hypercholestérol')) searchTerm = 'hypercholest';
              else if (termLow2.includes('type 2 diabetes') || termLow2.includes('diabète de type 2')) searchTerm = 'type 2 diabetes';
              else if (termLow2.includes('gestational diabetes') || termLow2.includes('diabète gestationnel')) searchTerm = 'gestational diabetes';
              reactSet(famDiag, searchTerm);
              await sleep(D.L);

              // Select best matching autocomplete suggestion
              // Prefer: exact/partial match on search term, avoid overly specific subtypes
              let famConfirmed = false;
              for (let w = 0; w < 20; w++) {
                const fmp = document.querySelector(".fmp-autocomplete");
                if (fmp && fmp.offsetParent !== null) {
                  const allSpans = Array.from(fmp.querySelectorAll("span.pointer, span:not([class])"))
                    .filter(s => s.offsetParent !== null && s.textContent.trim().length > 3);

                  if (allSpans.length > 0) {
                    const termLower = searchTerm.toLowerCase();
                    // Score each option — higher = better match
                    const scored = allSpans.map(sp => {
                      const txt = sp.textContent.trim().toLowerCase();
                      let score = 0;
                      // Exact word match in the label text (after ICD code)
                      const label = txt.replace(/^[a-z][0-9]+\s+/i, '');
                      if (label.startsWith(termLower)) score += 10;
                      else if (label.includes(termLower)) score += 5;
                      // Boost general/uncomplicated terms
                      if (txt.includes('unspecified') || txt.includes('uncomplicated') || txt.includes('essential') || txt.includes('nos')) score += 3;
                      // Penalise overly specific or wrong matches
                      if (txt.includes('neonatal') || txt.includes('portal') || txt.includes('stroke') || txt.includes('retardation') || txt.includes('secondary to') || txt.includes('endocrine') || txt.includes('renal') || txt.includes('with complication')) score -= 20;
                      if (txt.includes('ketoacidosis') || txt.includes('hyperosmolarity') || txt.includes('with coma') || txt.includes('with hyperglycaemia')) score -= 15;
                      if (txt.includes('rhinitis') || txt.includes('rhinopharyngitis') || txt.includes('sinusitis')) score -= 15;
                      if (txt.includes('erythrocytosis') || txt.includes('erythrocyte') || txt.includes('polycythaemia')) score -= 25;
                      // Boost familial/pure matches for cholesterol searches
                      if ((termLower.includes('cholesterol') || termLower.includes('hypercholest')) && (txt.includes('pure') || txt.includes('familial'))) score += 10;
                      if (txt.includes('infant of mother') || txt.includes('syndrome of infant') || txt.includes('newborn') || txt.includes('fetus')) score -= 25;
                      // Boost exact psychiatric matches
                      if ((termLower.includes('bipolar') || termLower.includes('bipolaire')) && txt.includes('bipolar')) score += 15;
                      if (txt.includes('poisoning') || txt.includes('adverse effect') || txt.includes('underdosing')) score -= 25;
                      return { sp, score, txt };
                    });
                    scored.sort((a, b) => b.score - a.score);
                    const best = scored[0];
                    if (best.score > -10) {
                      best.sp.click(); await sleep(D.M); famConfirmed = true;
                      log("  Family span selected: " + best.txt.slice(0,50));
                      break;
                    }
                  }
                }
                if (famConfirmed) break;
                await sleep(200);
              }
              if (!famConfirmed) {
                log("  Family: no autocomplete for '" + item.condition + "', trying fallback terms");
                // Try progressively simpler search terms
                const fallbackTerms = [
                  item.condition.split(" ").slice(0,2).join(" "), // first 2 words
                  item.condition.split(" ")[0],                    // first word only
                  "history",                                        // generic fallback
                  "other"                                           // last resort
                ];
                for (const term of fallbackTerms) {
                  if (famConfirmed) break;
                  famDiag.value = "";
                  famDiag.dispatchEvent(new Event("input", { bubbles: true }));
                  await sleep(D.XS);
                  reactSet(famDiag, term);
                  await sleep(D.L);
                  for (let w2 = 0; w2 < 12; w2++) {
                    const ps = document.querySelector(".fmp-autocomplete span.pointer");
                    if (ps && ps.offsetParent !== null) { ps.click(); await sleep(D.M); famConfirmed = true; log("  Family fallback '" + term + "': " + ps.textContent.trim().slice(0,40)); break; }
                    const fmp2 = document.querySelector(".fmp-autocomplete");
                    if (fmp2 && fmp2.offsetParent !== null) {
                      const sp2 = fmp2.querySelector("span:not([class])");
                      if (sp2 && sp2.offsetParent !== null) { sp2.click(); await sleep(D.M); famConfirmed = true; log("  Family fallback span '" + term + "': " + sp2.textContent.trim().slice(0,40)); break; }
                    }
                    await sleep(200);
                  }
                }
              }
              if (!famConfirmed) log("  Family: all fallbacks failed for: " + item.condition);
              log("  Family Save disabled: " + document.querySelector('[data-cy="medicalItems-save"]')?.disabled);

              // STEP 3: Fill Problem Description textarea
              if (item.description) {
                const descTA = document.querySelector('[data-cy="medicalItemsFamilyHistory-description"]');
                if (descTA && descTA.offsetParent !== null) {
                  descTA.click(); descTA.focus();
                  reactSet(descTA, item.description);
                  await sleep(D.S);
                  log("  Family description: " + item.description.slice(0,30));
                }
              }

              await clickSave(!isLast);

              if (!isLast) {
                await openSection(CYMAP.family_history);
              }
            } catch(err) {
              progress("family_history","error","error","  Error: "+err.message);
              await cancelPanel();
            }
          }
          progress("family_history","done","done","Done: family_history");
          await sleep(D.M);
        }

        // ── SOCIAL HABITS ──
        // Panel has: Social Habit (text input), Exposure Details (textarea), Notes (textarea)
        if (await checkAbort()) { log("Fill stopped by user"); return; }
        const social = d.social_habits || [];
        if (social.length) {
          progress("social_habits","opening...","running","Opening Social Habits...");
          await openSection(CYMAP.social_habits);

          for (let i = 0; i < social.length; i++) {
            const item = social[i]; const isLast = i === social.length - 1;
            progress("social_habits",(i+1)+"/"+social.length,"running","  -> "+item.habit);
            try {
              // Wait for panel and input to be ready
              await sleep(D.M);
              const socialInp = await waitForEl("risk-factor-input");
              if (!socialInp) { log("  Social: input never appeared"); continue; }

              // ALWAYS click socialInp first to reset focus to the right field
              // This is critical for 2nd+ entries where focus may be on exposure details
              socialInp.scrollIntoView({ block: "center" });
              await sleep(D.S);
              socialInp.click();
              socialInp.focus();
              await sleep(D.S);
              log("  Social focused: " + document.activeElement.getAttribute("data-cy"));

              // Tab 5 times — starting from socialInp which we just focused
              for (let t = 0; t < 5; t++) {
                document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Tab", keyCode: 9, which: 9 }));
                document.activeElement.dispatchEvent(new KeyboardEvent("keyup",   { bubbles: true, key: "Tab", keyCode: 9, which: 9 }));
                await sleep(200);
              }
              // Click socialInp again to ensure we're in the right field
              socialInp.click();
              socialInp.focus();
              await sleep(D.S);
              log("  Social active after tabs+click: " + document.activeElement.getAttribute("data-cy"));

              // Type the habit
              reactSet(socialInp, item.habit);
              await sleep(D.M);
              log("  Social typed: " + item.habit.slice(0,30));

              // Confirm: Tab then also try coordinate click as backup
              socialInp.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Tab", keyCode: 9, which: 9 }));
              socialInp.dispatchEvent(new KeyboardEvent("keyup",   { bubbles: true, key: "Tab", keyCode: 9, which: 9 }));
              await sleep(D.S);
              // Also click at Save X, Input Y to ensure React registers the value
              const socialSaveRect2 = document.querySelector('[data-cy="medicalItems-save"]')?.getBoundingClientRect();
              const socialInpRect2 = socialInp.getBoundingClientRect();
              if (socialSaveRect2 && socialInpRect2 && socialInpRect2.y > 0) {
                const cx2 = socialSaveRect2.x + socialSaveRect2.width / 2;
                const cy2 = socialInpRect2.y + socialInpRect2.height / 2;
                clickAt(cx2, cy2);
                await sleep(D.S);
              }
              log("  Social confirmed via Tab+click");

              // STEP 3: Fill exposure details if provided
              if (item.detail) {
                const expTA = document.querySelector('[data-cy="risk-factor-exposure-details"]');
                if (expTA && expTA.offsetParent !== null) {
                  expTA.click(); expTA.focus();
                  reactSet(expTA, item.detail);
                  await sleep(D.S);
                  log("  Social detail: " + item.detail.slice(0,30));
                }
              }

              // STEP 4: Save
              await clickSave(!isLast);
              if (!isLast) {
                await sleep(D.L);
                await openSection(CYMAP.social_habits);
                // Wait for fresh empty input
                for (let w = 0; w < 20; w++) {
                  const inp = document.querySelector('[data-cy="risk-factor-input"]');
                  if (inp && inp.offsetParent !== null && inp.value === "") {
                    await sleep(D.S); // extra settle time
                    break;
                  }
                  await sleep(300);
                }
              }
            } catch(err) { progress("social_habits","error","error","  Error: "+err.message); await cancelPanel(); }
          }
          progress("social_habits","done","done","Done: social_habits");
          await sleep(D.M);
        }

        // ── ACTIVE MEDICATIONS ──
        // Panel has: Medication (search input with magnifier), Route (dropdown),
        //            Dosage (text + unit dropdown), Frequency (dropdown), Instructions (textarea)
        if (await checkAbort()) { log("Fill stopped by user"); return; }
        const meds = d.active_medications || [];
        if (meds.length) {
          progress("active_medications","opening...","running","Opening Active Medications...");
          // Verify we're still on KARDEX before opening
          if (!document.querySelector('[data-cy="medicalSummary-ActiveMedication"]')) {
            log("  Medications: KARDEX page not found, aborting");
            progress("active_medications","error","error","KARDEX page not visible");
            return;
          }
          await openSection(CYMAP.active_medications);

          for (let i = 0; i < meds.length; i++) {
            const item = meds[i]; const isLast = i === meds.length - 1;
            progress("active_medications",(i+1)+"/"+meds.length,"running","  -> "+item.name);
            try {
              // Find medication name input (form-control, no data-cy, no placeholder)
              let medInp = null;
              for (let pw = 0; pw < 15; pw++) {
                for (const inp of document.querySelectorAll("input")) {
                  if (!inp.offsetParent) continue;
                  if (inp.getAttribute("data-cy")) continue;
                  if (inp.placeholder) continue;
                  if (inp.type === "checkbox") continue;
                  if (inp.className === "form-control") { medInp = inp; break; }
                }
                if (medInp) { log("  Med input found at poll " + pw); break; }
                await sleep(300);
              }
              if (!medInp) { log("  Medications: no input found"); continue; }

              // Clear field first (may have previous value after Save[+] reset)
              medInp.click(); medInp.focus(); await sleep(D.S);
              medInp.value = '';
              medInp.dispatchEvent(new Event("input", { bubbles: true }));
              await sleep(D.XS);

              // Click p-body first to establish focus on the page
              const pBody = document.querySelector('div.p-body');
              if (pBody) { pBody.click(); await sleep(D.S); }

              // Type medication name
              medInp.click(); medInp.focus(); await sleep(D.XS);
              reactSet(medInp, item.name); await sleep(D.M);

              // Select Route dropdown
              const allSelects = Array.from(document.querySelectorAll("select")).filter(s => s.offsetParent !== null);
              if (allSelects.length > 0) {
                const routeSel = allSelects[0];
                const oralOpt = Array.from(routeSel.options).find(o => o.text.includes("Oral (Swallow)") || o.text.includes("Oral"));
                if (oralOpt) {
                  routeSel.value = oralOpt.value;
                  routeSel.dispatchEvent(new Event("change", { bubbles: true }));
                  routeSel.dispatchEvent(new Event("input",  { bubbles: true }));
                  await sleep(D.S);
                  log("  Route set: " + oralOpt.text.slice(0, 30));
                }
              }

              // Fill Instructions
              if (item.instructions) {
                const instrTA = document.querySelector('[data-cy="patientMedicationView-instruction"]');
                if (instrTA && instrTA.offsetParent !== null) {
                  instrTA.click(); instrTA.focus();
                  reactSet(instrTA, item.instructions);
                  await sleep(D.XS);
                  log("  Instructions: " + item.instructions.slice(0, 60));
                }
              }

              // Click p-body again to confirm and enable Save
              if (pBody) { pBody.click(); await sleep(D.S); }
              else { medInp.focus(); medInp.blur(); await sleep(D.S); }
              const saveDisabled = document.querySelector('[data-cy="medicalItems-save"]')?.disabled;
              log("  Med name: " + item.name + " | Save disabled: " + saveDisabled);

              if (saveDisabled) {
                // Last resort: click name field again then p-body
                log("  Save still disabled — retrying");
                medInp.click(); medInp.focus(); await sleep(D.S);
                if (pBody) { pBody.click(); await sleep(D.S); }
                log("  After retry: Save disabled: " + document.querySelector('[data-cy="medicalItems-save"]')?.disabled);
              }


              log("  Pre-save: Save disabled: " + document.querySelector('[data-cy="medicalItems-save"]')?.disabled);
              // Always use regular Save — we reopen manually for each entry
              await clickSave(false);
              await sleep(D.M);
              // Reopen for next entry
              if (!isLast) {
                await openSection(CYMAP.active_medications);
                await sleep(D.S);
              }
            } catch(err) {
              progress("active_medications","error","error","  Error: "+err.message);
              const cancelBtn = document.querySelector('[data-cy="medicalItems-cancel"]');
              if (cancelBtn && cancelBtn.offsetParent !== null) {
                cancelBtn.click();
                await sleep(D.M);
                // Wait for KARDEX main view to reappear before trying next entry
                for (let w = 0; w < 20; w++) {
                  if (document.querySelector('[data-cy="medicalSummary-ActiveMedication"]')) break;
                  await sleep(300);
                }
                await sleep(D.S);
              }
            }
          }
          progress("active_medications","done","done","Done: active_medications");
        }

        try { chrome.runtime.sendMessage({ type: "KARDEX_DONE" }); } catch(e) {}
      },
      args: [dataJson]
    });

    appendLog("Fill running — watch MYLE...");

  } catch (err) {
    appendLog("Error: " + err.message);
    console.error(err);
  } finally {
    document.getElementById("btnStop").style.display = "none";
    fillAborted = false;
    await chrome.storage.local.set({ fillAborted: false });
  }
}


// ── MESSAGES FROM CONTENT SCRIPT ─────────────────────────────────────────────
chrome.runtime.onMessage.addListener(msg => {
  if (msg.type === "KARDEX_PROGRESS") {
    const el = document.getElementById("progStatus_" + msg.section);
    if (el) { el.textContent = msg.status; el.className = "sec-status " + msg.cls; }
    const total = document.querySelectorAll("[id^='prog_']").length;
    const done = document.querySelectorAll(".sec-status.done, .sec-status.skipped").length;
    if (total > 0) document.getElementById("progressBar").style.width = Math.round((done / total) * 100) + "%";
    if (msg.log) appendLog(msg.log);
  }
  if (msg.type === "KARDEX_DONE") {
    appendLog("All sections complete.");
    document.getElementById("progressBar").style.width = "100%";
    document.getElementById("doneBtn").style.display = "block";
  }
  if (msg.type === "KARDEX_ERROR") appendLog("Error: " + msg.message);
});

function appendLog(msg) {
  const box = document.getElementById("logBox");
  if (!box) return;
  box.textContent += msg + "\n";
  box.scrollTop = box.scrollHeight;
}

// ── RESET ─────────────────────────────────────────────────────────────────────
function resetAll() {
  extractedData = null;
  SLOTS.forEach(s => {
    const ta = document.getElementById("txt_" + s.id);
    const ind = document.getElementById("ind_" + s.id);
    if (ta) { ta.value = ""; ta.style.display = "none"; }
    if (ind) { ind.textContent = "empty"; ind.style.background = "#e8e8e8"; ind.style.color = "#888"; }
  });
  const clearKeys = SLOTS.reduce((acc, s) => { acc["slot_" + s.id] = ""; return acc; }, {});
  clearKeys.extractedData = "";
  chrome.storage.local.set(clearKeys);
  const goBtn = document.getElementById("btnGoReview");
  if (goBtn) goBtn.remove();
  ["processStatus","logBox","progressList","checklist","previewBox"].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = "";
  });
  document.getElementById("doneBtn").style.display = "none";
  document.getElementById("progressBar").style.width = "0%";
  goTo(0);
}
