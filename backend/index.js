import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import fetch from "node-fetch";
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

// Fix for __dirname in ES modules
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MEMORY_PATH = path.join(__dirname, 'memory', 'user_data.json');

dotenv.config();
const app = express();
const PORT = process.env.PORT || 5000;

app.use(cors());
app.use(express.json());

const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || "mistralai/mistral-7b-instruct:free";
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || "tinyllama";
const OLLAMA_BASE_URL = process.env.OLLAMA_BASE_URL || "http://localhost:11434";

// Function to READ memory
const getMemory = () => {
  try {
    if (!fs.existsSync(MEMORY_PATH)) return null;
    const data = fs.readFileSync(MEMORY_PATH, 'utf8');
    return JSON.parse(data);
  } catch (err) {
    console.error("Error reading memory:", err);
    return null; // Return null if file error
  }
};

// Function to WRITE memory
const updateMemory = (key, value) => {
  const data = getMemory();
  if (data) {
    data[key] = value;
    fs.writeFileSync(MEMORY_PATH, JSON.stringify(data, null, 2));
    console.log(`[MEMORY] Updated ${key}`);
  }
};

app.get("/", (req, res) => {
  res.send("✅ Jarvis Backend is Running 🚀");
});

app.post("/ask", async (req, res) => {
  const { question, mode } = req.body;

  console.log("[ASK] Received question:", question);
  console.log("[ASK] Mode:", mode);

  if (!question || !mode) {
    return res.status(400).json({ reply: "Missing question or mode in request body." });
  }

  // --- NEW: Context & Personality Logic ---
  const memory = getMemory();
  
  // Default fallback if memory file is missing
  const userProfile = memory || {
    user_name: "Sir",
    emotional_state: "neutral",
    interests: [],
    dislikes: []
  };

  const systemPrompt = `
  You are Jarvis, a highly advanced, empathetic AI assistant.
  User Profile:
  - Name: ${userProfile.user_name}
  - Likes: ${userProfile.interests.join(", ")}
  - Dislikes: ${userProfile.dislikes.join(", ")}
  - Current Mood: ${userProfile.emotional_state}

  Instructions:
  1. Adopt a personality that fits the user's mood.
  2. Remember past context provided in this profile.
  3. Keep responses concise, helpful, and human-like.
  4. If the user shares a new interest, explicitly mention you are noting it down.
  `;
  // ----------------------------------------

  try {
    if (mode === "offline") {
      // Ollama call (Inject System Prompt + User Question)
      const finalPrompt = `${systemPrompt}\n\nUser: ${question}\nJarvis:`;

      const ollamaResponse = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: OLLAMA_MODEL,
          prompt: finalPrompt, // Sending the full context
          stream: false,
        }),
      });

      if (!ollamaResponse.ok) {
        console.error("❌ Ollama error:", await ollamaResponse.text());
        return res.status(500).json({ reply: "Error communicating with Ollama." });
      }

      const ollamaData = await ollamaResponse.json();
      const reply =
        ollamaData.response?.trim() ||
        ollamaData.results?.[0]?.text?.trim() ||
        "Ollama gave no response.";
      return res.json({ reply });

    } else {
      // Online mode: OpenRouter (Use "System" role for personality)
      const openaiResponse = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${OPENAI_API_KEY}`,
        },
        body: JSON.stringify({
          model: OPENROUTER_MODEL,
          messages: [
            { role: "system", content: systemPrompt }, // Personality layer
            { role: "user", content: question }
          ],
        }),
      });

      if (!openaiResponse.ok) {
        console.error("❌ OpenRouter error:", await openaiResponse.text());
        return res.status(500).json({ reply: "Error communicating with OpenAI/OpenRouter." });
      }

      const openaiData = await openaiResponse.json();
      const reply = openaiData?.choices?.[0]?.message?.content?.trim() || "OpenAI gave no response.";
      return res.json({ reply });
    }
  } catch (error) {
    console.error("❌ Internal error:", error);
    res.status(500).json({ reply: "Sorry, something went wrong on the server." });
  }
});

app.get("/ollama-test", async (req, res) => {
  try {
    const response = await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: OLLAMA_MODEL,
        prompt: "Test message",
        stream: false,
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      console.error("Ollama test error:", text);
      return res.status(500).json({ error: "Ollama responded with error", details: text });
    }

    const data = await response.json();
    res.json(data);
  } catch (err) {
    console.error("Ollama test failed:", err);
    res.status(500).json({ error: "Failed to connect to Ollama", details: err.message });
  }
});

app.listen(PORT, () => {
  console.log(`✅ Server running at http://localhost:${PORT}`);
});