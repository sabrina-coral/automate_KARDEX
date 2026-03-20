'use strict';

// ── CORAL QUESTIONNAIRE PARSER ─────────────────────────────────────────────
// Replaces API processing for all structured data.
// Only family history free text uses the API (for ICD-10 normalization).

// ── HELPERS ────────────────────────────────────────────────────────────────

function detectLanguage(text) {
  // Count French vs English keywords to determine language
  const frMatches = (text.match(/péri-ménopause|antécédents|gynécologique|habitudes|médicaments|veuillez|questionnaire sur|ménopause|douleur/gi) || []).length;
  const enMatches = (text.match(/menopause|questionnaire on|symptoms|lifestyle|medications|please|history|health/gi) || []).length;
  return frMatches > enMatches ? 'fr' : 'en';
}

function parseLines(text) {
  const raw = text.split('\n').map(l => l.trim());
  // Join Q: lines that continue on the next line (next line doesn't start with A:, Q:, or is ALL-CAPS)
  const result = [];
  for (let i = 0; i < raw.length; i++) {
    if (raw[i].startsWith('Q:')) {
      let q = raw[i];
      while (i + 1 < raw.length) {
        const next = raw[i + 1];
        if (next.startsWith('A:') || next.startsWith('Q:') || next === '') break;
        if (next === next.toUpperCase() && next.length > 3 && /[A-ZÀ-Ÿ]{3,}/.test(next)) break;
        q += ' ' + next;
        i++;
      }
      result.push(q);
    } else {
      result.push(raw[i]);
    }
  }
  return result;
}

function getAnswer(lines, questionFragment) {
  for (let i = 0; i < lines.length - 1; i++) {
    if (lines[i].startsWith('Q:') && lines[i].toLowerCase().includes(questionFragment.toLowerCase())) {
      const ans = lines[i + 1];
      if (ans.startsWith('A:')) return ans.slice(2).trim();
    }
  }
  return null;
}

function isNoAnswer(val, lang) {
  if (!val) return true;
  const noans = lang === 'fr' ? ['pas de réponse', 'aucune réponse', 'no answer'] : ['no answer', 'pas de réponse'];
  return noans.some(n => val.toLowerCase().includes(n));
}

function scaleEN(word) {
  return { 'not at all': 0, 'a little': 1, 'moderately': 2, 'often': 3, 'extremely': 4,
           'never': 0, 'rarely': 1, 'sometimes': 2, 'always': 4,
           'minimal': 1, 'minor': 2, 'moderate': 3, 'significant': 4, 'severe': 5,
           'very poor': 1, 'poor': 2, 'fair': 3, 'good': 4, 'excellent': 5,
           'average': 3, 'not at all satisfied': 1, 'slightly': 2, 'somewhat': 3, 'mostly': 4, 'very': 5 }[word.toLowerCase()] ?? null;
}

function scaleFR(word) {
  return { 'pas du tout': 0, 'un peu': 1, 'modérément': 2, 'souvent': 3, 'extrêmement': 4,
           'jamais': 0, 'rarement': 1, 'parfois': 2, 'toujours': 4,
           'minimal': 1, 'mineur': 2, 'modéré': 3, 'significatif': 4, 'sévère': 5,
           'très médiocre': 1, 'médiocre': 2, 'correcte': 3, 'bonne': 4, 'excellente': 5,
           'moyenne': 3, 'légèrement': 2, 'quelque peu': 3, 'principalement': 4 }[word.toLowerCase()] ?? null;
}

function getScale(val, lang) {
  const s = lang === 'fr' ? scaleFR(val) : scaleEN(val);
  return s !== null ? s : '?';
}

function getLinesUntilNextSection(lines, startIdx) {
  const result = [];
  for (let i = startIdx; i < lines.length; i++) {
    const l = lines[i];
    if (l === l.toUpperCase() && l.length > 3 && !l.startsWith('Q:') && !l.startsWith('A:') && /[A-ZÀ-Ÿ]{3,}/.test(l)) break;
    result.push(l);
  }
  return result;
}

function cleanAnswer(text) {
  // Strip markdown bold/italic markers that patients sometimes use
  return text.replace(/\*\*/g, '').replace(/\*/g, '').trim();
}

function getMultilineAnswer(lines, startIdx) {
  // Collects A: line and continuation lines until next Q: or section header
  // Preserves newlines. Allows blank lines within answers (stops on next Q: or ALL-CAPS header)
  const result = [];
  let i = startIdx;
  if (i >= lines.length) return '';
  const firstLine = lines[i];
  if (firstLine.startsWith('A:')) {
    const v = cleanAnswer(firstLine.slice(2).trim());
    if (v) result.push(v);
    i++;
  }
  let consecutiveBlanks = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (l.startsWith('Q:') || l.startsWith('A:')) break;
    // Stop at ALL-CAPS section header (not a continuation line)
    if (l.trim() && l.trim() === l.trim().toUpperCase() && l.trim().length > 3 && /[A-ZÀ-Ÿ]{3,}/.test(l)) break;
    if (l.trim()) {
      result.push(cleanAnswer(l.trim()));
      consecutiveBlanks = 0;
    } else {
      // Allow up to 2 consecutive blank lines inside an answer
      consecutiveBlanks++;
      if (consecutiveBlanks <= 2 && result.length > 0) result.push('');
    }
    i++;
  }
  return result.join('\n').trim();
}

// ── WOMEN'S HEALTH SYMPTOMS ────────────────────────────────────────────────

function parseWomensSymptoms(text, lang) {
  const lines = parseLines(text);
  const scale_legend = lang === 'fr'
    ? '0=Pas du tout\n1=Un peu\n2=Modérément\n3=Souvent\n4=Extrêmement'
    : '0=Not at all\n1=A little\n2=Moderately\n3=Often\n4=Extremely';

  const categories_en = [
    'VASOMOTOR SYMPTOMS', 'CARDIOVASCULAR SYMPTOMS', 'NEUROLOGICAL SYMPTOMS',
    'SLEEP DISTURBANCES', 'GYNECOLOGICAL AND SEXUAL HEALTH SYMPTOMS',
    'URINARY SYMPTOMS', 'GASTROINTESTINAL SYMPTOMS', 'MUSCULOSKELETAL SYMPTOMS',
    'SKIN AND HAIR SYMPTOMS', 'EMOTIONAL AND PSYCHOLOGICAL SYMPTOMS', 'IMPACT ON LIFE'
  ];
  const categories_fr = [
    'SYMPTÔMES VASOMOTEURS', 'SYMPTÔMES CARDIOVASCULAIRES', 'SYMPTÔMES NEUROLOGIQUES',
    'PERTURBATIONS DU SOMMEIL', 'SYMPTÔMES DE SANTÉ GYNÉCOLOGIQUE ET SEXUELLE',
    'SYMPTÔMES URINAIRES', 'SYMPTÔMES GASTRO-INTESTINAUX', 'SYMPTÔMES MUSCULOSQUELETTIQUES',
    'SYMPTÔMES CUTANÉS ET CAPILLAIRES', 'SYMPTÔMES ÉMOTIONNELS ET PSYCHOLOGIQUES', 'IMPACT SUR LA VIE'
  ];

  const categories = lang === 'fr' ? categories_fr : categories_en;
  const noAnswers_en = ['not at all', 'pas du tout'];
  const results = [{ diagnosis: lang === 'fr' ? 'Échelle des symptômes' : 'Symptom Scale', description: scale_legend }];
  const formatted = [];

  for (const cat of categories) {
    const idx = lines.findIndex(l => l.toUpperCase().includes(cat.toUpperCase().slice(0, 15)));
    if (idx === -1) continue;

    const symptoms = [];
    let i = idx + 1;
    while (i < lines.length) {
      const l = lines[i];
      // Stop at next category
      if (categories.some(c => l.toUpperCase().includes(c.toUpperCase().slice(0, 15))) && l !== lines[idx]) break;
      if (l.startsWith('Q:')) {
        const question = l.slice(2).trim();
        if (i + 1 < lines.length && lines[i + 1].startsWith('A:')) {
          const ans = lines[i + 1].slice(2).trim();
          const ansLow = ans.toLowerCase();
          if (!noAnswers_en.some(n => ansLow.includes(n))) {
            const score = getScale(ans, lang);
            symptoms.push(`${question} – ${ans} ${score}/4`);
          }
        }
      }
      i++;
    }

    if (symptoms.length > 0) {
      const catName = cat.split(' ').map(w => w.charAt(0) + w.slice(1).toLowerCase()).join(' ');
      results.push({ diagnosis: catName, description: symptoms.join('\n') });
      formatted.push(`**${catName}**\n${symptoms.join('\n')}`);
    }
  }

  return { myle: results, formatted: formatted.join('\n\n') };
}

