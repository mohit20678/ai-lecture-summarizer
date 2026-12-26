const fs = require("fs");
const path = require("path");
const { OpenAI } = require("openai");
const { Groq } = require("groq-sdk");
const { retryWithBackoff } = require("./aiError");

const SCHEMA = `{"title":"short title","summary":"overview in 3 to 4 sentences","topics":[{"heading":"topic name","explanation":"clear, detailed explanation in 2 to 4 short paragraphs separated by \\n\\n","keyPoints":["3 to 6 short points"],"example":"one example from the text, or an empty string","visual":{"type":"none"}}],"glossary":[{"term":"term","meaning":"short meaning"}],"formulas":[{"name":"short name","expression":"the formula exactly as written in the text","meaning":"what it means, with each symbol explained"}],"importantTopics":[{"topic":"topic name","why":"why it seems important, for example repeated or stressed in the text"}],"keyPoints":["5 to 8 overall key points"],"revisionQuestions":["4 to 6 self-test questions"]}`;

const RULES = `Reply with ONLY a JSON object and no other text, in exactly this shape:
${SCHEMA}
For each topic, replace the visual with the best fit:
{"type":"flow","title":"...","steps":["3 to 6 short steps"]} for a process or sequence,
{"type":"compare","title":"...","columns":["Item","Feature A","Feature B"],"rows":[["...","...","..."]]} for comparing things (2 to 5 rows),
{"type":"concept","title":"...","center":"main idea","branches":["3 to 6 short parts"]} for one idea with parts,
{"type":"none"} when no visual fits.
Keep every visual label under 8 words.
List formulas, symbols and equations only if they appear in the text, otherwise use an empty list. Copy mathematical notation exactly and write "(unclear in source)" if part of it is unclear.
For importantTopics, pick 2 to 5 topics the text repeats or stresses. Describe them as likely important, never as guaranteed exam questions.
Use only information from the text. Do not invent facts, numbers or formulas. If something is unclear in the source, say it is unclear.`;

function buildPrompt(opts) {
  const o = opts || {};
  let p =
    "You are a study assistant for university students.\nYou receive lecture text (a transcript or notes) and turn it into detailed study notes, topic by topic.\n" +
    RULES;
  if (o.length === "short") {
    p += "\nLength: keep it concise. Write 3 to 4 topics, one short paragraph each, and 3 key points per topic.";
  } else if (o.length === "detailed") {
    p += "\nLength: be thorough. Write 6 to 10 topics covering everything, with fuller explanations.";
  } else {
    p += "\nLength: write 4 to 8 topics in the order they appear.";
  }
  if (o.simple) {
    p += "\nStyle: use very simple language for a beginner. Use short sentences, explain every technical word and add everyday comparisons where they help.";
  }
  if (o.language) {
    p += "\nLanguage: write all text values in " + o.language + ". Keep the JSON keys in English.";
  } else {
    p += "\nLanguage: reply in the same language as the text.";
  }
  return p;
}

// Groq is used automatically when GROQ_API_KEY is set; otherwise OpenAI is used.
function getProvider() {
  const override = String(process.env.AI_PROVIDER || "").toLowerCase();
  const hasGroq = Boolean(process.env.GROQ_API_KEY && process.env.GROQ_API_KEY !== "your_key_here");
  if (override === "groq") return "groq";
  if (override === "openai") return "openai";
  return hasGroq ? "groq" : "openai";
}

function getClient() {
  if (getProvider() === "groq") {
    const key = process.env.GROQ_API_KEY;
    if (!key || key === "your_key_here") {
      throw new Error("GROQ_API_KEY is missing in server/.env");
    }
    return new Groq({ apiKey: key, timeout: 180000, maxRetries: 0 });
  }
  const key = process.env.OPENAI_API_KEY;
  if (!key || key === "your_key_here") {
    throw new Error("OPENAI_API_KEY is missing in server/.env");
  }
  return new OpenAI({ apiKey: key, timeout: 180000, maxRetries: 0 });
}

// One text-in / text-out helper used by summaries, flashcards, quiz and chat.
async function askAI(instructions, input) {
  const client = getClient();
  const response = await retryWithBackoff(
    async () => {
      if (getProvider() === "groq") {
        return await client.chat.completions.create({
          model: process.env.GROQ_MODEL || "qwen/qwen3.8-27b",
          messages: [
            { role: "system", content: instructions },
            { role: "user", content: input },
          ],
          temperature: 0.4,
          max_tokens: 4000,
        });
      }
      return await client.responses.create({
        model: process.env.SUMMARY_MODEL || "gpt-6-luna",
        instructions,
        input,
      });
    },
    3,
    2000
  );
  return getProvider() === "groq"
    ? response.choices?.[0]?.message?.content || ""
    : response.output_text || "";
}

