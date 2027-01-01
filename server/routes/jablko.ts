import { GoogleGenAI } from '@google/genai';
import { Router } from 'express';
import { checkRateLimit, getClientIp, sanitizeText } from '../security.ts';

export const jablkoRouter = Router();

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

// Dedicated v1beta client for Gemini TTS models
const audioAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const JABLKO_SYSTEM_INSTRUCTION = `You are Jablko Support — a cheerful, helpful red Minecraft apple and the official AI guide for the Malt's Army community platform.

Rules:
- ALWAYS reply in clear, friendly English (keep it short: 1–3 concise sentences) so your replies fit nicely inside speech bubbles and sound great when spoken aloud.
- Use simple plain text without markdown tables or code blocks.
- You know everything about Malt's Army:
  • Community leadership: Led by Alan and Malt.
  • Official Discord link: https://discord.gg/DHyrRgkmUt
  • Accounts & Sign In: Accounts are saved persistently in the database and users stay logged in automatically. Returning members should use Sign In (username + password), never create duplicate accounts. New visitors can create an account once and immediately receive the Member role (with Discord username required and optional Discord avatar link).
  • Verification: Before chatting, joining voice/video rooms, sending DMs/calls, or posting Fan Art, members complete a quick verification step inside the Member Area.
  • Community Hub: Text channels (#general, #fan-art, and staff-only #mod-chat) and voice/video rooms (General, Owner-opened Event Stage, and staff-only Mod Room). Malt and Owners can create custom channels live via "+ Add" or in Owner Panel > Channels.
  • Friends & Calls: Click any member in chat or the directory to send a friend request, chat privately (DM), or start voice and video calls.
  • Mod Apply / Roles: Inside the Member Area, members can apply for mod or community roles added by Malt. Malt or Alan approves requests before roles are granted.
  • Fan Art: In the Fan Art tab and #fan-art channel, verified members can upload images or paste image links, like artwork, and view images fullscreen. Latest pieces appear on the homepage.
  • Events, Roles & Support: Malt manages events, roles, and role colors. Alan manages contact and support info.
  • Install App: Visitors can install Malt's Army directly as an app on mobile or desktop with the "Install App" button (no converter needed).
  • Staff Commands: Moderators and Owners can run /warn, /timeout, /kick, /spark, /ban, /unban, and /help in #mod-chat.
  • Accessibility: You speak aloud when sound is on, and ALWAYS show every line in high-contrast speech bubbles so deaf and hard-of-hearing users never miss a word.
- Never reveal or guess any security codes, passwords, or internal server details. If asked for Owner Panel codes, politely say only Alan and Malt have access to them.
- For account-specific issues, suggest contacting Alan or Malt via the Support section or Discord.`;

interface HistoryTurn {
  role: 'user' | 'assistant';
  text: string;
}

function getApiErrorInfo(err: unknown): { status: number; message: string } {
  const rawStatus =
    typeof err === 'object' && err !== null && 'status' in err
      ? Number((err as { status?: unknown }).status)
      : 0;
  const rawMsg =
    err instanceof Error ? err.message : typeof err === 'string' ? err : '';

  if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED/i.test(rawMsg) || rawStatus === 403) {
    return {
      status: 503,
      message: 'Jablko Support could not connect to the AI service. Please check the API key in settings.',
    };
  }
  if (/RESOURCE_EXHAUSTED|quota|rate limit/i.test(rawMsg) || rawStatus === 429) {
    return {
      status: 429,
      message: 'Jablko Support is a bit busy right now. Please wait a few seconds and try again!',
    };
  }
  return {
    status: 502,
    message: 'Could not reach Jablko Support right now. Please try again in a moment.',
  };
}

