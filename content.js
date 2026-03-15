'use strict';

const D = { XS: 300, S: 500, M: 900, L: 1500, SAVE: 2000 };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function progress(section, status, cls, log) {
  chrome.runtime.sendMessage({ type: "KARDEX_PROGRESS", section, status, cls, log });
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
    setTimeout(() => { obs.disconnect(); reject(new Error(`Timeout: ${selector}`)); }, timeout);
  });
}

async function waitForVisible(selector, timeout = 8000) {
  const el = await waitFor(selector, timeout);
  await new Promise((resolve, reject) => {
    const check = () => { if (el.offsetParent !== null || el.offsetWidth > 0) resolve(el); else setTimeout(check, 80); };
    check();
    setTimeout(() => reject(new Error(`Not visible: ${selector}`)), timeout);
  });
  return el;
}

function reactSet(el, value) {
  const proto = el.tagName === "TEXTAREA"
    ? window.HTMLTextAreaElement.prototype
    : window.HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
  if (setter) setter.call(el, value);
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
}

async function clickSave(usePlus) {
  const sel = usePlus ? '[data-cy="medicalItems-savePlus"]' : '[data-cy="medicalItems-save"]';
  let btn = document.querySelector(sel);
  if (!btn || btn.disabled) btn = document.querySelector('[data-cy="medicalItems-save"]');
  if (btn && !btn.disabled) { btn.click(); await sleep(D.SAVE); return true; }
  throw new Error("Save button not found or disabled");
}

async function cancelPanel() {
  const cancel = document.querySelector('[data-cy="medicalItems-cancel"]');
  if (cancel) { cancel.click(); await sleep(D.M); }
}

async function waitForPanel() {
  return waitForVisible('[data-cy="medicalItems-diagnosis-search"]', 7000);
}

// Map section keys to their exact data-cy attribute values in MYLE
const DATA_CY_MAP = {
  "ACTIVE PROBLEMS":      "medicalSummary-ActiveProblems",
  "MEDICAL HISTORY":      "medicalSummary-MedicalHistory",
  "SURGICAL HISTORY":     "medicalSummary-SurgicalHistory",
  "PSYCHIATRIC HISTORY":  "medicalSummary-PsychiatricHistory",
  "OBSTETRICAL HISTORY":  "medicalSummary-ObstetricalHistory",
  "FAMILY HISTORY":       "medicalSummary-FamilyHistory",
  "SOCIAL HABITS":        "medicalSummary-SocialHabits",
  "ACTIVE MEDICATION":    "medicalSummary-ActiveMedication",
  "ACTIVE MEDICATIONS":   "medicalSummary-ActiveMedication",
};

async function openSection(labelText) {
  const key = labelText.toUpperCase();

  // Strategy 1: exact data-cy match from our map
  const dataCy = DATA_CY_MAP[key];
  console.log("[KARDEX] openSection:", key, "-> dataCy:", dataCy);
  if (dataCy) {
    const container = document.querySelector(`[data-cy="${dataCy}"]`);
    console.log("[KARDEX] container found:", !!container);
    if (container) {
      const btn = container.querySelector("button");
      console.log("[KARDEX] button found:", !!btn, btn?.className);
      if (btn) { btn.click(); return true; }
    }
  }

  // Strategy 2: fuzzy data-cy search — strip spaces and compare lowercase
  const needle = key.replace(/\s/g, "").toLowerCase();
  for (const el of document.querySelectorAll("[data-cy*='medicalSummary']")) {
    const cy = el.getAttribute("data-cy")?.replace(/\s/g, "").toLowerCase() || "";
    if (cy.includes(needle) || needle.includes(cy.replace("medicalsummary-", ""))) {
      const btn = el.querySelector("button");
      if (btn) { btn.click(); return true; }
    }
  }

  // Strategy 3: find by button class known from DevTools
  // Walk all summary containers and find one whose data-cy ends with a matching word
  const word = key.split(" ")[0].toLowerCase(); // e.g. "active", "medical", "family"
  for (const el of document.querySelectorAll("[data-cy^='medicalSummary']")) {
    if (el.getAttribute("data-cy")?.toLowerCase().includes(word)) {
      const btn = el.querySelector(".PlusIconButton_iconButton__igNzo, button");
      if (btn) { btn.click(); return true; }
    }
  }

  return false;
}