async function transcribeAudio(input) {
  const client = getClient();
  // Accept a Buffer (Vercel memory upload) or a local file path.
  const file = Buffer.isBuffer(input)
    ? new File([input], "lecture-audio.webm")
    : fs.createReadStream(input);

  if (getProvider() === "groq") {
    const result = await client.audio.transcriptions.create({
      file,
      model: process.env.GROQ_TRANSCRIBE_MODEL || "whisper-large-v3-turbo",
      response_format: "text",
    });
    return typeof result === "string" ? result : result.text;
  }

  const result = await client.audio.transcriptions.create({
    file,
    model: process.env.TRANSCRIBE_MODEL || "gpt-transcribe",
  });
  return result.text;
}

async function extractImageText(buffer, originalname) {
  const ext = String(path.extname(originalname || "").toLowerCase());
  const mimeType = ext === ".jpg" ? "jpeg" : ext.replace(".", "") || "png";
  const base64 = buffer.toString("base64");
  const imageUrl = `data:image/${mimeType};base64,${base64}`;

  const instructions =
    "You are a study assistant. Extract all readable text from the image. Return the text as a single block. Do not summarize, do not add analysis. If you see formulas or equations, write them out exactly as they appear.";

  // Groq accounts may not include a vision model; use it only when configured.
  if (getProvider() === "groq" && process.env.GROQ_VISION_MODEL) {
    const client = getClient();
    const response = await client.chat.completions.create({
      model: process.env.GROQ_VISION_MODEL,
      messages: [
        {
          role: "user",
          content: [
            { type: "text", text: "Extract all text from this image. Return only the text content." },
            { type: "image_url", image_url: { url: imageUrl } },
          ],
        },
      ],
    });
    return response.choices?.[0]?.message?.content || "";
  }

  if (!process.env.OPENAI_API_KEY || process.env.OPENAI_API_KEY === "your_key_here") {
    throw new Error("Image reading needs a vision model. Set GROQ_VISION_MODEL or OPENAI_API_KEY in server/.env.");
  }
  const client = new OpenAI({ apiKey: process.env.OPENAI_API_KEY, maxRetries: 0, timeout: 180000 });
  const response = await client.responses.create({
    model: process.env.SUMMARY_MODEL || "gpt-6-luna",
    input: [
      {
        role: "user",
        content: [
          { type: "input_text", text: "Extract all text from this image. Return only the text content, do not invent or summarize. If there are formulas, write them out exactly." },
          { type: "input_image", image_url: imageUrl },
        ],
      },
    ],
    instructions,
  });
  return response.output_text || "";
}

function repairJson(text) {
  const stack = [];
  let out = "";
  let inStr = false;
  let esc = false;
  for (const ch of text) {
    if (inStr) {
      out += ch;
      if (esc) esc = false;
      else if (ch === "\\") esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
      continue;
    }
    if (ch === "{" || ch === "[") {
      stack.push(ch);
      out += ch;
      continue;
    }
    if (ch === "}" || ch === "]") {
      const want = ch === "}" ? "{" : "[";
      if (stack[stack.length - 1] === want) {
        stack.pop();
        out += ch;
      }
      continue;
    }
    out += ch;
  }
  while (stack.length) out += stack.pop() === "{" ? "}" : "]";
  return out;
}

function parseNotes(raw) {
  const cleaned = String(raw || "").replace(/```json|```/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  const body = start >= 0 && end > start ? cleaned.slice(start, end + 1) : cleaned;
  for (const candidate of [body, repairJson(body)]) {
    try {
      const data = JSON.parse(candidate);
      if (data && typeof data === "object" && !Array.isArray(data)) return data;
    } catch (err) {}
  }
  return null;
}

async function summarizeText(text, opts) {
  const instructions = buildPrompt(opts);
  const raw = await askAI(instructions, text.slice(0, 30000));
  const notes = parseNotes(raw);
  if (notes && notes.title) {
    for (const k of ["topics", "glossary", "formulas", "importantTopics", "keyPoints", "revisionQuestions"]) {
      if (!Array.isArray(notes[k])) notes[k] = [];
    }
    return notes;
  }
  throw new Error("The AI returned an unreadable answer. Please try again.");
}

module.exports = { transcribeAudio, summarizeText, askAI, extractImageText, getProvider };