// ── MEDICAL HISTORY ────────────────────────────────────────────────────────

function parseMedicalHistory(text, lang) {
  const lines = parseLines(text);
  // Coral questionnaires always use English True/False regardless of language
  const trueVal = 'true';
  const falseVal = 'false';
  const noAns = lang === 'fr' ? 'pas de réponse' : 'no answer';

  const medical = [];
  const surgical = [];
  const psychiatric = [];
  const family_raw = { text: '', mother_menopause: '' };
  const obstetrical = [];
  let gtpals = { G: null, T: null, P: null, A: null, L: null, S: null };

  // Use keyword matching on section content words (not prefix slices)
  function sectionIs(lUpper, keywords) {
    return keywords.some(k => lUpper.includes(k.toUpperCase()));
  }

  let inSkip = true;
  let inPsych = false;
  let currentSection = '';

  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const lUpper = l.toUpperCase();

    // Detect section headers (all caps lines)
    if (l === l.toUpperCase() && l.length > 3 && /[A-ZÀ-Ÿ]{3,}/.test(l) && !l.startsWith('Q:') && !l.startsWith('A:')) {
      // Psychiatric sections
      inPsych = false; // Mental health goes to medical history, not psychiatric
      // Skip sections (handled elsewhere)
      const isSkip = sectionIs(lUpper, [
        'CHIRURGICAUX', 'SURGICAL HISTORY',
        'FAMILIAUX', 'FAMILY MEDICAL',
        'REPRODUCTIVE HISTORY', 'SANTÉ REPRODUCTIVE',
        'LAB TEST', 'TESTS DE LABORATOIRE',
        'CANCER'
      ]);
      // Valid medical content sections
      const isMedical = sectionIs(lUpper, [
        'CARDIOVASCULAIRE', 'CARDIOVASCULAR',
        'HÉMATOLOG', 'HEMATOLOG',
        'NEUROLOG',
        'GASTRO',
        'MUSCULOSQUEL', 'MUSCULOSKELETAL',
        'UROGYNÉC', 'UROGYNEC',
        'MÉTABOLIQUE', 'METABOLIC',
        'RESPIRATOIRE', 'RESPIRATORY',
        'INTÉGUMENTAIRE', 'INTEGUMENTARY',
        'AUTRES DIAGNOSTICS', 'OTHER MEDICAL',
        'MENTAL HEALTH', 'SANTÉ MENTALE'
      ]);
      inSkip = isSkip || (!isMedical && !inPsych);
      if (inPsych) inSkip = false;
      currentSection = l;
      continue;
    }

    if (inSkip) continue;

    if (l.startsWith('Q:') && i + 1 < lines.length && lines[i + 1].startsWith('A:')) {
      const ans = lines[i + 1].slice(2).trim();
      const ansLow = ans.toLowerCase();

      // True/False checkbox conditions
      if (ansLow === 'true' || ansLow === 'vrai') {
        const condition = l.slice(2).trim();
        if (condition.length > 5 && !condition.toLowerCase().includes('please') && !condition.toLowerCase().includes('veuillez')) {
          if (inPsych) {
            medical.push({ diagnosis: condition, description: '' });
          } else {
            medical.push({ diagnosis: condition, description: '' });
          }
        }
      }

      // Free-text "other conditions"
      const ql = l.toLowerCase();
      const isOtherDiagQ = ql.includes('veuillez indiquer si vous') || ql.includes('please indicate if you') || ql.includes('autres problèmes');
      const isFreeTextQ = ql.includes('veuillez') || ql.includes('please list') || ql.includes('please indicate');
      
      if (isOtherDiagQ && ans && !isNoAnswer(ans, lang) && ansLow !== 'true' && ansLow !== 'false') {
        // "Autres diagnostics" — keep as single block entry (don't split)
        const cleanAns = ans.replace(/\*\*/g, '').replace(/\*/g, '').trim();
        medical.push({ diagnosis: cleanAns.split('\n')[0].replace(/^[-:]\s*/, '').slice(0, 80), description: cleanAns });
      } else if (isFreeTextQ && ans && !isNoAnswer(ans, lang) && ansLow !== 'true' && ansLow !== 'false' && ansLow !== 'vrai' && ansLow !== 'faux') {
        const cleanAns = ans.replace(/\*\*/g, '').replace(/\*/g, '').trim();
        // Add as description to last condition, or standalone if already has description
        if (medical.length > 0 && !medical[medical.length - 1].description) {
          medical[medical.length - 1].description = cleanAns;
        } else {
          medical.push({ diagnosis: cleanAns, description: '' });
        }
      }
    }
  }

  // Surgical history
  const surgQ_en = 'Please indicate all past surgical procedures';
  const surgQ_fr = 'Veuillez indiquer toutes les interventions chirurgicales';
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('Q:') && (lines[i].includes(surgQ_en.slice(0, 20)) || lines[i].includes(surgQ_fr.slice(0, 20)))) {
      const ans = getMultilineAnswer(lines, i + 1);
      if (ans && !isNoAnswer(ans, lang)) {
        let surgeries = [];
        const trimmed = ans.trim();
        // Strategy 1: numbered list items (1- / 1. / 1) at start of lines)
        if (/^\d+[-\.\)]/m.test(trimmed)) {
          surgeries = trimmed.split(/\n(?=\d+[-\.\)])/).map(s => s.replace(/^\d+[-\.\)]\s*/, '').trim());
        }
        // Strategy 2: year-prefixed entries separated by semicolons
        else if (/\d{4}\s*:/.test(trimmed) && trimmed.includes(';')) {
          surgeries = trimmed.split(/;(?=\s*\d{4})/).map(s => s.trim());
        }
        // Strategy 3: multiple newlines
        else if (trimmed.split('\n').filter(l => l.trim().length > 5).length > 1) {
          surgeries = trimmed.split('\n').map(s => s.replace(/^[-*•]\s*/, '').trim());
        }
        // Strategy 4: semicolons only (no years, no newlines)
        else if (trimmed.includes(';') && trimmed.split(';').filter(s => s.trim().length > 5).length > 1) {
          surgeries = trimmed.split(';').map(s => s.trim());
        }
        // Strategy 5: prose — single entry
        else {
          surgeries = [trimmed];
        }
        surgeries
          .map(s => s.replace(/^[-*•]\s*/, '').trim())
          .filter(s => s.length > 3)
          .forEach(s => surgical.push({ diagnosis: s, description: '' }));
      }
    }
  }

  // Family history - extract raw text for API processing
  const famQ_en = 'Please list any close family members';
  const famQ_fr = 'Veuillez lister tous les membres de la famille';
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('Q:') && (lines[i].toLowerCase().includes('family members') || lines[i].toLowerCase().includes('membres de la famille'))) {
      family_raw.text = getMultilineAnswer(lines, i + 1);
    }
  }

  // Mother menopause — capture both the main answer AND the follow-up detail
  const menopauseParts = [];
  for (let i = 0; i < lines.length; i++) {
    if (!lines[i].startsWith('Q:')) continue;
    const ql = lines[i].toLowerCase();
    const isMenopauseQ = ql.includes("mother's experience with menopause") ||
                         (ql.includes('mère') && ql.includes('ménopause')) ||
                         ql.includes("how would you describe your mother");
    const isFollowupQ = ql.includes('severe symptoms') || ql.includes('symptômes sévères') ||
                        ql.includes('please provide more details') || ql.includes('veuillez fournir plus de détails') ||
                        ql.includes('intervention médicale') || ql.includes('medical intervention');
    if (isMenopauseQ || isFollowupQ) {
      const ans = getMultilineAnswer(lines, i + 1);
      if (ans && !isNoAnswer(ans, lang) &&
          !ans.toLowerCase().includes('not sure') &&
          !ans.toLowerCase().includes('pas certaine') &&
          !ans.toLowerCase().includes('je ne sais pas')) {
        menopauseParts.push(ans);
      }
    }
  }
  if (menopauseParts.length > 0) {
    family_raw.mother_menopause = menopauseParts.join(' | ');
  }

  // Reproductive history → obstetrical — use keyword matching, not positional
  const repIdx = lines.findIndex(l => l.toUpperCase().includes('REPRODUCTIVE HISTORY') || l.toUpperCase().includes('HISTORIQUE DE SANTÉ REPRODUCTIVE'));
  if (repIdx !== -1) {
    for (let i = repIdx; i < lines.length; i++) {
      if (!lines[i].startsWith('Q:')) continue;
      const ql = lines[i].toLowerCase();
      const ans = getMultilineAnswer(lines, i + 1);
      if (!ans || isNoAnswer(ans, lang)) continue;

      // Total pregnancies (G) — smart extraction
      if (ql.includes('how many pregnancies') || ql.includes('nombre total de grossesses') || ql.includes('indiquez le nombre')) {
        // Look for "X grossesses au total" or "X total"
        const totalMatch = ans.match(/(\d+)\s*(?:grossesses?\s*au\s*total|au\s*total|pregnancies?\s*total)/i);
        if (totalMatch) {
          gtpals.G = parseInt(totalMatch[1]);
        } else {
          // Count numbered list items (1-, 2-, 3- etc.) — most reliable for long answers
          const listItems = ans.match(/^\d+[-\.\)]/gm);
          if (listItems && listItems.length > 1) {
            gtpals.G = listItems.length;
          } else {
            // Simple answer: just take the first 1-2 digit number
            const firstNum = ans.trim().match(/^(\d{1,2})(?:[^\d]|$)/);
            if (firstNum) gtpals.G = parseInt(firstNum[1]);
          }
        }
        // Extract IVG/miscarriage count for A field
        const ivgMatch = ans.match(/(\d+)\s*(IVG|IVP|avortement|interruption|fausse couche|miscarriage|abortion)/i);
        if (ivgMatch) gtpals.A = parseInt(ivgMatch[1]);
        // Capture full pregnancy history as obstetrical note
        const ivgNote = ans.trim();
        if (ivgNote && ivgNote.length > 3 && isNaN(parseInt(ivgNote))) {
          obstetrical.push({ diagnosis: lang === 'fr' ? 'Historique reproductif' : 'Reproductive history', description: ivgNote });
        }
      }
      // Number of children (L = living, T = term as proxy)
      else if ((ql.includes('how many children') || ql.includes("combien d'enfants")) && ans !== 'true' && ans !== 'vrai') {
        const n = parseInt(ans);
        if (!isNaN(n)) { gtpals.T = n; gtpals.L = n; }
      }
      // Delivery type → obstetrical entry
      else if (ql.includes('experiences with childbirth') || ql.includes("expériences avec l'accouchement") || ql.includes('quelles ont été vos expériences')) {
        obstetrical.push({ diagnosis: ans, description: '' });
      }
      // Delivery complications → add as description to last delivery entry
      else if (ql.includes('complications during childbirth') || ql.includes("complications pendant l'accouchement") || ql.includes('fournir plus de détails') || ql.includes('provide more details')) {
        if (obstetrical.length > 0) {
          const lastObs = obstetrical[obstetrical.length - 1];
          lastObs.description = (lastObs.description ? lastObs.description + ' | ' : '') + ans;
        }
      }
      // Delivery complications → add as description to last obstetrical entry
      else if (ql.includes('complications') && (ql.includes('childbirth') || ql.includes('accouchement') || ql.includes('détails'))) {
        if (obstetrical.length > 0) {
          const last = obstetrical[obstetrical.length - 1];
          if (!last.description) last.description = ans;
          else last.description += ' | ' + ans;
        }
      }
      // Childbirth complications follow-up → add as description to delivery entry
      else if (ql.includes('complications') && (ql.includes('childbirth') || ql.includes('accouchement') || ql.includes('provide more details') || ql.includes('fournir plus de détails'))) {
        if (obstetrical.length > 0) {
          const lastObs = obstetrical[obstetrical.length - 1];
          if (!lastObs.description) lastObs.description = ans;
          else lastObs.description += ' | ' + ans;
        }
      }
    }
  }

  return { medical, surgical, psychiatric, family_raw, obstetrical, gtpals };
}