async function selectRadio(labelText) {
  for (const radio of document.querySelectorAll('input[type="radio"]')) {
    const lbl = radio.closest("label") || document.querySelector(`label[for="${radio.id}"]`);
    const text = (lbl?.textContent || radio.parentElement?.textContent || "").trim();
    if (text.toLowerCase().includes(labelText.toLowerCase())) {
      radio.click();
      await sleep(D.S);
      return true;
    }
  }
  return false;
}

async function fillDescription(text) {
  if (!text) return;
  const selectors = ['textarea[id*="description"]', 'textarea[name*="description"]', '[data-cy*="description"] textarea', 'textarea.form-control', 'textarea'];
  for (const sel of selectors) {
    const el = document.querySelector(sel);
    if (el && el.offsetParent !== null) { el.focus(); reactSet(el, text); await sleep(D.XS); return; }
  }
}

const SECTION_LABEL_MAP = {
  active_problems:     "ACTIVE PROBLEMS",
  medical_history:     "MEDICAL HISTORY",
  surgical_history:    "SURGICAL HISTORY",
  psychiatric_history: "PSYCHIATRIC HISTORY",
  obstetrical_history: "OBSTETRICAL HISTORY",
};

async function fillDiagnosisSection(key, items, radioLabel) {
  if (!items || items.length === 0) return;
  progress(key, "opening...", "running", `Opening ${radioLabel}...`);

  const opened = await openSection(SECTION_LABEL_MAP[key]);
  if (!opened) { progress(key, "error", "error", `✗ Could not open [+] for ${radioLabel}`); return; }
  await sleep(D.M);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const isLast = i === items.length - 1;
    progress(key, `${i + 1}/${items.length}`, "running", `  → ${item.diagnosis}`);
    try {
      const diagInput = await waitForPanel();
      diagInput.focus();
      reactSet(diagInput, item.diagnosis);
      await sleep(D.S);
      await fillDescription(item.description);
      await selectRadio(radioLabel);
      await clickSave(!isLast);
      if (!isLast) {
        await sleep(D.S);
        const reopened = await openSection(SECTION_LABEL_MAP[key]);
        if (!reopened) throw new Error("Could not reopen panel");
        await sleep(D.M);
      }
    } catch (err) {
      progress(key, "error", "error", `  ✗ "${item.diagnosis}": ${err.message}`);
      await cancelPanel();
    }
  }
  progress(key, "done ✓", "done", `✓ ${radioLabel} — ${items.length} entr${items.length > 1 ? "ies" : "y"}`);
}

const GTPALS_TITLES = { G: "gravida", T: "term", P: "premature", A: "abortion", L: "live", S: "stillbirth" };

