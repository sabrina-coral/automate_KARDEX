'use strict';

const SLOTS = [
  { id: "gynecological",      label: "1 · Gynecological history / Historique gynécologique" },
  { id: "medical_history",    label: "2 · Medical history / Antécédents médicaux" },
  { id: "medication_symptom", label: "3 · Medications & Symptom Mgmt / Gestion des médicaments" },
  { id: "womens_symptoms",    label: "4 · Women's health symptoms / Symptômes féminins" },
  { id: "lifestyle",          label: "5 · Lifestyle & habits / Mode de vie" },
];

const QUESTIONNAIRE_LABELS = {
  gynecological:      { en: "Gynecological history",     fr: "Historique gynécologique" },
  medical_history:    { en: "Medical history",            fr: "Antécédents médicaux" },
  medication_symptom: { en: "Medication & Symptom Mgmt", fr: "Gestion des médicaments" },
  womens_symptoms:    { en: "Women's health symptoms",    fr: "Symptômes de santé féminine" },
  lifestyle:          { en: "Lifestyle & habits",         fr: "Mode de vie" },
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

const SYSTEM_PROMPT = `You are a medical data transcription assistant. Extract and organize patient data from Coral questionnaires into MYLE KARDEX sections. Questionnaires may be French, English, or mixed.

ACTIVE PROBLEMS: ONLY from Women Health Symptoms questionnaire. First entry always scale: diagnosis="Echelle des symptomes" description="0=Pas du tout\n1=Un peu\n2=Moderement\n3=Souvent\n4=Extremement". Then one entry per symptom category, skip Pas du tout, format each symptom on own line as "Symptom - Response X/4".

MEDICAL HISTORY: From Antecedents medicaux, all True/positive conditions only, exclude surgical/family/obstetrical.

SURGICAL HISTORY: From chirurgicaux section, include year and details.

OBSTETRICAL HISTORY: From Historique gynecologique and reproductive section.

FAMILY HISTORY: From familiaux section. member MUST be exactly one of: Mother, Father, Daughter, Son, Sister, Brother, Cousin, Maternal Grandfather, Maternal Grandmother, Maternal Sibling, Paternal Grandfather, Paternal Grandmother, Paternal Sibling, Other. Map French: Mere=Mother, Pere=Father, Fille=Daughter, Fils=Son, Soeur=Sister, Frere=Brother. Use English clinical terms for conditions.

SOCIAL HABITS: From THREE sources: (1) Mode de vie - all content, (2) Medications questionnaire Traitements alternatifs section, (3) Medications questionnaire Interet nouvelles approches section. habit=short label 1-3 words NEVER empty, detail=the values.

ACTIVE MEDICATIONS: From Medications questionnaire medications/supplements sections only.

Return ONLY valid JSON no markdown:
{"language":"fr","checklist":{"gynecological":true,"medical_history":true,"medication_symptom":true,"womens_symptoms":true,"lifestyle":true},"formatted_text":"formatted text","myle_data":{"active_problems":[{"diagnosis":"string","description":"string"}],"medical_history":[{"diagnosis":"string","description":"string"}],"surgical_history":[{"diagnosis":"string","description":"string"}],"psychiatric_history":[],"obstetrical_history":[{"diagnosis":"string","description":"string"}],"obstetrical_gtpalss":{"G":null,"T":null,"P":null,"A":null,"L":null,"S":null},"family_history":[{"member":"Mother|Father|Daughter|Son|Sister|Brother|Cousin|Maternal Grandfather|Maternal Grandmother|Maternal Sibling|Paternal Grandfather|Paternal Grandmother|Paternal Sibling|Other","condition":"string","description":"string"}],"social_habits":[{"habit":"short never empty","detail":"string"}],"active_medications":[{"name":"string","dosage":"string","frequency":"string","route":"string","instructions":"string"}]}}`

let extractedData = null;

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
        { habit: "Tabac", detail: "Non-fumeuse" },
        { habit: "Alcool", detail: "Hebdomadaire, 1-2 fois/semaine" },
        { habit: "Sommeil", detail: "8-9h/nuit, qualite moyenne, reveils frequents" },
        { habit: "Activite physique", detail: "Quotidienne, 30-60 min, cardio et musculation" },
        { habit: "Traitements alternatifs", detail: "Promenades quotidiennes, alimentation saine" },
        { habit: "Nouvelles approches", detail: "Ouverte: changements alimentaires, meditation, yoga, activite physique" }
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
  const apiKey = document.getElementById("apiKey").value.trim();
  if (!apiKey) {
    setStatus("processStatus", "Enter your Anthropic API key first.", "error");
    return;
  }

  const parts = [];
  SLOTS.forEach(s => {
    const val = document.getElementById("txt_" + s.id)?.value.trim();
    if (val) parts.push("=== " + s.label + " ===\n" + val);
  });

  if (parts.length === 0) {
    setStatus("processStatus", "Paste at least one questionnaire first.", "error");
    return;
  }

  saveSlotState();
  const btn = document.getElementById("processBtn");
  btn.disabled = true;
  document.getElementById("processStatus").innerHTML =
    '<div class="spinner"></div><span class="status-text">Processing ' + parts.length + ' questionnaire(s)... (~20s)</span>';

  try {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
        "anthropic-dangerous-direct-browser-access": "true"
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 4000,
        system: SYSTEM_PROMPT,
        messages: [{ role: "user", content: parts.join("\n\n") }]
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || "API error " + res.status);

    const rawText = data.content.map(b => b.text || "").join("");
    const clean = rawText.replace(/```json[\s\S]*?```|```[\s\S]*?```/g, m => m.replace(/```json|```/g, "")).trim();
    const jsonStart = clean.indexOf("{");
    const jsonEnd = clean.lastIndexOf("}");
    if (jsonStart === -1 || jsonEnd === -1) throw new Error("No JSON found in AI response");
    extractedData = JSON.parse(clean.slice(jsonStart, jsonEnd + 1));

    // Persist so panel reloads don't lose the processed data
    chrome.storage.local.set({ extractedData: JSON.stringify(extractedData) });

    renderChecklist(extractedData.checklist, extractedData.language);
    renderPreview(extractedData.formatted_text);
    renderProgressList(extractedData.myle_data);
    renderSectionToggles(extractedData.myle_data);
    goTo(1);
    setStatus("processStatus", "", "");

  } catch (err) {
    setStatus("processStatus", "Error: " + err.message, "error");
    console.error("KARDEX AI error:", err);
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
  ["gynecological","medical_history","medication_symptom","womens_symptoms","lifestyle"].forEach(k => {
    const present = checklist[k];
    const lbl = (lang === "fr") ? QUESTIONNAIRE_LABELS[k].fr : QUESTIONNAIRE_LABELS[k].en;
    const div = document.createElement("div");
    div.className = "check-item " + (present ? "present" : "missing");
    div.textContent = (present ? "✅ " : "❗ ") + lbl;
    container.appendChild(div);
  });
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
        const D = { XS: 350, S: 600, M: 1000, SAVE: 2200 };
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
            // Panel is still open (Save[+] was used) — just wait for form to reset
            log("Panel still open after Save[+], waiting for reset...");
            await sleep(D.M);
            return true;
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
          for (let attempt = 0; attempt < 20; attempt++) {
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
          if (c) { c.click(); await sleep(D.M); }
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
              inp.focus(); reactSet(inp, item.diagnosis); await sleep(D.S);
              await fillDesc(item.description);
              await selectRadio(RADIO[key]);
              await clickSave(!isLast);
              if (!isLast) {
                await sleep(D.S);
                await openSection(CYMAP[key]);
                await sleep(D.M);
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
              reactSet(famDiag, item.condition);
              await sleep(D.L);

              // Click first autocomplete suggestion (span.pointer or span:not([class]))
              let famConfirmed = false;
              for (let w = 0; w < 20; w++) {
                const pointerSpan = document.querySelector(".fmp-autocomplete span.pointer");
                if (pointerSpan && pointerSpan.offsetParent !== null) {
                  pointerSpan.click(); await sleep(D.M); famConfirmed = true;
                  log("  Family ICD selected: " + pointerSpan.textContent.trim().slice(0,40)); break;
                }
                const fmp = document.querySelector(".fmp-autocomplete");
                if (fmp && fmp.offsetParent !== null) {
                  const spans = fmp.querySelectorAll("span:not([class])");
                  for (const sp of spans) {
                    if (sp.offsetParent !== null) {
                      sp.click(); await sleep(D.M); famConfirmed = true;
                      log("  Family span selected: " + sp.textContent.trim().slice(0,40)); break;
                    }
                  }
                }
                if (famConfirmed) break;
                await sleep(200);
              }
              if (!famConfirmed) log("  Family: no autocomplete appeared for: " + item.condition);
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
        const social = d.social_habits || [];
        if (social.length) {
          progress("social_habits","opening...","running","Opening Social Habits...");
          await openSection(CYMAP.social_habits);

          for (let i = 0; i < social.length; i++) {
            const item = social[i]; const isLast = i === social.length - 1;
            progress("social_habits",(i+1)+"/"+social.length,"running","  -> "+item.habit);
            try {
              // Wait for panel to fully load
              await sleep(D.M);
              const socialInp = await waitForEl("risk-factor-input");
              if (!socialInp) { log("  Social: input never appeared"); continue; }
              log("  Social: input found, scrolling into view");

              // Scroll into view and wait
              socialInp.scrollIntoView({ block: "center" });
              await sleep(D.M);

              // Tab 5 times from the [+] button area to reach the input
              // (confirmed by user that tab 5x reaches the right field)
              for (let t = 0; t < 5; t++) {
                document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Tab", keyCode: 9, which: 9 }));
                document.activeElement.dispatchEvent(new KeyboardEvent("keyup",   { bubbles: true, key: "Tab", keyCode: 9, which: 9 }));
                await sleep(200);
                log("  Tab " + (t+1) + " -> focused: " + (document.activeElement.getAttribute("data-cy") || document.activeElement.tagName));
              }

              // Now type into whatever is focused
              const activeInp = document.activeElement;
              log("  Active after tabs: " + activeInp.tagName + " " + activeInp.getAttribute("data-cy") + " " + activeInp.className?.slice(0,30));
              if (activeInp && (activeInp.tagName === "INPUT" || activeInp.tagName === "TEXTAREA")) {
                activeInp.value = "";
                activeInp.dispatchEvent(new Event("input", { bubbles: true }));
                await sleep(D.XS);
                reactSet(activeInp, item.habit);
                await sleep(D.M);
                log("  Typed into active element: " + item.habit.slice(0,30));
              } else {
                // Fallback: use the found input directly
                socialInp.click(); socialInp.focus(); await sleep(D.S);
                reactSet(socialInp, item.habit); await sleep(D.M);
                log("  Typed via fallback: " + item.habit.slice(0,30));
              }

              // Press Tab to confirm text and enable Save (confirmed working by user)
              document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Tab", keyCode: 9, which: 9 }));
              document.activeElement.dispatchEvent(new KeyboardEvent("keyup",   { bubbles: true, key: "Tab", keyCode: 9, which: 9 }));
              await sleep(D.M);
              log("  Social confirmed via Tab");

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
        const meds = d.active_medications || [];
        if (meds.length) {
          progress("active_medications","opening...","running","Opening Active Medications...");
          await openSection(CYMAP.active_medications);

          for (let i = 0; i < meds.length; i++) {
            const item = meds[i]; const isLast = i === meds.length - 1;
            progress("active_medications",(i+1)+"/"+meds.length,"running","  -> "+item.name);
            try {
              // Wait for medication panel to open fully
              // The med field is: VIS, class="form-control", NO data-cy, NO placeholder
              // Index 6 confirmed by visual highlight test
              await sleep(D.L); // longer wait for panel to fully render
              let medInp = null;
              // Poll until we find the right input
              for (let pw = 0; pw < 10; pw++) {
                const allInputs = document.querySelectorAll("input");
                for (const inp of allInputs) {
                  if (inp.offsetParent === null) continue;
                  if (inp.getAttribute("data-cy")) continue;
                  if (inp.classList.contains("fullWidth")) continue;
                  if (inp.classList.contains("k-input")) continue;
                  if (inp.classList.contains("Checkbox_sm__LhvyJ")) continue;
                  if (inp.type === "checkbox") continue;
                  if (inp.placeholder) continue; // skip any with placeholder
                  if (inp.className === "form-control") {
                    medInp = inp;
                    log("  Med input found at poll " + pw + ": class=" + inp.className);
                    break;
                  }
                }
                if (medInp) break;
                await sleep(300);
              }
              if (!medInp) log("  Med: could not find form-control input");
              if (medInp) {
                medInp.click();
                medInp.focus();
                await sleep(D.S);
                // Type medication name
                reactSet(medInp, item.name);
                await sleep(D.M);

                // Click at: right edge of page at same Y as input (avoids hitting input or save)
                const medRect = medInp.getBoundingClientRect();
                // Use fixed X=1200 (far right, confirmed blank area) and input's Y
                const cx = 1200;
                const cy = medRect.y + medRect.height / 2;
                const hitEl = clickAt(cx, cy);
                await sleep(D.M);
                log("  Med confirmed at " + Math.round(cx) + "," + Math.round(cy) + " hit: " + hitEl);

                // Fill Instructions textarea with dosage/frequency/route details
                const medDetails = [
                  item.dosage ? "Dosage: " + item.dosage : null,
                  item.frequency ? "Fréquence: " + item.frequency : null,
                  item.route ? "Route: " + item.route : null,
                  item.instructions || null
                ].filter(Boolean).join(" | ");
                if (medDetails) {
                  const instrTA = document.querySelector("textarea");
                  if (instrTA && instrTA.offsetParent !== null) {
                    instrTA.click(); instrTA.focus();
                    reactSet(instrTA, medDetails);
                    await sleep(D.XS);
                    log("  Med details: " + medDetails.slice(0, 50));
                  }
                }
              } else {
                const focused = document.activeElement;
                if (focused && focused.tagName === "INPUT") {
                  reactSet(focused, item.name);
                  await sleep(D.M);
                  const banner3b = document.querySelector('.row.patient-banner');
                  if (banner3b) { banner3b.click(); await sleep(D.S); }
                  log("  Med name via activeElement: " + item.name);
                } else log("  Medications: no input found");
              }

              // Dosage — scope to BaseMedicalItemsView container, find form-control without data-cy
              if (item.dosage) {
                const num = item.dosage.replace(/[^0-9.]/g, "");
                if (num) {
                  const medCont = document.querySelector('[class*="BaseMedicalItemsView_container"]') || document.body;
                  const fcInputs = medCont.querySelectorAll("input.form-control");
                  for (const inp of fcInputs) {
                    if (inp.offsetParent === null || inp.readOnly) continue;
                    if (inp.getAttribute("placeholder") === "yyyy-mm-dd") continue;
                    if (inp.getAttribute("data-cy")) continue;
                    inp.focus(); reactSet(inp, num); await sleep(D.XS);
                    log("  Dosage entered: " + num);
                    break;
                  }
                }
              }

              // Instructions — first textarea inside container
              if (item.instructions) {
                const medCont2 = document.querySelector('[class*="BaseMedicalItemsView_container"]') || document.body;
                const allTas = medCont2.querySelectorAll("textarea");
                for (const ta of allTas) {
                  if (ta.offsetParent !== null && !ta.readOnly) {
                    ta.focus(); reactSet(ta, item.instructions); await sleep(D.XS);
                    log("  Instructions entered");
                    break;
                  }
                }
              }
              await clickSave(!isLast);
              if (!isLast) {
                await sleep(D.M); // wait for panel to reset after Save[+]
                await openSection(CYMAP.active_medications);
                await sleep(D.M); // wait for new panel to render
              }
            } catch(err) { progress("active_medications","error","error","  Error: "+err.message); await cancelPanel(); }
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