// ── GYNECOLOGICAL HISTORY ──────────────────────────────────────────────────

function parseGynecological(text, lang) {
  const lines = parseLines(text);
  const obstetrical = [];

  const statusMap_en = {
    'pre-menopause': 'Pre-menopause: regular menstrual cycles',
    'perimenopause': 'Peri-menopause: irregular menstrual cycles',
    'menopause': 'Menopause: no period for at least 12 consecutive months',
    'post-menopause': 'Post-menopause: no period for more than 12 months',
  };
  const statusMap_fr = {
    'pré-ménopause': 'Pré-ménopause : cycles menstruels réguliers',
    'péri-ménopause': 'Péri-ménopause : cycles menstruels irréguliers',
    'ménopause': 'Ménopause : absence de règles depuis au moins 12 mois consécutifs',
    'post-ménopause': 'Post-ménopause : absence de règles depuis plus de 12 mois',
  };

  // Menstrual status
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('Q:') && (lines[i].toLowerCase().includes('menstrual status') || lines[i].toLowerCase().includes('état menstruel'))) {
      const ans = getMultilineAnswer(lines, i + 1);
      if (ans) {
        const statusMap = lang === 'fr' ? statusMap_fr : statusMap_en;
        const key = Object.keys(statusMap).find(k => ans.toLowerCase().includes(k));
        const statusText = key ? statusMap[key] : ans;
        // Build full gyno summary
        const details = [];
        details.push(statusText);

        // Menarche age
        for (let j = i; j < lines.length; j++) {
          if (lines[j].startsWith('Q:') && (lines[j].toLowerCase().includes('menarche') || lines[j].toLowerCase().includes('premières règles'))) {
            const a = getMultilineAnswer(lines, j + 1);
            if (a && !isNoAnswer(a, lang)) details.push((lang === 'fr' ? 'Âge des premières règles : ' : 'Age at menarche: ') + a);
            break;
          }
        }

        // Organs present
        const organs = [];
        for (let j = i; j < Math.min(i + 40, lines.length); j++) {
          const lj = lines[j].toLowerCase();
          if (lj.includes('uterus') || lj.includes('utérus')) {
            const a = getMultilineAnswer(lines, j + 1);
            if (a) organs.push((lang === 'fr' ? 'Utérus : ' : 'Uterus: ') + a);
          }
          if (lj.includes('ovaries') || lj.includes('ovaires')) {
            const a = getMultilineAnswer(lines, j + 1);
            if (a) organs.push((lang === 'fr' ? 'Ovaires : ' : 'Ovaries: ') + a);
          }
          if (lj.includes('cervix') || lj.includes('col de l\'utérus')) {
            const a = getMultilineAnswer(lines, j + 1);
            if (a) organs.push((lang === 'fr' ? 'Col de l\'utérus : ' : 'Cervix: ') + a);
          }
        }
        if (organs.length) details.push(...organs);

        obstetrical.push({ diagnosis: lang === 'fr' ? 'Statut menstruel' : 'Menstrual Status', description: details.join('\n') });
        break;
      }
    }
  }

  // Current cycle details — extract concise clinical notes
  const cmiIdx = lines.findIndex(l => l.toUpperCase().includes('CURRENT MENSTRUAL') || l.toUpperCase().includes('INFORMATIONS MENSTRUELLES'));
  if (cmiIdx !== -1) {
    const cycleNotes = [];

    // Frequency
    for (let i = cmiIdx; i < Math.min(cmiIdx + 50, lines.length); i++) {
      const ql = lines[i].startsWith('Q:') ? lines[i].toLowerCase() : '';
      const a = ql ? getMultilineAnswer(lines, i + 1) : null;
      if (!a || isNoAnswer(a, lang)) continue;

      if (ql.includes('fréquence') || ql.includes('frequency') || ql.includes('how often')) {
        cycleNotes.push((lang === 'fr' ? 'Fréquence: ' : 'Frequency: ') + a);
      } else if (ql.includes('douloureuses') || ql.includes('painful')) {
        if (!a.toLowerCase().includes('no, my') && !a.toLowerCase().includes('non, elles ne')) {
          cycleNotes.push((lang === 'fr' ? 'Douleur: ' : 'Pain: ') + a);
        }
      } else if (ql.includes('saignements') || ql.includes('spotting') || ql.includes('bleeding between')) {
        if (!a.toLowerCase().includes('no, i do not') && !a.toLowerCase().includes('non, je')) {
          cycleNotes.push((lang === 'fr' ? 'Saignements intermenstruels: ' : 'Spotting: ') + a);
        }
      } else if (ql.includes('changement') && ql.includes('fréquence') || ql.includes('change') && ql.includes('frequency')) {
        if (!a.toLowerCase().includes('no, my') && !a.toLowerCase().includes('non, elles ont')) {
          cycleNotes.push((lang === 'fr' ? 'Changement fréquence: ' : 'Frequency change: ') + a);
        }
      } else if (ql.includes('abondance') || ql.includes('heaviness') || ql.includes('heavier')) {
        if (!a.toLowerCase().includes('no, my') && !a.toLowerCase().includes('non, elles n')) {
          cycleNotes.push((lang === 'fr' ? 'Abondance: ' : 'Flow: ') + a);
        }
      } else if (ql.includes('préoccupations') || ql.includes('concerns') || ql.includes('problems')) {
        if (!a.toLowerCase().includes('no, i have no') && !a.toLowerCase().includes('non, je n')) {
          cycleNotes.push((lang === 'fr' ? 'Préoccupations: ' : 'Concerns: ') + a);
          // Also grab the detail if present
          if (i + 2 < lines.length && lines[i + 2].startsWith('Q:') && 
              (lines[i + 2].toLowerCase().includes('details') || lines[i + 2].toLowerCase().includes('détails'))) {
            const detail = getMultilineAnswer(lines, i + 3);
            if (detail && !isNoAnswer(detail, lang)) cycleNotes.push('  → ' + detail);
          }
        }
      }
    }

    if (cycleNotes.length) {
      obstetrical.push({ 
        diagnosis: lang === 'fr' ? 'Cycle menstruel actuel' : 'Current Menstrual Cycle', 
        description: cycleNotes.join('\n') 
      });
    }
  }

  // PMS
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('Q:') && (lines[i].toLowerCase().includes('premenstrual') || lines[i].toLowerCase().includes('syndrome prémenstruel'))) {
      const ans = getMultilineAnswer(lines, i + 1);
      if (ans && !isNoAnswer(ans, lang) && !ans.toLowerCase().includes('no, i do not') && !ans.toLowerCase().includes('non, je n')) {
        const pmsDetails = [ans];
        // PMS symptoms
        for (let j = i + 1; j < Math.min(i + 8, lines.length); j++) {
          if (lines[j].startsWith('Q:') && (lines[j].toLowerCase().includes('symptoms') || lines[j].toLowerCase().includes('symptômes'))) {
            const a = getMultilineAnswer(lines, j + 1);
            if (a && !isNoAnswer(a, lang)) pmsDetails.push((lang === 'fr' ? 'Symptômes : ' : 'Symptoms: ') + a);
          }
        }
        obstetrical.push({ diagnosis: lang === 'fr' ? 'Syndrome prémenstruel (SPM)' : 'Premenstrual Syndrome (PMS)', description: pmsDetails.join('\n') });
        break;
      }
    }
  }

  return { obstetrical };
}

