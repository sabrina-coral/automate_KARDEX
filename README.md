The KARDEX Autofill Chrome extension automates the transcription of patient questionnaire responses from the **Coral health app** directly into the **MYLE KARDEX** electronic medical record system.

Instead of manually reading each questionnaire and typing entries into MYLE one by one, this extension:

- Reads all 5 Coral questionnaires at once
- Sends them to an AI (Claude by Anthropic) for structured extraction
- Displays a formatted review of the extracted data
- Automatically fills every section of the patient's MYLE KARDEX

> ⏱ **Time savings:** With this extension: 3–5 minutes. Can keep working on a different window at the same time. 
Supports **French and English** questionnaires — output language matches input language.
> 

---

## Requirements

- Google Chrome browser (desktop)
- Access to Coral health app patient questionnaires
- Access to MYLE KARDEX (`coralhealth.medfarsolutions.com`)
- Anthropic API key — obtainable at [console.anthropic.com](https://console.anthropic.com/)
- The extension installed in Chrome (Developer mode)

---

## Installation

### Step 1 — Download the Extension

Download the `kardex-extension-v3.zip` file and unzip it to a **permanent folder** on your computer (e.g. `Documents/kardex-extension`). Do not move or delete this folder after installing.

### Step 2 — Enable Developer Mode in Chrome

- Open Chrome and go to: `chrome://extensions`
- Toggle on **Developer mode** (top right corner)

### Step 3 — Load the Extension

- Click **Load unpacked**
- Select the unzipped `kardex-extension` folder
- The KARDEX Autofill icon will appear in your Chrome toolbar

### Step 4 — Pin the Extension

- Click the puzzle piece icon in the Chrome toolbar
- Find KARDEX Autofill and click the **pin icon**

---

## Standard Operating Procedure

Follow these steps for each patient in order.

| Step | Action | Details |
| --- | --- | --- |
| **1** | Open the patient in MYLE | Navigate to `coralhealth.medfarsolutions.com`, find the patient, and open their KARDEX page. Keep this tab open. |
| **2** | Open Coral questionnaires | In a separate tab, open the patient's completed questionnaires in the Coral health app. |
| **3** | Open the extension | Click the KARDEX Autofill icon in your Chrome toolbar. The side panel will open. |
| **4** | Enter your API key | On first use, enter your Anthropic API key. It is saved locally and only needs to be entered once. |
| **5** | Paste questionnaires | Paste the text of all 5 Coral questionnaires into their respective slots in Step 1 of the extension. |
| **6** | Process with AI | Click **Process with AI →**. Claude AI extracts all relevant medical data. Takes 10–20 seconds. |
| **7** | Review extracted data | Step 2 shows a formatted preview of everything that will be entered into MYLE. Review carefully. Use the **section checkboxes** to deselect any sections you don't want to fill. |
| **8** | Switch to MYLE tab | Click on the MYLE KARDEX tab so it is the active tab. The patient's KARDEX must be visible on screen. |
| **9** | Click Fill MYLE | Click **Fill MYLE now →** in the extension panel. Watch as the extension automatically fills each section. |
| **10** | Verify entries | After the fill completes, review the KARDEX to confirm all entries are correct. Make any manual corrections needed. |

---

## Data Mapping — Questionnaire to KARDEX

| Coral Questionnaire | MYLE KARDEX Section | Notes |
| --- | --- | --- |
| Symptômes de la santé de la femme | **Active Problems** | All symptom categories with scale (0–4) |
| Historique gynécologique | **Obstetrical History** | Menstrual status, cycles, SPM/PMS |
| Antécédents médicaux | **Medical History** | All True/positive conditions |
| Antécédents chirurgicaux | **Surgical History** | With year and details |
| Antécédents familiaux | **Family History** | ICD-10 searchable terms required |
| Historique reproductif | **Obstetrical History (GTPALS)** | G/T/P/A/L/S values |
| Médicaments — medications/supplements | **Active Medications** | Name, dosage, frequency, route |
| Médicaments — Gestion des symptômes | **Social Habits** | Traitements alternatifs + Nouvelles approches |
| Mode de vie et habitudes | **Social Habits** | One entry per category |

---

## Section-by-Section Details

### Active Problems

Source: **Women's Health Symptoms questionnaire only.** No other data goes here.

- First entry is always the symptom scale legend (0–4)
- One entry per symptom category (Vasomoteurs, Neurologiques, Cardiovasculaires, etc.)
- Each symptom listed on its own line with score out of 4
- *Pas du tout / Not at all* responses are omitted

### Medical History

Source: **Antécédents médicaux** — all True/positive medical conditions only.

- Covers: cardiovascular, neurological, GI, metabolic, respiratory, skin, mental health
- Only positive (True) answers included
- Surgical, family, and obstetrical sections excluded here

### Surgical History

Source: **Antécédents chirurgicaux** section.

- Each procedure entered separately with year and details

### Obstetrical History

Source: **Historique gynécologique** + reproductive section of Antécédents médicaux.

- Menstrual status and cycle details
- SPM/PMS symptoms if present
- Pregnancy and delivery history
- GTPALS values (G=total pregnancies, T=term, P=premature, A=abortions, L=living, S=stillbirths)

### Family History

Source: **Antécédents familiaux**.

- Member relationship mapped to English dropdown values automatically
- Diagnosis must be an ICD-10 searchable medical term in English
- AI converts French terms automatically (Père→Father, Mère→Mother, Frère→Brother, etc.)
- If no exact ICD match found, the system tries a simplified search term

### Social Habits

Source: **Mode de vie et habitudes** + **Gestion des symptômes** section of the Medications questionnaire.

Entries created in this order:

1. **Traitements alternatifs** — what was tried, symptoms targeted, what worked, effectiveness rating
2. **Nouvelles approches** — openness to new approaches, interests, support needs
3. **Echelles mode de vie** — scale legend
4. **Santé générale** — health rating, fatigue
5. **Sommeil** — hours, quality, schedule
6. **Bien-être mental** — mental health, mood, stress, concentration
7. **Activité physique** — frequency, duration, types
8. **Nutrition** — diet, meals, water, satisfaction
9. **Substances** — caffeine, alcohol, tobacco

### Active Medications

Source: **Medications questionnaire** — medications and supplements sections only.

- Medication/supplement name typed into the medication field
- Dosage, frequency, route, and instructions entered in the instructions field

---

## Using Section Toggles

In Step 2 (Review), each KARDEX section has a checkbox. You can:

- **Uncheck** sections you don't want to fill (e.g. already filled manually)
- Use **Select all** or **None** buttons to quickly toggle all sections
- Re-run Fill MYLE as many times as needed with different sections selected

> 💡 **Tip — Reprocessing a single section:**
If one section didn't fill correctly, uncheck all other sections in Step 2, leave only the problem section checked, then click Fill MYLE again. No need to re-paste questionnaires or re-run AI — the data is already saved from the previous run.
> 

---

## Test Mode

The extension includes a **🧪 Test Mode** button that fills the KARDEX with sample data without calling the AI. Use this to:

- Verify the extension is working correctly after installation
- Test on a demo patient before using with real patients
- Troubleshoot section-specific issues

---

## Troubleshooting

### Extension not appearing in Chrome

- Ensure Developer mode is enabled in `chrome://extensions`
- Verify the correct folder was selected during Load unpacked
- Try removing and re-adding the extension

### AI processing fails

- Check that your Anthropic API key is correct
- Ensure at least one questionnaire slot has content pasted
- Check your internet connection

### Section not filling / Save button disabled

- Make sure the MYLE KARDEX patient page is the **active tab**
- Ensure the patient's KARDEX is open (not the search page)
- Try scrolling the MYLE page so the relevant section is visible on screen

### Family History — wrong ICD code selected

- The system selects the first ICD-10 autocomplete result for the condition
- If the wrong code is selected, manually correct it in MYLE after the fill
- Using specific medical terminology in questionnaire answers improves accuracy

### Social Habits — text going to wrong field

- This can occur if the MYLE page is slow to load
- Use section toggles to re-run only Social Habits
- If the problem persists, enter Social Habits manually for that patient

---

## Privacy & Data Handling

- Questionnaire text is sent to the **Anthropic API** for AI processing
- The API key is stored locally in your browser only — never transmitted
- No patient data is stored permanently by the extension
- Extracted data is kept in Chrome local storage only for the current session
- Ensure your use of this extension complies with your clinic's privacy policies and applicable regulations (HIPAA, PIPEDA, etc.)

---

*KARDEX Autofill Extension — For internal clinic use only — Always verify AI-extracted data before saving*