async function fillGtpals(gtpals) {
  if (!gtpals) return;
  if (!Object.values(gtpals).some(v => v !== null && v !== undefined)) return;
  progress("obstetrical_history", "filling G/T/P/A/L/S...", "running", "  → Filling G/T/P/A/L/S fields...");

  // The GTPALS spans live inside the ObstetricalHistory section
  const obsSection = document.querySelector('[data-cy="medicalSummary-ObstetricalHistory"]');
  if (!obsSection) {
    progress("obstetrical_history", "running", "running", "  ⚠ Could not find Obstetrical History section for G/T/P/A/L/S");
    return;
  }

  for (const [letter, value] of Object.entries(gtpals)) {
    if (value === null || value === undefined) continue;
    const titleKey = GTPALS_TITLES[letter];
    if (!titleKey) continue;

    // Find span with matching title anywhere in document (they may render outside section)
    let targetSpan = null;
    for (const span of document.querySelectorAll("span[title]")) {
      const t = span.getAttribute("title")?.toLowerCase() || "";
      if (t.startsWith(titleKey)) { targetSpan = span; break; }
    }

    if (!targetSpan) {
      // Fallback: find by bold letter text inside obstetrical section
      for (const span of obsSection.querySelectorAll("span")) {
        if (span.textContent.trim() === letter) { targetSpan = span; break; }
      }
    }

    if (!targetSpan) { progress("obstetrical_history", "running", "running", `  ⚠ Could not find ${letter}`); continue; }

    targetSpan.click();
    await sleep(D.M);

    // Look for newly visible input
    let filled = false;
    const inputs = document.querySelectorAll('input[type="number"], input[type="text"]');
    for (const input of inputs) {
      if (input.offsetParent !== null && !input.readOnly && !input.disabled) {
        input.focus();
        reactSet(input, String(value));
        await sleep(D.S);
        input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
        input.dispatchEvent(new KeyboardEvent("keyup", { key: "Enter", bubbles: true }));
        input.blur();
        await sleep(D.S);
        filled = true;
        progress("obstetrical_history", "running", "running", `  → ${letter} = ${value}`);
        break;
      }
    }
    if (!filled) progress("obstetrical_history", "running", "running", `  ⚠ No input appeared for ${letter}`);
  }
}

async function fillFamilyHistory(items) {
  if (!items || items.length === 0) return;
  progress("family_history", "opening...", "running", "Opening Family History...");
  const opened = await openSection("FAMILY HISTORY");
  if (!opened) { progress("family_history", "error", "error", "✗ Could not open Family History [+]"); return; }
  await sleep(D.M);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const isLast = i === items.length - 1;
    progress("family_history", `${i + 1}/${items.length}`, "running", `  → ${item.member}: ${item.condition}`);
    try {
      const diagInput = await waitForPanel();
      diagInput.focus();
      reactSet(diagInput, `${item.member}: ${item.condition}`);
      await sleep(D.S);
      await clickSave(!isLast);
      if (!isLast) {
        await sleep(D.S);
        const reopened = await openSection("FAMILY HISTORY");
        if (!reopened) throw new Error("Could not reopen Family History");
        await sleep(D.M);
      }
    } catch (err) {
      progress("family_history", "error", "error", `  ✗ ${err.message}`);
      await cancelPanel();
    }
  }
  progress("family_history", "done ✓", "done", `✓ Family History — ${items.length} entr${items.length > 1 ? "ies" : "y"}`);
}

async function fillSocialHabits(items) {
  if (!items || items.length === 0) return;
  progress("social_habits", "opening...", "running", "Opening Social Habits...");
  const opened = await openSection("SOCIAL HABITS");
  if (!opened) { progress("social_habits", "error", "error", "✗ Could not open Social Habits [+]"); return; }
  await sleep(D.M);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const isLast = i === items.length - 1;
    progress("social_habits", `${i + 1}/${items.length}`, "running", `  → ${item.habit}`);
    try {
      const diagInput = await waitForPanel();
      diagInput.focus();
      reactSet(diagInput, item.habit);
      await sleep(D.S);
      await fillDescription(item.detail);
      await clickSave(!isLast);
      if (!isLast) {
        await sleep(D.S);
        const reopened = await openSection("SOCIAL HABITS");
        if (!reopened) throw new Error("Could not reopen Social Habits");
        await sleep(D.M);
      }
    } catch (err) {
      progress("social_habits", "error", "error", `  ✗ ${err.message}`);
      await cancelPanel();
    }
  }
  progress("social_habits", "done ✓", "done", `✓ Social Habits — ${items.length} entr${items.length > 1 ? "ies" : "y"}`);
}