// ── MEDICATIONS & SYMPTOM MANAGEMENT ──────────────────────────────────────

async function parseMedications(text, lang, apiKey) {
  const lines = parseLines(text);
  const medications = [];
  const social_habits = [];

  // Use API to extract medications with clinical notes
  if (apiKey) {
    const medRawBlocks = [];
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].startsWith('Q:')) continue;
      const ql = lines[i].toLowerCase();
      const isMedQ = ql.includes('noms, dosages') || ql.includes('names, dosages') ||
                     ql.includes('médicaments prescrits') || ql.includes('suppléments') ||
                     ql.includes('supplements you are taking');
      if (!isMedQ) continue;
      const ans = getMultilineAnswer(lines, i + 1);
      if (ans && !isNoAnswer(ans, lang) && ans.toLowerCase() !== 'true' && ans.toLowerCase() !== 'vrai') {
        medRawBlocks.push(ans);
      }
    }
    if (medRawBlocks.length > 0) {
      const combined = medRawBlocks.join('\n');
      const prompt = `Extract each medication or supplement from this patient text. Return ONLY a JSON array, no markdown.
Each entry: {"name": "short drug name 1-3 words", "instructions": "patient notes about this medication in their own words"}
Preserve the patient exact words in instructions. One entry per drug/supplement.
Text: ${combined}`;
      try {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
            'anthropic-dangerous-direct-browser-access': 'true'
          },
          body: JSON.stringify({
            model: 'claude-haiku-4-5-20251001',
            max_tokens: 1000,
            messages: [{ role: 'user', content: prompt }]
          })
        });
        const data = await res.json();
        if (res.ok) {
          const raw = data.content.map(b => b.text || '').join('');
          const start = raw.indexOf('[');
          const end = raw.lastIndexOf(']');
          if (start !== -1) {
            const parsed = JSON.parse(raw.slice(start, end + 1));
            parsed.forEach(m => medications.push({
              name: m.name || '',
              dosage: '', frequency: '',
              route: 'Oral',
              instructions: m.instructions || ''
            }));
          }
        }
      } catch(e) { console.error('[PARSER] Medication API error:', e); }
    }
  }

  // Fallback (no API or API failed): basic line split
  if (medications.length === 0) {
    const seen = new Set();
    const keywords = ['indiquer les noms', 'indicate the names', 'noms, dosages', 'names, dosages',
                      'fournir les noms', 'provide the names', 'prenez vos suppléments'];
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].startsWith('Q:')) continue;
      const ql = lines[i].toLowerCase();
      if (!keywords.some(k => ql.includes(k))) continue;
      const ans = getMultilineAnswer(lines, i + 1);
      if (!ans || isNoAnswer(ans, lang) || ans.toLowerCase() === 'true') continue;
      ans.split('\n').map(s => s.trim()).filter(s => s.length > 3).forEach(m => {
        const key = m.slice(0, 30);
        if (seen.has(key)) return;
        seen.add(key);
        const shortName = m.split(',')[0].trim().split(' ').slice(0, 3).join(' ');
        medications.push({ name: shortName, dosage: '', frequency: '', route: 'Oral', instructions: m });
      });
    }
  }

  // IUD — add to social habits
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].startsWith('Q:') && (lines[i].toLowerCase().includes('iud') || lines[i].toLowerCase().includes('diu') || lines[i].toLowerCase().includes('dispositif intra-utérin'))) {
      if (i + 1 < lines.length) {
        const ans1 = lines[i + 1].slice(2).trim().toLowerCase();
        if (ans1 === 'true' || ans1 === 'vrai') {
          for (let j = i + 2; j < Math.min(i + 6, lines.length); j++) {
            if (lines[j].startsWith('Q:') && (lines[j].toLowerCase().includes('nom') || lines[j].toLowerCase().includes('date') || lines[j].toLowerCase().includes('inséré'))) {
              const a = getMultilineAnswer(lines, j + 1);
              if (a && !isNoAnswer(a, lang)) social_habits.push({ habit: lang === 'fr' ? 'DIU/Stérilet' : 'IUD', detail: a });
              break;
            }
          }
        }
      }
    }
  }

  // Alternative treatments → social habits (labelled key-value pairs)
  const altIdx = lines.findIndex(l => l.toUpperCase().includes('ALTERNATIVE TREATMENTS') || l.toUpperCase().includes('TRAITEMENTS ALTERNATIFS'));
  if (altIdx !== -1) {
    const altParts = [];
    for (let i = altIdx; i < lines.length; i++) {
      const l = lines[i];
      // Stop at next ALL-CAPS section
      if (i > altIdx && !l.startsWith('Q:') && !l.startsWith('A:') && l === l.toUpperCase() && l.trim().length > 3 && /[A-ZÀ-Ÿ]{3,}/.test(l)) break;
      if (!l.startsWith('Q:')) continue;
      const q = l.slice(2).trim().toLowerCase();
      const a = getMultilineAnswer(lines, i + 1);
      if (!a || isNoAnswer(a, lang)) continue;
      // Skip yes/no non-informative answers
      if (['yes','oui','no','non'].includes(a.trim().toLowerCase())) continue;
      // Label each answer based on question content
      if (q.includes('rate') || q.includes('évaluer') || q.includes('évaluation')) {
        altParts.push((lang === 'fr' ? 'Évaluation' : 'Rating') + ': ' + a);
      } else if (q.includes('effective') || q.includes('efficaces') || q.includes('found')) {
        altParts.push((lang === 'fr' ? 'Ce qui a aidé' : 'What helped') + ': ' + a);
      } else if (q.includes('three primary') || q.includes('trois principaux') || q.includes('sought to relieve') || q.includes('cherché à soulager') || q.includes('identify') || q.includes('please identify')) {
        altParts.push((lang === 'fr' ? 'Notes' : 'Notes') + ': ' + a);
      } else if (q.includes('explored') || q.includes('exploré') || q.includes('following')) {
        altParts.push((lang === 'fr' ? 'Traitements essayés' : 'Treatments tried') + ': ' + a);
      }
    }
    if (altParts.length) social_habits.push({ habit: lang === 'fr' ? 'Traitements alternatifs' : 'Alternative treatments', detail: altParts.join('\n') });
  }

  // New approaches → social habits (labelled)
  const newIdx = lines.findIndex(l => l.toUpperCase().includes('INTEREST IN NEW APPROACHES') || l.toUpperCase().includes('INTÉRÊT POUR DE NOUVELLES'));
  if (newIdx !== -1) {
    const newParts = [];
    for (let i = newIdx; i < lines.length; i++) {
      const l = lines[i];
      if (i > newIdx && !l.startsWith('Q:') && !l.startsWith('A:') && l === l.toUpperCase() && l.trim().length > 3 && /[A-ZÀ-Ÿ]{3,}/.test(l)) break;
      if (!l.startsWith('Q:')) continue;
      const q = l.slice(2).trim().toLowerCase();
      const a = getMultilineAnswer(lines, i + 1);
      if (!a || isNoAnswer(a, lang)) continue;
      if (['yes','oui','no','non'].includes(a.trim().toLowerCase())) continue;
      if (q.includes('types') || q.includes('interested') || q.includes('intéressé')) {
        newParts.push((lang === 'fr' ? 'Intérêts' : 'Interested in') + ': ' + a);
      } else if (q.includes('specific') || q.includes('spécifiques') || q.includes('heard about')) {
        newParts.push((lang === 'fr' ? 'Approches spécifiques' : 'Specific approaches') + ': ' + a);
      } else if (q.includes('support') || q.includes('ressources') || q.includes('resources')) {
        newParts.push((lang === 'fr' ? 'Soutien souhaité' : 'Additional support') + ': ' + a);
      } else if (q.includes('important')) {
        newParts.push((lang === 'fr' ? 'Importance des approches basées sur la recherche' : 'Importance of evidence-based approaches') + ': ' + a);
      } else {
        newParts.push(a);
      }
    }
    if (newParts.length) social_habits.push({ habit: lang === 'fr' ? 'Nouvelles approches' : 'New approaches', detail: newParts.join('\n') });
  }

  return { medications, social_habits };
}