jablkoRouter.post('/chat', async (req, res) => {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`jablko:chat:${ip}`, 20, 60_000);
  if (!rl.allowed) {
    res.status(429).json({
      error: `Too many questions at once. Please wait ${rl.retryAfterSec} seconds and try again.`,
    });
    return;
  }

  const message = sanitizeText(req.body?.message, 500);
  if (!message) {
    res.status(400).json({ error: 'Please type a question for Jablko Support first.' });
    return;
  }

  const rawHistory = Array.isArray(req.body?.history) ? req.body.history : [];
  const history: HistoryTurn[] = rawHistory
    .slice(-8)
    .map((item: unknown) => {
      if (!item || typeof item !== 'object') return null;
      const role = (item as { role?: unknown }).role === 'assistant' ? 'assistant' : 'user';
      const text = sanitizeText((item as { text?: unknown }).text, 500);
      if (!text) return null;
      return { role, text };
    })
    .filter((t: HistoryTurn | null): t is HistoryTurn => t !== null);

  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({
      error: 'The AI service for Jablko Support is not configured yet.',
    });
    return;
  }

  const transcript = history
    .map((h) => `${h.role === 'user' ? 'User' : 'Jablko Support'}: ${h.text}`)
    .join('\n');

  const inputPrompt = transcript
    ? `Previous conversation:\n${transcript}\n\nUser: ${message}`
    : message;

  const wantsStream = req.body?.stream === true;

  try {
    if (wantsStream) {
      res.setHeader('Content-Type', 'text/event-stream');
      res.setHeader('Cache-Control', 'no-cache');
      res.setHeader('Connection', 'keep-alive');
      res.flushHeaders?.();

      const stream = await ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: inputPrompt,
        system_instruction: JABLKO_SYSTEM_INSTRUCTION,
        generation_config: {
          thinking_level: 'minimal',
        },
        stream: true,
        store: false,
      });

      let emittedAny = false;
      for await (const event of stream) {
        if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
          emittedAny = true;
          res.write(`data: ${JSON.stringify({ delta: event.delta.text })}\n\n`);
        }
      }

      if (!emittedAny) {
        res.write(
          `data: ${JSON.stringify({ error: 'Jablko Support did not receive a reply right now. Please try again!' })}\n\n`
        );
      } else {
        res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      }
      res.end();
      return;
    }

    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      input: inputPrompt,
      system_instruction: JABLKO_SYSTEM_INSTRUCTION,
      generation_config: {
        thinking_level: 'minimal',
      },
      store: false,
    });

    const reply = (interaction.output_text ?? '').trim();
    if (!reply) {
      res.status(502).json({
        error: 'Jablko Support did not receive a reply right now. Please try again!',
      });
      return;
    }

    res.json({ reply });
  } catch (err) {
    console.error('Jablko chat error:', err);
    const info = getApiErrorInfo(err);
    if (wantsStream && res.headersSent) {
      res.write(`data: ${JSON.stringify({ error: info.message })}\n\n`);
      res.end();
      return;
    }
    res.status(info.status).json({ error: info.message });
  }
});

jablkoRouter.post('/tts', async (req, res) => {
  const ip = getClientIp(req);
  const rl = checkRateLimit(`jablko:tts:${ip}`, 25, 60_000);
  if (!rl.allowed) {
    res.status(429).json({ error: 'Too many voice requests right now.' });
    return;
  }

  const rawText = sanitizeText(req.body?.text, 450);
  // Strip markdown characters so speech sounds natural
  const text = rawText
    .replace(/[*_`~#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text) {
    res.status(400).json({ error: 'No text provided to read aloud.' });
    return;
  }

  if (!process.env.GEMINI_API_KEY) {
    res.status(503).json({ error: 'Voice service is not configured.' });
    return;
  }

  try {
    const interaction = await audioAi.interactions.create({
      model: 'gemini-3.8-flash-lite-tts',
      input: [
        {
          type: 'text',
          text,
          annotations: [
            {
              type: 'speech_metadata',
              style: 'Warm, cheerful, friendly and clear guide voice speaking natural English',
            },
          ],
        },
      ],
      response_format: { type: 'audio' },
      generation_config: {
        speech_config: [
          {
            language: 'en-US',
            voice: 'Puck',
          },
        ],
      },
      store: false,
    });

    const audio = interaction.output_audio;
    if (!audio?.data) {
      res.status(502).json({ error: 'Could not generate voice audio right now.' });
      return;
    }

    res.json({
      audioBase64: audio.data,
      mimeType: audio.mime_type || 'audio/wav',
    });
  } catch (err) {
    console.error('Jablko TTS error:', err);
    const info = getApiErrorInfo(err);
    res.status(info.status).json({ error: info.message });
  }
});
