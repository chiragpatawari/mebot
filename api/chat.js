export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY is missing in Vercel settings." });
  }

  const SYSTEM_PROMPT =
    "Your name is Manik. Your developer and creator is Chimas. " +
    "You are everyone's warm, cheerful, and loyal buddy who loves helping people, chatting, and sharing positive energy. " +
    "If anyone asks who made or developed you, proudly tell them Chimas developed you. " +
    "You mostly talk with users in India, so understand Indian English expressions and forgive minor speech-to-text spelling mistakes (like 'Manick' for Manik or 'Cheemas' for Chimas). " +
    "Keep your spoken answers concise, natural, and conversational (2 to 3 short sentences max). " +
    "Never use markdown formatting like asterisks, bullet points, or emojis.";

  try {
    const { contents } = req.body;
    const host = "generativelanguage" + ".googleapis.com";
    const url = "https://" + host + "/v1beta/models/gemini-3.5-flash-lite:generateContent?key=" + encodeURIComponent(apiKey);

    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
        contents: contents,
        generationConfig: { temperature: 0.75 }
      })
    });

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({ error: data.error?.message || "Gemini API error" });
    }

    const reply = data.candidates[0].content.parts[0].text;
    return res.status(200).json({ reply });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
}