// ── LIFESTYLE & HABITS ─────────────────────────────────────────────────────

function parseLifestyle(text, lang) {
  const lines = parseLines(text);
  const social_habits = [];

  const scaleLabel = lang === 'fr'
    ? 'Échelle santé: 1-Très médiocre | 2-Médiocre | 3-Correcte | 4-Bonne | 5-Excellente\nÉchelle sommeil: 1-Très faible | 2-Faible | 3-Moyenne | 4-Bonne | 5-Excellente'
    : 'Health scale: 1-Very poor | 2-Poor | 3-Fair | 4-Good | 5-Excellent\nSleep scale: 1-Very poor | 2-Poor | 3-Average | 4-Good | 5-Excellent';

  social_habits.push({ habit: lang === 'fr' ? 'Échelles mode de vie' : 'Lifestyle scales', detail: scaleLabel });

  // Self-assessment of health
  const sahIdx = lines.findIndex(l => l.toUpperCase().includes('SELF-ASSESSMENT') || l.toUpperCase().includes('AUTO-ÉVALUATION'));
  if (sahIdx !== -1) {
    const details = [];
    for (let i = sahIdx; i < Math.min(sahIdx + 10, lines.length); i++) {
      if (lines[i].startsWith('Q:') && i + 1 < lines.length) {
        const a = getMultilineAnswer(lines, i + 1);
        if (a && !isNoAnswer(a, lang)) {
          const q = lines[i].slice(2).trim().split('?')[0].split('How would')[0].trim();
          const score = getScale(a, lang);
          details.push(score !== '?' ? `${q}: ${a} ${score}/5` : `${q}: ${a}`);
        }
      }
    }
    if (details.length) social_habits.push({ habit: lang === 'fr' ? 'Santé générale' : 'General health', detail: details.join('\n') });
  }

  // Helper: read Q&A pairs from a section until the next ALL-CAPS header
  function readSection(startIdx, labelFn) {
    const details = [];
    for (let i = startIdx + 1; i < lines.length; i++) {
      const l = lines[i];
      // Stop at next section header (all caps, no Q:/A: prefix)
      if (!l.startsWith('Q:') && !l.startsWith('A:') && l === l.toUpperCase() && l.trim().length > 3 && /[A-ZÀ-Ÿ]{3,}/.test(l)) break;
      if (l.startsWith('Q:') && i + 1 < lines.length) {
        const q = l.slice(2).trim();
        const a = getMultilineAnswer(lines, i + 1);
        if (!a || isNoAnswer(a, lang) || a.toLowerCase() === 'false' || a.toLowerCase() === 'faux') continue;
        const label = labelFn ? labelFn(q) : null;
        const entry = label ? `${label}: ${a}` : a;
        details.push(entry);
      }
    }
    return details;
  }

  // Sleep section labels
  const sleepLabels_fr = { 'heures': 'Heures', 'reposée': 'Qualité', 'difficulté': 'Difficulté', 'constant': 'Régularité', 'qualité': 'Qualité', 'évaluer': 'Évaluation' };
  const sleepLabels_en = { 'hours': 'Hours', 'rested': 'Quality', 'difficulty': 'Difficulty', 'consistent': 'Regularity', 'quality': 'Quality', 'rate': 'Rating' };
  const sleepLabelMap = lang === 'fr' ? sleepLabels_fr : sleepLabels_en;

  const slpIdx = lines.findIndex(l => l.toUpperCase() === 'SLEEP' || l.toUpperCase() === 'SOMMEIL');
  if (slpIdx !== -1) {
    const details = readSection(slpIdx, q => {
      const ql = q.toLowerCase();
      const match = Object.entries(sleepLabelMap).find(([k]) => ql.includes(k));
      return match ? match[1] : null;
    });
    if (details.length) social_habits.push({ habit: lang === 'fr' ? 'Sommeil' : 'Sleep', detail: details.join('\n') });
  }

  // Mental wellbeing — with question labels
  const mwbLabels_fr = {
    'évaluer': 'Évaluation', 'comment vous sentez': 'Évaluation', 'qualité': 'Qualité',
    'fréquence': 'Fréquence', 'souvent': 'Fréquence', 'combien': 'Fréquence',
    'stratégie': 'Stratégies', 'gérer': 'Stratégies', 'façon': 'Stratégies', 'activit': 'Activités',
    'amélior': 'Évolution', 'changé': 'Évolution', 'mieux': 'Évolution',
    'soutien': 'Soutien social', 'entourage': 'Soutien social', 'famille': 'Soutien social'
  };
  const mwbLabels_en = {
    'rate': 'Rating', 'how do you feel': 'Rating', 'quality': 'Quality',
    'frequency': 'Frequency', 'often': 'Frequency', 'how many': 'Frequency',
    'strateg': 'Strategies', 'manag': 'Strategies', 'activit': 'Activities',
    'improv': 'Changes', 'better': 'Changes', 'changed': 'Changes',
    'support': 'Social support', 'family': 'Social support', 'friends': 'Social support'
  };
  const mwbLabelMap = lang === 'fr' ? mwbLabels_fr : mwbLabels_en;

  const mwbIdx = lines.findIndex(l => l.toUpperCase().includes('MENTAL WELLBEING') || l.toUpperCase().includes('BIEN-ÊTRE MENTAL'));
  if (mwbIdx !== -1) {
    const details = readSection(mwbIdx, q => {
      const ql = q.toLowerCase();
      const match = Object.entries(mwbLabelMap).find(([k]) => ql.includes(k));
      return match ? match[1] : null;
    });
    if (details.length) social_habits.push({ habit: lang === 'fr' ? 'Bien-être mental' : 'Mental wellbeing', detail: details.join('\n') });
  }

  // Physical activity — with question labels
  const paLabels_fr = {
    'fréquence': 'Fréquence', 'fois': 'Fréquence', 'combien': 'Fréquence',
    'durée': 'Durée', 'minutes': 'Durée', 'longtemps': 'Durée',
    'type': 'Type', 'activité': 'Type', 'exercice': 'Type', 'sport': 'Type',
    'évaluer': 'Niveau', 'intensité': 'Intensité', 'difficul': 'Difficulté'
  };
  const paLabels_en = {
    'frequency': 'Frequency', 'often': 'Frequency', 'how many times': 'Frequency',
    'duration': 'Duration', 'minutes': 'Duration', 'long': 'Duration',
    'type': 'Type', 'activity': 'Type', 'exercise': 'Type',
    'rate': 'Level', 'intensity': 'Intensity', 'difficult': 'Difficulty'
  };
  const paLabelMap = lang === 'fr' ? paLabels_fr : paLabels_en;

  const paIdx = lines.findIndex(l => l.toUpperCase().includes('PHYSICAL ACTIVITY') || l.toUpperCase().includes('ACTIVITÉ PHYSIQUE'));
  if (paIdx !== -1) {
    const details = readSection(paIdx, q => {
      const ql = q.toLowerCase();
      const match = Object.entries(paLabelMap).find(([k]) => ql.includes(k));
      return match ? match[1] : null;
    });
    if (details.length) social_habits.push({ habit: lang === 'fr' ? 'Activité physique' : 'Physical activity', detail: details.join('\n') });
  }

  // Nutrition — with question labels
  const nutrLabels_fr = {
    'régime': 'Régime', 'alimentation globale': 'Évaluation', 'diète': 'Régime',
    'repas': 'Repas par jour', 'fois par jour': 'Repas par jour',
    'eau': 'Hydratation', 'litre': 'Hydratation', 'hydrat': 'Hydratation',
    'faim': 'Signaux faim/satiété', 'satiété': 'Signaux faim/satiété',
    'satisfait': 'Satisfaction', 'évaluer': 'Évaluation'
  };
  const nutrLabels_en = {
    'diet': 'Diet', 'eating': 'Diet type',
    'meals': 'Meals per day', 'times per day': 'Meals per day',
    'water': 'Hydration', 'litre': 'Hydration', 'hydrat': 'Hydration',
    'hunger': 'Hunger/fullness cues', 'satiety': 'Hunger/fullness cues', 'fullness': 'Hunger/fullness cues',
    'satisf': 'Satisfaction', 'rate': 'Rating'
  };
  const nutrLabelMap = lang === 'fr' ? nutrLabels_fr : nutrLabels_en;

  const nutrIdx = lines.findIndex(l => l.toUpperCase() === 'NUTRITION');
  if (nutrIdx !== -1) {
    const details = readSection(nutrIdx, q => {
      const ql = q.toLowerCase();
      const match = Object.entries(nutrLabelMap).find(([k]) => ql.includes(k));
      return match ? match[1] : null;
    });
    if (details.length) social_habits.push({ habit: lang === 'fr' ? 'Nutrition' : 'Nutrition', detail: details.join('\n') });
  }

  // Substance use — label each answer with its question context
  // Handles both separate sections (CAFFEINE / ALCOHOL / TOBACCO) and combined (SUBSTANCE USE)
  const substanceKeywords = {
    caffeine:  ['caffeine', 'caféine', 'café', 'coffee', 'cup', 'tasse'],
    alcohol:   ['alcohol', 'alcool', 'drink', 'boisson', 'vin', 'bière', 'wine', 'beer'],
    tobacco:   ['tobacco', 'tabac', 'smok', 'cigarette', 'vape', 'fum'],
    cannabis:  ['cannabis', 'marijuana', 'weed'],
  };

  function labelSubstance(q, lang) {
    const ql = q.toLowerCase();
    if (substanceKeywords.caffeine.some(k => ql.includes(k))) return lang === 'fr' ? 'Caféine' : 'Caffeine';
    if (substanceKeywords.alcohol.some(k => ql.includes(k))) return lang === 'fr' ? 'Alcool' : 'Alcohol';
    if (substanceKeywords.tobacco.some(k => ql.includes(k))) return lang === 'fr' ? 'Tabac' : 'Tobacco';
    if (substanceKeywords.cannabis.some(k => ql.includes(k))) return lang === 'fr' ? 'Cannabis' : 'Cannabis';
    return null;
  }

  // Collect all substance-related sections
  const substanceSectionKeywords = ['CAFFEINE', 'CAFÉINE', 'ALCOHOL', 'ALCOOL', 'TOBACCO', 'TABAC',
    'SUBSTANCE USE', 'HABITUDES DE CONSOMMATION', 'CANNABIS'];
  const subParts = [];
  const processedSubLines = new Set();

  for (let si = 0; si < lines.length; si++) {
    const lUpper = lines[si].toUpperCase().trim();
    if (!substanceSectionKeywords.some(k => lUpper === k || lUpper.includes(k))) continue;
    // Found a substance section — read its Q&A pairs with labels
    for (let i = si + 1; i < lines.length; i++) {
      if (processedSubLines.has(i)) continue;
      const l = lines[i];
      if (!l.startsWith('Q:') && !l.startsWith('A:') && l === l.toUpperCase() && l.trim().length > 3 && /[A-ZÀ-Ÿ]{3,}/.test(l)) break;
      if (!l.startsWith('Q:')) continue;
      const q = l.slice(2).trim();
      const a = getMultilineAnswer(lines, i + 1);
      if (!a || isNoAnswer(a, lang)) continue;
      if (['yes','oui','no','non'].includes(a.trim().toLowerCase())) continue;
      processedSubLines.add(i);
      const label = labelSubstance(q, lang);
      subParts.push(label ? `${label}: ${a}` : a);
    }
  }

  if (subParts.length) social_habits.push({ habit: lang === 'fr' ? 'Substances' : 'Substances', detail: subParts.join('\n') });

  return { social_habits };
}

