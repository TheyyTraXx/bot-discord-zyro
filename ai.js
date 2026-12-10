const { SYSTEM_PROMPT } = require('./ai_knowledge');

// Google Gemini (capa gratuita). Cadena de modelos: se prueban en orden.
const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

const MODELS = (process.env.AI_MODELS ||
  [
    'gemini-3.5-flash-lite', // rapido y estable
    'gemini-flash-lite-latest', // alias
    'gemini-3.1-flash-lite',
  ].join(','))
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

// memoria corta por usuario: userId -> [{role, parts}]
const history = new Map();
const MAX_TURNS = 6; // 3 pares pregunta/respuesta

function pushHistory(userId, role, text) {
  const arr = history.get(userId) || [];
  arr.push({ role, parts: [{ text }] });
  while (arr.length > MAX_TURNS * 2) arr.shift();
  history.set(userId, arr);
}

function clearHistory(userId) {
  history.delete(userId);
}

async function callGemini(apiKey, model, contents, maxTokens) {
  const controller = new AbortController();
  const t = setTimeout(() => controller.abort(), 45000);
  try {
    const res = await fetch(`${GEMINI_BASE}/${model}:generateContent?key=${apiKey}`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents,
        generationConfig: {
          temperature: 0.3,
          maxOutputTokens: maxTokens,
        },
        // el asistente debe ser cerrado: bloquea contenido dañino/ambiguo
        safetySettings: [
          { category: 'HARM_CATEGORY_HARASSMENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
          { category: 'HARM_CATEGORY_HATE_SPEECH', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
          { category: 'HARM_CATEGORY_SEXUALLY_EXPLICIT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
          { category: 'HARM_CATEGORY_DANGEROUS_CONTENT', threshold: 'BLOCK_MEDIUM_AND_ABOVE' },
        ],
      }),
    });
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  } finally {
    clearTimeout(t);
  }
}

function extractText(data) {
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts
    .map((p) => p.text || '')
    .join('')
    .trim();
}

/**
 * @param {string} userId
 * @param {string} question
 * @param {{mime:string, data:string}|null} image  base64 sin prefijo
 */
async function askAI(userId, question, image = null) {
  const apiKey = process.env.GEMINI_KEY;
  if (!apiKey) {
    return { ok: false, error: 'la IA no está configurada (falta GEMINI_KEY).' };
  }

  const hasImage = Boolean(image);

  const userParts = [
    { text: question || '¿Qué se ve en esta imagen? Relaciónalo con el producto.' },
  ];
  if (hasImage) {
    userParts.push({ inline_data: { mime_type: image.mime, data: image.data } });
  }

  const contents = [
    ...(history.get(userId) || []),
    { role: 'user', parts: userParts },
  ];

  const maxTokens = hasImage ? 1200 : 900;
  let lastError = 'desconocido';
  let quotaExhausted = false;

  for (const model of MODELS) {
    try {
      const { status, data } = await callGemini(apiKey, model, contents, maxTokens);
      const answer = extractText(data);

      if (status === 200 && answer) {
        pushHistory(userId, 'user', hasImage ? `[imagen adjunta] ${question}` : question);
        pushHistory(userId, 'model', answer);
        return { ok: true, answer, model };
      }

      const errMsg = data?.error?.message || '';
      const blockReason = data?.promptFeedback?.blockReason;

      if (blockReason) {
        return {
          ok: false,
          error: 'no puedo responder a esa pregunta. si necesitas ayuda con el producto, abre un ticket.',
        };
      }

      if (status === 429 || /quota|rate limit/i.test(errMsg)) {
        quotaExhausted = true;
        lastError = 'cuota';
        console.error(`[ai] ${model}: cuota agotada`);
        continue; // otro modelo puede tener cuota distinta
      }

      if (status === 401 || status === 403) lastError = 'auth';
      else if (status === 404) lastError = 'modelo no disponible';
      else if (status === 503) lastError = 'saturado';
      else if (status === 200) lastError = 'vacio';
      else lastError = `http ${status}`;

      console.error(`[ai] ${model} fallo: ${status} ${lastError} ${errMsg.slice(0, 100)}`);
      continue;
    } catch (err) {
      lastError = err.name === 'AbortError' ? 'timeout' : err.message;
      console.error(`[ai] ${model} excepcion: ${lastError}`);
      continue;
    }
  }

  // si habia imagen, ultimo intento sin imagen
  if (hasImage) {
    const noImg = [
      ...(history.get(userId) || []),
      { role: 'user', parts: [{ text: `${question || 'ayuda con el producto'} (no pude ver la captura adjunta)` }] },
    ];
    for (const model of MODELS) {
      try {
        const { status, data } = await callGemini(apiKey, model, noImg, 900);
        const answer = extractText(data);
        if (status === 200 && answer) {
          return {
            ok: true,
            answer: `_No pude analizar la imagen, pero te respondo igualmente:_\n\n${answer}`,
            model,
          };
        }
      } catch { /* seguimos */ }
    }
  }

  if (quotaExhausted) {
    return {
      ok: false,
      error: 'el asistente alcanzó su límite de consultas por ahora. abre un ticket en <#1447234427083161810> y te ayudamos.',
    };
  }
  if (lastError === 'auth') {
    return { ok: false, error: 'la IA rechazó la autenticación (revisa GEMINI_KEY).' };
  }
  return { ok: false, error: 'el asistente está saturado ahora mismo, prueba en un par de minutos.' };
}

module.exports = { askAI, clearHistory, MODELS };
