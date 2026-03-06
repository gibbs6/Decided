import express from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const app = express();
const client = new Anthropic();

app.use(express.json());
app.use(express.static(join(__dirname, 'public')));

app.post('/api/suggest-values', async (req, res) => {
  const { decision } = req.body;

  if (!decision?.trim()) {
    return res.status(400).json({ error: 'Decision text is required' });
  }

  try {
    const response = await client.messages.create({
      model: 'claude-opus-4-6',
      max_tokens: 512,
      messages: [
        {
          role: 'user',
          content: `I need to make this decision: "${decision.trim()}"

Suggest 7-8 core values or criteria that are most relevant and important when making this specific decision. These should be concrete, measurable factors that would help objectively evaluate options.

Return ONLY a valid JSON array of short strings (2-5 words each). No explanation, no markdown, no code blocks. Just the raw JSON array.

Example format: ["Factor One", "Factor Two", "Factor Three"]`,
        },
      ],
    });

    const text = response.content[0].text.trim();
    const match = text.match(/\[[\s\S]*?\]/);

    if (!match) {
      return res.json({ suggestions: [] });
    }

    const suggestions = JSON.parse(match[0]);
    res.json({ suggestions: Array.isArray(suggestions) ? suggestions : [] });
  } catch (err) {
    console.error('Claude API error:', err.message);
    res.status(500).json({ error: 'Failed to generate suggestions. Please check your ANTHROPIC_API_KEY.' });
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`\n🎯 Decided app running at http://localhost:${PORT}\n`);
});