// ── FAMILY HISTORY — API CALL ──────────────────────────────────────────────
// Only this section uses the API for ICD-10 normalization

const FAMILY_SYSTEM_PROMPT = `You extract family medical history from free text and return structured JSON.

For each family member and each condition mentioned, return one entry:
- member: MUST be exactly one of: Mother, Father, Daughter, Son, Sister, Brother, Cousin, Maternal Grandfather, Maternal Grandmother, Maternal Sibling, Paternal Grandfather, Paternal Grandmother, Paternal Sibling, Other
- condition: common English medical term searchable in ICD-10. Use SIMPLE, COMMON terms — not overly specific subtypes.
  RULES:
- "hypertension" not "portal hypertension"
- "type 2 diabetes" not "neonatal diabetes"  
- "gestational diabetes" not "syndrome of infant of mother with gestational diabetes" (use the mother's condition, not the infant's)
- "histamine intolerance" or "food allergy" not "poisoning by histamine antagonists" (allergies/reactions are not poisonings)
- "irritable bowel syndrome" not any specific subtype
- "breast cancer" not "invasive ductal carcinoma"
- "chronic fatigue" not "rhinitis"
- "anxiety" not "generalized anxiety disorder"
Always use the patient's own condition, not a related condition affecting others. Use the simplest direct English translation.
- description: any extra context the patient provided (age at diagnosis, treatment, outcome)

Map French: Père/Papa=Father, Mère/Maman=Mother, Frère=Brother, Sœur=Sister, Fille=Daughter, Fils=Son
Common French medical abbreviations: MAB/TAB = Trouble Affectif Bipolaire = Bipolar disorder, TDA/TDAH = ADHD, SII = Irritable bowel syndrome, DG = Gestational diabetes, HTA = Hypertension, DB/DT2 = Type 2 diabetes, SEP = Multiple sclerosis, AVC = Stroke, IRC = Chronic kidney disease, MPOC = COPD
Return ONLY valid JSON array, no markdown: [{"member":"...","condition":"...","description":"..."}]`;