async function fillMedications(items) {
  if (!items || items.length === 0) return;
  progress("active_medications", "opening...", "running", "Opening Active Medications...");
  let opened = await openSection("ACTIVE MEDICATION");
  if (!opened) opened = await openSection("ACTIVE MEDICATIONS");
  if (!opened) { progress("active_medications", "error", "error", "✗ Could not open Medications [+]"); return; }
  await sleep(D.M);

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const isLast = i === items.length - 1;
    progress("active_medications", `${i + 1}/${items.length}`, "running", `  → ${item.name}`);
    try {
      const diagInput = await waitForPanel();
      diagInput.focus();
      reactSet(diagInput, item.name);
      await sleep(D.S);
      const descParts = [
        item.route ? `Route: ${item.route}` : null,
        item.dosage ? `Dosage: ${item.dosage}` : null,
        item.frequency ? `Frequency: ${item.frequency}` : null,
        item.instructions ? `Instructions: ${item.instructions}` : null,
      ].filter(Boolean);
      if (descParts.length > 0) await fillDescription(descParts.join("\n"));
      await clickSave(!isLast);
      if (!isLast) {
        await sleep(D.S);
        let reopened = await openSection("ACTIVE MEDICATION");
        if (!reopened) reopened = await openSection("ACTIVE MEDICATIONS");
        if (!reopened) throw new Error("Could not reopen Medications");
        await sleep(D.M);
      }
    } catch (err) {
      progress("active_medications", "error", "error", `  ✗ "${item.name}": ${err.message}`);
      await cancelPanel();
    }
  }
  progress("active_medications", "done ✓", "done", `✓ Active Medications — ${items.length} entr${items.length > 1 ? "ies" : "y"}`);
}

// ─── MAIN ORCHESTRATOR ───────────────────────────────────────────────────────
// Listen via both window event (injected) and chrome message (fallback)
async function runFill(d) {
  try {
    const diagSections = [
      { key: "active_problems",     radio: "Active Problems" },
      { key: "medical_history",     radio: "Past Medical History" },
      { key: "surgical_history",    radio: "Surgical History" },
      { key: "psychiatric_history", radio: "Psychiatric History" },
      { key: "obstetrical_history", radio: "Obstetrical History" },
    ];
    for (const sec of diagSections) {
      const items = d[sec.key];
      if (items && items.length > 0) { await fillDiagnosisSection(sec.key, items, sec.radio); await sleep(D.M); }
    }
    if (d.obstetrical_gtpalss) { await fillGtpals(d.obstetrical_gtpalss); await sleep(D.M); }
    if (d.family_history?.length > 0) { await fillFamilyHistory(d.family_history); await sleep(D.M); }
    if (d.social_habits?.length > 0) { await fillSocialHabits(d.social_habits); await sleep(D.M); }
    if (d.active_medications?.length > 0) { await fillMedications(d.active_medications); }
    chrome.runtime.sendMessage({ type: "KARDEX_DONE" }).catch(() => {});
  } catch (err) {
    chrome.runtime.sendMessage({ type: "KARDEX_ERROR", message: err.message }).catch(() => {});
  }
}

// Guard: only run once per injection
if (!window.__kardexListenerAttached) {
  window.__kardexListenerAttached = true;

  // Window event — triggered by executeScript from sidepanel
  window.addEventListener("KARDEX_START", async () => {
    if (window.__kardexData) await runFill(window.__kardexData);
  });

  // Chrome message — fallback
  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (msg.type === "KARDEX_FILL") {
      runFill(msg.data);
      sendResponse({ ok: true });
    }
    return true;
  });

  // Poll fallback: if data was set before listener attached, run immediately
  if (window.__kardexData && !window.__kardexRunning) {
    window.__kardexRunning = true;
    setTimeout(() => runFill(window.__kardexData), 100);
  }
}

// Signal to sidepanel that content script is alive
chrome.runtime.sendMessage({ type: "CONTENT_READY" }).catch(() => {});