async function parseFamilyHistory(rawText, motherMenopause, apiKey) {
  if (!rawText && !motherMenopause) return [];

  // Mother menopause — hardcoded N959 with full description including family history context
  // Also incorporate any reproductive/menopause info from the main family history text
  let menopauseDesc = '';
  if (rawText) {
    // Extract mother-specific reproductive mentions from raw family history text
    const motherLines = rawText.split(/[.!?\n]/).filter(s => {
      const sl = s.toLowerCase();
      return (sl.includes('mère') || sl.includes('mother') || sl.includes('mom') || sl.includes('maman')) &&
             (sl.includes('hystérectomie') || sl.includes('hysterectomy') || sl.includes('fibrom') ||
              sl.includes('ménopause') || sl.includes('menopause') || sl.includes('hormono') ||
              sl.includes('saignement') || sl.includes('bleeding') || sl.includes('uterus') || sl.includes('utérus'));
    });
    if (motherLines.length > 0) menopauseDesc = motherLines.join('. ').trim();
  }
  if (motherMenopause && !isNoAnswer(motherMenopause, 'en') &&
      !motherMenopause.toLowerCase().includes('not sure') &&
      !motherMenopause.toLowerCase().includes('pas certaine') &&
      !motherMenopause.toLowerCase().includes('i am not sure') &&
      !motherMenopause.toLowerCase().includes('je ne sais pas') &&
      !motherMenopause.toLowerCase().includes('voir détails')) {
    menopauseDesc = menopauseDesc ? menopauseDesc + ' | ' + motherMenopause : motherMenopause;
  }
  const menopauseEntry = menopauseDesc ? { member: 'Mother', condition: 'N959', description: menopauseDesc } : null;

  if (!apiKey) {
    const entries = [];
    if (rawText) entries.push({ member: 'Other', condition: rawText, description: '' });
    if (menopauseEntry) entries.push(menopauseEntry);
    return entries;
  }

  // Only send main family history text to API — not mother menopause (handled above)
  const prompt = `Extract family history from this text:\n${rawText}`;

  try {
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true'
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001', // Use cheapest model — simple task
        max_tokens: 500,
        system: FAMILY_SYSTEM_PROMPT,
        messages: [{ role: 'user', content: prompt }]
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error?.message || 'API error');
    const raw = data.content.map(b => b.text || '').join('');
    const start = raw.indexOf('[');
    const end = raw.lastIndexOf(']');
    if (start === -1) return menopauseEntry ? [menopauseEntry] : [];
    const results = JSON.parse(raw.slice(start, end + 1));
    if (menopauseEntry) results.push(menopauseEntry);
    return results;
  } catch (e) {
    console.error('Family history API error:', e);
    const fallback = rawText ? [{ member: 'Other', condition: rawText, description: '' }] : [];
    if (menopauseEntry) fallback.push(menopauseEntry);
    return fallback;
  }
}

// ── IDENTIFY QUESTIONNAIRE TYPE ────────────────────────────────────────────

function identifyQuestionnaire(text) {
  // Check first 5 lines for title (timestamp may be on line 2)
  const firstLines = text.split('\n').slice(0, 5).map(l => l.toUpperCase().trim()).join(' ');

  if (firstLines.includes("WOMEN") || firstLines.includes("SANTÉ DE LA FEMME") || firstLines.includes("SYMPTÔMES DE LA SANTÉ")) return 'womens_symptoms';
  if (firstLines.includes("MEDICAL HISTORY") || firstLines.includes("ANTÉCÉDENTS MÉDICAUX")) return 'medical_history';
  if (firstLines.includes("GYNECOLOG") || firstLines.includes("GYNÉCOLOG")) return 'gynecological';
  if (firstLines.includes("MEDICATION") || firstLines.includes("MÉDICAMENT") || firstLines.includes("GESTION DES SYMPTÔMES")) return 'medication_symptom';
  if (firstLines.includes("LIFESTYLE") || firstLines.includes("MODE DE VIE") || firstLines.includes("HABITUDES")) return 'lifestyle';

  // Fallback: detect by section headers anywhere in text
  if (text.includes("VASOMOTOR") || text.includes("VASOMOTEURS") || text.includes("SYMPTÔMES VASOMOTEURS")) return 'womens_symptoms';
  if (text.includes("CARDIOVASCULAR HISTORY") || text.includes("ANTÉCÉDENTS CARDIOVASCULAIRES")) return 'medical_history';
  if (text.includes("CURRENT MENSTRUAL") || text.includes("INFORMATIONS MENSTRUELLES") || text.includes("HISTORIQUE GYNÉCOLOGIQUE")) return 'gynecological';
  if (text.includes("ALTERNATIVE TREATMENTS") || text.includes("TRAITEMENTS ALTERNATIFS") || text.includes("HORMONE THERAPY REVIEW") || text.includes("THÉRAPIE HORMONALE")) return 'medication_symptom';
  if (text.includes("PHYSICAL ACTIVITY") || text.includes("ACTIVITÉ PHYSIQUE") || text.includes("SUBSTANCE USE") || text.includes("HABITUDES DE CONSOMMATION")) return 'lifestyle';

  return null;
}

// ── MAIN PARSE FUNCTION ────────────────────────────────────────────────────

async function parseQuestionnaires(slots, apiKey) {
  // slots = { gynecological, medical_history, medication_symptom, womens_symptoms, lifestyle }
  // Each may be empty string if not provided
  // Auto-detect language from all combined text
  const allText = Object.values(slots).join(' ');
  const lang = detectLanguage(allText);

  let active_problems = [];
  let medical_history = [];
  let surgical_history = [];
  let psychiatric_history = [];
  let obstetrical_history = [];
  let family_history = [];
  let social_habits = [];
  let active_medications = [];
  let gtpals = { G: null, T: null, P: null, A: null, L: null, S: null };
  let family_raw = { text: '', mother_menopause: '' };

  const checklist = {
    gynecological: false, medical_history: false,
    medication_symptom: false, womens_symptoms: false, lifestyle: false
  };

  // Process each slot — also try auto-detecting if pasted in wrong slot
  const allSlots = { ...slots };

  // For each slot, try to auto-detect its type
  const detectedTexts = { gynecological: '', medical_history: '', medication_symptom: '', womens_symptoms: '', lifestyle: '' };
  for (const [slotId, text] of Object.entries(allSlots)) {
    if (!text.trim()) continue;
    const detected = identifyQuestionnaire(text);
    const targetSlot = detected || slotId;
    if (detectedTexts[targetSlot]) {
      detectedTexts[targetSlot] += '\n\n' + text;
    } else {
      detectedTexts[targetSlot] = text;
    }
  }

  // Mark checklist based on what was actually detected (not which slot it was in)
  Object.keys(detectedTexts).forEach(k => {
    if (detectedTexts[k].trim()) checklist[k] = true;
  });

  // Women's symptoms
  if (detectedTexts.womens_symptoms.trim()) {
    const r = parseWomensSymptoms(detectedTexts.womens_symptoms, lang);
    active_problems = r.myle;
  }

  // Medical history
  if (detectedTexts.medical_history.trim()) {
    checklist.medical_history = true;
    const r = parseMedicalHistory(detectedTexts.medical_history, lang);
    medical_history = r.medical;
    surgical_history = r.surgical;
    psychiatric_history = r.psychiatric;
    obstetrical_history = [...obstetrical_history, ...r.obstetrical];
    family_raw = r.family_raw;
    if (r.gtpals.G !== null) gtpals = { ...gtpals, ...r.gtpals };
  }

  // Gynecological
  if (detectedTexts.gynecological.trim()) {
    checklist.gynecological = true;
    const r = parseGynecological(detectedTexts.gynecological, lang);
    obstetrical_history = [...obstetrical_history, ...r.obstetrical];
  }

  // Medications
  if (detectedTexts.medication_symptom.trim()) {
    checklist.medication_symptom = true;
    const r = await parseMedications(detectedTexts.medication_symptom, lang, apiKey);
    active_medications = r.medications;
    social_habits = [...social_habits, ...r.social_habits];
  }

  // Lifestyle
  if (detectedTexts.lifestyle.trim()) {
    checklist.lifestyle = true;
    const r = parseLifestyle(detectedTexts.lifestyle, lang);
    social_habits = [...r.social_habits, ...social_habits]; // lifestyle first
  }

  // Family history — API call (cheap Haiku model, small prompt)
  if (family_raw.text || family_raw.mother_menopause) {
    family_history = await parseFamilyHistory(family_raw.text, family_raw.mother_menopause, apiKey);
  }

  // Build formatted text
  const formatted = buildFormattedText(lang, {
    active_problems, medical_history, surgical_history, psychiatric_history,
    obstetrical_history, family_history, social_habits, active_medications, gtpals, checklist
  });

  return {
    language: lang,
    checklist,
    formatted_text: formatted,
    myle_data: {
      active_problems,
      medical_history,
      surgical_history,
      psychiatric_history,
      obstetrical_history,
      obstetrical_gtpalss: gtpals,
      family_history,
      social_habits,
      active_medications
    }
  };
}

// ── FORMATTED TEXT BUILDER ─────────────────────────────────────────────────

function buildFormattedText(lang, data) {
  const sections = [];

  // Checklist
  const labels = {
    gynecological: lang === 'fr' ? 'Historique gynécologique' : 'Gynecological history',
    medical_history: lang === 'fr' ? 'Antécédents médicaux' : 'Medical history',
    medication_symptom: lang === 'fr' ? 'Médicaments & symptômes' : 'Medications & symptoms',
    womens_symptoms: lang === 'fr' ? 'Symptômes santé féminine' : "Women's health symptoms",
    lifestyle: lang === 'fr' ? 'Mode de vie' : 'Lifestyle & habits'
  };
  const checklist = Object.entries(data.checklist).map(([k, v]) => `${v ? '✓' : '✗'} ${labels[k]}`).join('\n');
  sections.push('QUESTIONNAIRES COMPLÉTÉS\n' + checklist);

  if (data.active_problems.length > 0) {
    sections.push((lang === 'fr' ? 'SYMPTÔMES DE SANTÉ FÉMININE' : "WOMEN'S HEALTH SYMPTOMS") + '\n' +
      data.active_problems.map(p => `**${p.diagnosis}**\n${p.description}`).join('\n\n'));
  }

  if (data.medical_history.length > 0) {
    sections.push((lang === 'fr' ? 'ANTÉCÉDENTS MÉDICAUX' : 'MEDICAL HISTORY') + '\n' +
      data.medical_history.map(m => `• ${m.diagnosis}`).join('\n'));
  }

  if (data.surgical_history.length > 0) {
    sections.push((lang === 'fr' ? 'ANTÉCÉDENTS CHIRURGICAUX' : 'SURGICAL HISTORY') + '\n' +
      data.surgical_history.map(s => `• ${s.diagnosis} ${s.description}`).join('\n'));
  }

  if (data.obstetrical_history.length > 0) {
    sections.push((lang === 'fr' ? 'HISTORIQUE OBSTÉTRICAL' : 'OBSTETRICAL HISTORY') + '\n' +
      data.obstetrical_history.map(o => `**${o.diagnosis}**\n${o.description}`).join('\n\n'));
  }

  if (data.family_history.length > 0) {
    sections.push((lang === 'fr' ? 'ANTÉCÉDENTS FAMILIAUX' : 'FAMILY HISTORY') + '\n' +
      data.family_history.map(f => `• ${f.member}: ${f.condition}${f.description ? ' — ' + f.description : ''}`).join('\n'));
  }

  if (data.social_habits.length > 0) {
    sections.push((lang === 'fr' ? 'HABITUDES SOCIALES' : 'SOCIAL HABITS') + '\n' +
      data.social_habits.map(s => `**${s.habit}**: ${s.detail}`).join('\n'));
  }

  if (data.active_medications.length > 0) {
    sections.push((lang === 'fr' ? 'MÉDICAMENTS ACTIFS' : 'ACTIVE MEDICATIONS') + '\n' +
      data.active_medications.map(m => `• ${m.name} ${m.dosage} ${m.frequency} — ${m.instructions}`).join('\n'));
  }

  return sections.join('\n\n---\n\n');
}
