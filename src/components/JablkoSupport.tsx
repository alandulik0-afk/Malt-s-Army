import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Captions,
  Compass,
  Loader2,
  MessageCircle,
  Play,
  RotateCcw,
  Send,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useApp } from '../context/AppContext';

const JABLKO_AVATAR_URL = '/src/assets/images/jablko_apple_mascot_1798806148422.jpg';
const TOUR_DONE_KEY = 'malts_army_jablko_tour_done';
const SOUND_PREF_KEY = 'malts_army_jablko_sound';

interface TourStep {
  id: string;
  title: string;
  bubble: string;
  targetId?: string;
}

const TOUR_STEPS: TourStep[] = [
  {
    id: 'welcome',
    title: "Hi! I'm Jablko Support",
    bubble:
      "Welcome to Malt's Army! I'm your red apple guide. Everything I say shows in speech bubbles and you can talk to me during the tour or skip anytime.",
  },
  {
    id: 'community',
    title: 'Community & Leadership',
    bubble:
      'Alan & Malt lead the community. Sign in with your saved account anytime — or create one once to get Member and verify for chat, voice, and Discord.',
    targetId: 'community',
  },
  {
    id: 'events',
    title: 'Events',
    bubble:
      'Upcoming community events managed by Malt appear right here so you never miss game nights.',
    targetId: 'events',
  },
  {
    id: 'roles',
    title: 'Roles & Colors',
    bubble:
      'See custom roles and colors created by Malt. Want your mod role here? Apply inside the Member Area.',
    targetId: 'roles',
  },
  {
    id: 'fan-art',
    title: 'Fan Art',
    bubble:
      'Community artwork lives here and in #fan-art. Verified members can upload art, like posts, and view fullscreen.',
    targetId: 'fan-art',
  },
  {
    id: 'support',
    title: 'Support & Contact',
    bubble:
      "Need help from Alan or Malt? Support details live right here, and you can install Malt's Army as an app too.",
    targetId: 'support',
  },
  {
    id: 'done',
    title: "You're All Set!",
    bubble:
      "I'll stay right here in the corner. Click me anytime you have questions or need help!",
  },
];

const QUICK_QUESTIONS = [
  'How do I sign in?',
  'How do I verify?',
  'How do I apply for mod?',
  'How do I post Fan Art?',
  'How do I install the app?',
];

interface ChatEntry {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  error?: boolean;
}

function TalkingBars() {
  return (
    <span className="inline-flex items-end gap-[2px] h-3.5" aria-hidden="true">
      <span className="w-[2.5px] rounded-full bg-rose-400 jablko-wave-bar" style={{ animationDelay: '0ms' }} />
      <span className="w-[2.5px] rounded-full bg-pink-400 jablko-wave-bar" style={{ animationDelay: '150ms' }} />
      <span className="w-[2.5px] rounded-full bg-purple-400 jablko-wave-bar" style={{ animationDelay: '300ms' }} />
    </span>
  );
}

function ApplePortrait({
  size = 'md',
  speaking = false,
}: {
  size?: 'sm' | 'md';
  speaking?: boolean;
}) {
  const dims =
    size === 'sm' ? 'w-11 h-11 rounded-xl' : 'w-14 h-14 rounded-2xl';

  return (
    <div
      className={`relative shrink-0 ${dims} overflow-hidden border-2 ${
        speaking
          ? 'border-rose-400 shadow-[0_0_20px_rgba(244,63,94,0.65)] jablko-talk'
          : 'border-rose-500/70 shadow-[0_0_14px_rgba(244,63,94,0.35)] jablko-float'
      } bg-[#0d0a13]`}
    >
      <img
        src={JABLKO_AVATAR_URL}
        alt="Jablko Support — a red apple"
        referrerPolicy="no-referrer"
        className="w-full h-full object-cover"
      />
      {speaking && (
        <span className="absolute bottom-0.5 right-0.5 px-1 py-0.5 rounded bg-black/75 border border-rose-400/50">
          <TalkingBars />
        </span>
      )}
    </div>
  );
}

export function JablkoSupport() {
  const { route, navigate } = useApp();

  const [tourActive, setTourActive] = useState<boolean>(() => {
    try {
      return localStorage.getItem(TOUR_DONE_KEY) !== '1';
    } catch {
      return false;
    }
  });
  const [stepIdx, setStepIdx] = useState(0);

  // Start Jablko's welcome tour immediately after a new Member account is created.
  useEffect(() => {
    const startOnboarding = () => {
      try {
        localStorage.removeItem(TOUR_DONE_KEY);
      } catch {
        // ignore storage restrictions; the tour can still start in this session
      }
      setStepIdx(0);
      setTourActive(true);
      setChatOpen(false);
    };
    window.addEventListener('malts-army:jablko-onboarding', startOnboarding);
    return () => window.removeEventListener('malts-army:jablko-onboarding', startOnboarding);
  }, []);
  const [tourCustomReply, setTourCustomReply] = useState<{
    text: string;
    question: string;
    error?: boolean;
  } | null>(null);
  const [chatOpen, setChatOpen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(SOUND_PREF_KEY);
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const [pendingSpeechText, setPendingSpeechText] = useState<string | null>(null);
  const [lastBubbleText, setLastBubbleText] = useState<string>(
    'Need help? Ask me!'
  );
  const [messages, setMessages] = useState<ChatEntry[]>([
    {
      id: 'intro',
      role: 'assistant',
      text: "Hi! I'm Jablko Support, your red apple guide. Ask me anything about Malt's Army — I reply with voice and clear speech bubbles!",
    },
  ]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [showCornerBubble, setShowCornerBubble] = useState(true);

  const speakReqIdRef = useRef(0);
  const highlightedElRef = useRef<HTMLElement | null>(null);
  const chatScrollRef = useRef<HTMLDivElement | null>(null);

  const clearHighlight = useCallback(() => {
    if (highlightedElRef.current) {
      highlightedElRef.current.classList.remove('jablko-tour-highlight');
      highlightedElRef.current = null;
    }
  }, []);

  const stopSpeech = useCallback(() => {
    speakReqIdRef.current += 1;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
          window.speechSynthesis.cancel();
        }
      } catch {
        // ignore
      }
    }
    setIsSpeaking(false);
  }, []);

  const lockedVoiceUriRef = useRef<string | null>(null);

  const pickEnglishVoice = useCallback((): SpeechSynthesisVoice | null => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return null;

    // Keep the exact same voice locked for both the guided tour and chat guide
    if (lockedVoiceUriRef.current) {
      const locked = voices.find((v) => v.voiceURI === lockedVoiceUriRef.current);
      if (locked) return locked;
    }

    const preferred = [
      'Google US English',
      'Samantha',
      'Daniel',
      'Google UK English Male',
      'Alex',
      'Microsoft Aria',
      'Microsoft Jenny',
    ];
    let chosen: SpeechSynthesisVoice | null = null;
    for (const name of preferred) {
      const match = voices.find((v) => v.name.includes(name));
      if (match) {
        chosen = match;
        break;
      }
    }
    if (!chosen) {
      chosen =
        voices.find((v) => v.lang.toLowerCase() === 'en-us') ||
        voices.find((v) => v.lang.toLowerCase().startsWith('en')) ||
        voices[0] ||
        null;
    }
    if (chosen) {
      lockedVoiceUriRef.current = chosen.voiceURI;
    }
    return chosen;
  }, []);

  // Preload and lock system voice immediately so tour and chat always match
  useEffect(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    pickEnglishVoice();
    const onVoices = () => pickEnglishVoice();
    window.speechSynthesis.addEventListener?.('voiceschanged', onVoices);
    return () => {
      window.speechSynthesis.removeEventListener?.('voiceschanged', onVoices);
    };
  }, [pickEnglishVoice]);

  const queueUtterance = useCallback(
    (rawChunk: string, reqId: number) => {
      const cleaned = rawChunk.replace(/[*_`~#>]/g, '').replace(/\s+/g, ' ').trim();
      if (!cleaned) return;
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

      const utter = new SpeechSynthesisUtterance(cleaned);
      const voice = pickEnglishVoice();
      if (voice) {
        utter.voice = voice;
        utter.lang = voice.lang;
      } else {
        utter.lang = 'en-US';
      }
      utter.rate = 1.24;
      utter.pitch = 1.08;
      utter.volume = 1;

      utter.onstart = () => {
        if (speakReqIdRef.current === reqId) {
          setIsSpeaking(true);
          setAutoplayBlocked(false);
        }
      };
      utter.onend = () => {
        if (
          speakReqIdRef.current === reqId &&
          !window.speechSynthesis.pending &&
          !window.speechSynthesis.speaking
        ) {
          setIsSpeaking(false);
        }
      };
      utter.onerror = (ev) => {
        if (speakReqIdRef.current !== reqId) return;
        if (ev.error === 'not-allowed') {
          setAutoplayBlocked(true);
        }
        if (!window.speechSynthesis.pending) {
          setIsSpeaking(false);
        }
      };

      window.speechSynthesis.speak(utter);
    },
    [pickEnglishVoice]
  );

  const speakText = useCallback(
    (text: string, force = false) => {
      const cleaned = text.replace(/[*_`~#>]/g, '').replace(/\s+/g, ' ').trim();
      if (!cleaned) return;
      setLastBubbleText(cleaned);

      if (!soundEnabled && !force) {
        stopSpeech();
        return;
      }

      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setIsSpeaking(false);
        return;
      }

      stopSpeech();
      const reqId = speakReqIdRef.current;
      setPendingSpeechText(cleaned);
      setAutoplayBlocked(false);

      try {
        // Ensure Chrome isn't left paused before speaking immediately
        if (window.speechSynthesis.paused) {
          window.speechSynthesis.resume();
        }
        queueUtterance(cleaned, reqId);

        // If browser silently blocks autoplay before user gesture, unlock on first tap/click
        window.setTimeout(() => {
          if (
            speakReqIdRef.current === reqId &&
            !window.speechSynthesis.speaking &&
            !window.speechSynthesis.pending
          ) {
            setAutoplayBlocked(true);
          }
        }, 320);
      } catch {
        if (speakReqIdRef.current === reqId) {
          setIsSpeaking(false);
          setAutoplayBlocked(true);
        }
      }
    },
    [queueUtterance, soundEnabled, stopSpeech]
  );

  // Auto-unlock voice on the user's very first interaction anywhere on the page
  useEffect(() => {
    if (!autoplayBlocked || !soundEnabled || !pendingSpeechText) return;
    const unlock = () => {
      setAutoplayBlocked(false);
      speakText(pendingSpeechText, true);
    };
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [autoplayBlocked, soundEnabled, pendingSpeechText, speakText]);

  const speakTextRef = useRef(speakText);
  useEffect(() => {
    speakTextRef.current = speakText;
  }, [speakText]);

  const routeRef = useRef(route);
  useEffect(() => {
    routeRef.current = route;
  }, [route]);

  // Scroll + highlight target section & speak when tour step changes
  useEffect(() => {
    if (!tourActive) {
      clearHighlight();
      return;
    }

    const step = TOUR_STEPS[stepIdx];
    if (!step) return;
    setTourCustomReply(null);

    if (step.targetId) {
      if (routeRef.current !== 'home') {
        navigate('home');
      }
      const timer = window.setTimeout(() => {
        clearHighlight();
        const el = document.getElementById(step.targetId!);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          el.classList.add('jablko-tour-highlight');
          highlightedElRef.current = el;
        }
      }, 150);
      void speakTextRef.current(step.bubble);
      return () => window.clearTimeout(timer);
    }

    clearHighlight();
    if (step.id === 'welcome' && routeRef.current === 'home') {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    void speakTextRef.current(step.bubble);
  }, [tourActive, stepIdx, clearHighlight, navigate]);

  // Clean up speech and highlights on unmount
  useEffect(() => {
    return () => {
      stopSpeech();
      clearHighlight();
    };
  }, [stopSpeech, clearHighlight]);

  // Scroll chat to newest message
  useEffect(() => {
    if (chatOpen && chatScrollRef.current) {
      chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
    }
  }, [messages, chatOpen, sending]);

  const toggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    try {
      localStorage.setItem(SOUND_PREF_KEY, next ? '1' : '0');
    } catch {
      // ignore
    }
    if (!next) {
      stopSpeech();
      setAutoplayBlocked(false);
    } else if (tourActive) {
      const activeText = tourCustomReply?.text || TOUR_STEPS[stepIdx].bubble;
      void speakText(activeText, true);
    }
  };

  const finishTour = (openChatAfter: boolean) => {
    stopSpeech();
    clearHighlight();
    setTourActive(false);
    setTourCustomReply(null);
    setAutoplayBlocked(false);
    try {
      localStorage.setItem(TOUR_DONE_KEY, '1');
    } catch {
      // ignore
    }
    if (openChatAfter) {
      setChatOpen(true);
      setShowCornerBubble(false);
      setLastBubbleText('Need help? Ask me!');
    } else {
      setShowCornerBubble(true);
      setLastBubbleText("I'm here if you need help!");
    }
  };

  const startTourAgain = () => {
    setChatOpen(false);
    setShowCornerBubble(false);
    setTourCustomReply(null);
    navigate('home');
    setStepIdx(0);
    setTourActive(true);
  };

  const sendQuestion = async (raw: string, fromTour = false) => {
    const question = raw.trim();
    if (!question || sending) return;

    const assistantId = `a-${Date.now()}`;
    const userMsg: ChatEntry = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: question,
    };

    const nextHistory = messages
      .filter((m) => !m.error && m.id !== 'intro')
      .slice(-8)
      .map((m) => ({ role: m.role, text: m.text }));

    setMessages((prev) => [...prev, userMsg]);
    setDraft('');
    setSending(true);
    setLastBubbleText('Thinking...');

    if (fromTour) {
      setTourCustomReply({ question, text: '...' });
    }

    stopSpeech();
    const reqId = speakReqIdRef.current;

    try {
      const response = await fetch('/api/jablko/chat', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'MaltsArmy',
        },
        body: JSON.stringify({ message: question, history: nextHistory, stream: true }),
      });

      if (!response.ok || !response.body) {
        let errText = 'Could not reach Jablko Support right now. Please try again shortly.';
        try {
          const errJson = (await response.json()) as { error?: string };
          if (errJson?.error) errText = errJson.error;
        } catch {
          // keep default message
        }
        throw new Error(errText);
      }

      setMessages((prev) => [...prev, { id: assistantId, role: 'assistant', text: '' }]);

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let sseBuffer = '';
      let fullReply = '';
      let spokenUpTo = 0;

      const speakCompletedSentences = (flushAll = false) => {
        if (!soundEnabled) return;
        const remainder = fullReply.slice(spokenUpTo);
        if (!remainder.trim()) return;

        if (flushAll) {
          queueUtterance(remainder, reqId);
          spokenUpTo = fullReply.length;
          return;
        }

        const sentenceMatch = remainder.match(/^[\s\S]*?[.!?](?:\s|$)/);
        if (sentenceMatch && sentenceMatch[0].trim().length >= 8) {
          queueUtterance(sentenceMatch[0], reqId);
          spokenUpTo += sentenceMatch[0].length;
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        sseBuffer += decoder.decode(value, { stream: true });
        const events = sseBuffer.split('\n\n');
        sseBuffer = events.pop() || '';

        for (const evt of events) {
          const dataLine = evt
            .split('\n')
            .find((line) => line.startsWith('data:'));
          if (!dataLine) continue;
          const payloadStr = dataLine.slice(5).trim();
          if (!payloadStr) continue;
          const payload = JSON.parse(payloadStr) as {
            delta?: string;
            error?: string;
            done?: boolean;
          };
          if (payload.error) {
            throw new Error(payload.error);
          }
          if (payload.delta) {
            fullReply += payload.delta;
            setLastBubbleText(fullReply);
            setMessages((prev) =>
              prev.map((m) => (m.id === assistantId ? { ...m, text: fullReply } : m))
            );
            if (fromTour) {
              setTourCustomReply({ question, text: fullReply });
            }
            speakCompletedSentences(false);
          }
        }
      }

      if (!fullReply.trim()) {
        throw new Error('Jablko Support did not receive a reply right now. Please try again!');
      }

      setPendingSpeechText(fullReply.trim());
      speakCompletedSentences(true);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not reach Jablko Support right now. Please try again shortly.';
      setMessages((prev) => {
        const exists = prev.some((m) => m.id === assistantId);
        if (exists) {
          return prev.map((m) =>
            m.id === assistantId ? { ...m, text: msg, error: true } : m
          );
        }
        return [...prev, { id: assistantId, role: 'assistant', text: msg, error: true }];
      });
      if (fromTour) {
        setTourCustomReply({ question, text: msg, error: true });
      }
      setLastBubbleText(msg);
    } finally {
      setSending(false);
    }
  };

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendQuestion(draft, false);
  };

  const handleTourAskSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void sendQuestion(draft, true);
  };

  const currentStep = TOUR_STEPS[stepIdx];
  const isFirst = stepIdx === 0;
  const isLast = stepIdx === TOUR_STEPS.length - 1;
  const activeTourText = tourCustomReply ? tourCustomReply.text : currentStep.bubble;

  return (
    <>
      {/* ───── Compact Bottom-Right Guided Tour (page stays clearly visible!) ───── */}
      {tourActive && currentStep && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Jablko Support guided tour"
          className="fixed bottom-3 right-3 z-[90] w-[calc(100vw-1.5rem)] max-w-[355px] animate-fade-in"
        >
          <div className="rounded-2xl bg-[#110d18]/96 backdrop-blur-md border-2 border-rose-500/60 shadow-[0_14px_40px_rgba(0,0,0,0.65),0_0_24px_rgba(244,63,94,0.2)] p-3 sm:p-3.5 space-y-2.5">
            {/* Compact header */}
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[#261e34]">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-rose-400 truncate">
                  Jablko Support
                </span>
                <span className="text-[10px] text-[#847798] font-mono-tabular shrink-0">
                  {stepIdx + 1}/{TOUR_STEPS.length}
                </span>
                <span
                  title="Speech bubbles are always visible for accessibility"
                  className="inline-flex items-center text-rose-300"
                >
                  <Captions className="w-3.5 h-3.5" />
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={toggleSound}
                  title={soundEnabled ? 'Mute voice' : 'Unmute voice'}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border cursor-pointer transition-colors ${
                    soundEnabled
                      ? 'bg-rose-500/15 border-rose-500/50 text-rose-200'
                      : 'bg-[#181222] border-[#392c4e] text-[#b9adc9]'
                  }`}
                >
                  {soundEnabled ? <Volume2 className="w-3 h-3" /> : <VolumeX className="w-3 h-3" />}
                  <span>{soundEnabled ? 'ON' : 'OFF'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => finishTour(false)}
                  className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-md bg-[#181222] hover:bg-[#261e34] border border-[#392c4e] text-[11px] font-semibold text-[#F3EEF9] cursor-pointer"
                >
                  <X className="w-3 h-3" />
                  <span>Skip</span>
                </button>
              </div>
            </div>

            {/* Compact mascot + speech bubble */}
            <div className="flex items-start gap-2.5">
              <ApplePortrait size="sm" speaking={isSpeaking} />

              <div className="relative flex-1 min-w-0">
                <span
                  aria-hidden="true"
                  className="absolute -left-1.5 top-3 w-3 h-3 rotate-45 bg-[#FFF7F8] border-l border-b border-rose-300"
                />
                <div
                  role="status"
                  aria-live="polite"
                  className={`relative rounded-xl border px-3 py-2 text-[12.5px] leading-snug shadow-sm ${
                    tourCustomReply?.error
                      ? 'bg-rose-950/80 border-rose-500/60 text-rose-200'
                      : 'bg-[#FFF7F8] border-rose-300 text-[#2A1421]'
                  }`}
                >
                  {tourCustomReply ? (
                    <p className="text-[10.5px] font-semibold text-[#9F1239] truncate mb-0.5">
                      Q: {tourCustomReply.question}
                    </p>
                  ) : (
                    <h3 className="font-display text-[13px] font-extrabold text-[#9F1239] leading-tight mb-0.5">
                      {currentStep.title}
                    </h3>
                  )}

                  <p className="font-medium max-h-24 overflow-y-auto pr-0.5">{activeTourText}</p>

                  <div className="mt-1.5 flex flex-wrap items-center gap-2">
                    {autoplayBlocked && soundEnabled ? (
                      <button
                        type="button"
                        onClick={() => void speakText(pendingSpeechText || activeTourText, true)}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white text-[10.5px] font-bold cursor-pointer"
                      >
                        <Play className="w-2.5 h-2.5 fill-current" />
                        <span>Play voice</span>
                      </button>
                    ) : !tourCustomReply?.error ? (
                      <button
                        type="button"
                        onClick={() => void speakText(activeTourText, true)}
                        className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#9F1239] hover:underline cursor-pointer"
                      >
                        {sending ? (
                          <Loader2 className="w-2.5 h-2.5 animate-spin" />
                        ) : (
                          <Volume2 className="w-2.5 h-2.5" />
                        )}
                        <span>{isSpeaking ? 'Speaking...' : 'Replay'}</span>
                      </button>
                    ) : null}

                    {tourCustomReply && (
                      <button
                        type="button"
                        onClick={() => setTourCustomReply(null)}
                        className="inline-flex items-center gap-1 text-[10.5px] font-bold text-[#6D28D9] hover:underline cursor-pointer"
                      >
                        <RotateCcw className="w-2.5 h-2.5" />
                        <span>Step tip</span>
                      </button>
                    )}
                    {isSpeaking && <TalkingBars />}
                  </div>
                </div>
              </div>
            </div>

            {/* Inline chat input — talk to Jablko right during the tour! */}
            <form onSubmit={handleTourAskSubmit} className="flex items-center gap-1.5">
              <input
                type="text"
                maxLength={500}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder="Ask Jablko while touring..."
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#0d0a13] border border-[#261e34] focus:border-rose-400 outline-none text-xs text-[#F3EEF9] placeholder:text-[#847798]"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                aria-label="Ask Jablko"
                className="p-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white cursor-pointer shrink-0"
              >
                {sending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Send className="w-3.5 h-3.5" />
                )}
              </button>
            </form>

            {/* Compact navigation row */}
            <div className="flex items-center justify-between gap-2 pt-0.5">
              <div className="flex items-center gap-1" aria-hidden="true">
                {TOUR_STEPS.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    tabIndex={-1}
                    onClick={() => setStepIdx(idx)}
                    className={`h-1.5 rounded-full transition-all cursor-pointer ${
                      idx === stepIdx
                        ? 'w-4 bg-rose-400'
                        : idx < stepIdx
                        ? 'w-1.5 bg-rose-500/50'
                        : 'w-1.5 bg-[#392c4e]'
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center gap-1.5">
                {!isFirst && (
                  <button
                    type="button"
                    onClick={() => setStepIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#181222] hover:bg-[#261e34] border border-[#392c4e] text-xs font-semibold text-[#F3EEF9] cursor-pointer"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    <span>Back</span>
                  </button>
                )}

                {isLast ? (
                  <button
                    type="button"
                    onClick={() => finishTour(true)}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Chat</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setStepIdx((i) => Math.min(TOUR_STEPS.length - 1, i + 1))}
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-xs font-bold text-white cursor-pointer"
                  >
                    <span>{isFirst ? 'Start' : 'Next'}</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ───── Compact Persistent Floating Chat Panel ───── */}
      {!tourActive && chatOpen && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label="Jablko Support Chat"
          className="fixed bottom-3 right-3 z-[88] w-[calc(100vw-1.5rem)] sm:w-[325px] h-[min(410px,calc(100vh-5.5rem))] flex flex-col rounded-2xl bg-[#110d18] border-2 border-rose-500/50 shadow-[0_18px_48px_rgba(0,0,0,0.7),0_0_20px_rgba(244,63,94,0.18)] overflow-hidden animate-fade-in"
        >
          {/* Header */}
          <div className="flex items-center justify-between gap-2 px-3 py-2.5 bg-[#181222] border-b border-[#261e34]">
            <div className="flex items-center gap-2.5 min-w-0">
              <ApplePortrait size="sm" speaking={isSpeaking} />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h3 className="font-display text-xs font-extrabold text-[#F3EEF9] truncate">
                    Jablko Support
                  </h3>
                  {isSpeaking && <TalkingBars />}
                </div>
                <p className="text-[10.5px] text-rose-300 truncate flex items-center gap-1">
                  <Captions className="w-3 h-3" />
                  <span>Voice &amp; captions</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={startTourAgain}
                title="Replay guided tour"
                className="p-1.5 rounded-lg text-[#b9adc9] hover:text-[#F3EEF9] hover:bg-[#261e34] cursor-pointer"
              >
                <Compass className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={toggleSound}
                title={soundEnabled ? 'Mute voice' : 'Unmute voice'}
                className={`p-1.5 rounded-lg cursor-pointer ${
                  soundEnabled
                    ? 'text-rose-300 hover:bg-rose-500/20'
                    : 'text-[#847798] hover:text-[#F3EEF9] hover:bg-[#261e34]'
                }`}
              >
                {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  stopSpeech();
                  setChatOpen(false);
                }}
                aria-label="Close Jablko Support"
                className="p-1.5 rounded-lg text-[#b9adc9] hover:text-[#F3EEF9] hover:bg-[#261e34] cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div
            ref={chatScrollRef}
            role="log"
            aria-live="polite"
            className="flex-1 overflow-y-auto p-3 space-y-2.5 bg-[#0d0a13]"
          >
            {messages.map((m) =>
              m.role === 'assistant' ? (
                <div key={m.id} className="flex items-start gap-2">
                  <img
                    src={JABLKO_AVATAR_URL}
                    alt="Jablko"
                    referrerPolicy="no-referrer"
                    className="w-7 h-7 rounded-lg object-cover border border-rose-500/60 shrink-0 mt-0.5"
                  />
                  <div
                    className={`relative max-w-[85%] rounded-2xl rounded-tl-sm px-3 py-2 text-xs leading-relaxed border ${
                      m.error
                        ? 'bg-rose-950/60 border-rose-500/50 text-rose-200'
                        : 'bg-[#FFF7F8] border-rose-300 text-[#2A1421] font-medium'
                    }`}
                  >
                    <p>{m.text}</p>
                    {!m.error && (
                      <button
                        type="button"
                        onClick={() => void speakText(m.text, true)}
                        className="mt-1 inline-flex items-center gap-1 text-[10px] font-bold text-[#9F1239] hover:underline cursor-pointer"
                      >
                        <Volume2 className="w-2.5 h-2.5" />
                        <span>Listen</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div key={m.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-tr-sm bg-[#A855F7] text-white px-3 py-2 text-xs leading-relaxed">
                    {m.text}
                  </div>
                </div>
              )
            )}

            {sending && (
              <div className="flex items-start gap-2">
                <img
                  src={JABLKO_AVATAR_URL}
                  alt="Jablko"
                  referrerPolicy="no-referrer"
                  className="w-7 h-7 rounded-lg object-cover border border-rose-500/60 shrink-0"
                />
                <div className="rounded-2xl rounded-tl-sm bg-[#FFF7F8] border border-rose-300 px-3 py-2 text-[11px] font-semibold text-[#9F1239] inline-flex items-center gap-1.5">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  <span>Thinking...</span>
                </div>
              </div>
            )}
          </div>

          {/* Quick prompts */}
          <div className="px-2.5 py-1.5 border-t border-[#261e34] bg-[#140f1d] flex gap-1 overflow-x-auto">
            {QUICK_QUESTIONS.map((q) => (
              <button
                key={q}
                type="button"
                disabled={sending}
                onClick={() => void sendQuestion(q, false)}
                className="shrink-0 px-2 py-0.5 rounded-full bg-[#181222] hover:bg-rose-500/20 border border-[#392c4e] hover:border-rose-400/60 text-[10.5px] font-medium text-[#e9def6] cursor-pointer disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>

          {/* Input */}
          <form
            onSubmit={handleChatSubmit}
            className="flex items-center gap-1.5 p-2.5 bg-[#181222] border-t border-[#261e34]"
          >
            <input
              type="text"
              maxLength={500}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Ask Jablko Support..."
              className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-[#0d0a13] border border-[#261e34] focus:border-rose-400 outline-none text-xs text-[#F3EEF9] placeholder:text-[#847798]"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              aria-label="Send message"
              className="p-2 rounded-lg bg-rose-600 hover:bg-rose-500 disabled:opacity-45 text-white cursor-pointer shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      )}

      {/* ───── Floating Red Apple Dock Button ───── */}
      {!tourActive && !chatOpen && (
        <div className="fixed bottom-3 right-3 z-[85] flex items-end gap-2">
          {showCornerBubble && (
            <div
              role="status"
              aria-live="polite"
              className="hidden sm:flex items-center gap-1.5 max-w-[195px] rounded-2xl rounded-br-sm bg-[#FFF7F8] border-2 border-rose-300 text-[#2A1421] px-3 py-1.5 shadow-lg text-[11.5px] font-semibold animate-fade-in"
            >
              <button
                type="button"
                onClick={() => {
                  setShowCornerBubble(false);
                  setChatOpen(true);
                }}
                className="text-left leading-snug cursor-pointer hover:underline truncate"
              >
                {lastBubbleText}
              </button>
              <button
                type="button"
                aria-label="Hide speech bubble"
                onClick={() => setShowCornerBubble(false)}
                className="text-[#9F1239]/70 hover:text-[#9F1239] cursor-pointer shrink-0"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setShowCornerBubble(false);
              setChatOpen(true);
            }}
            aria-label="Open Jablko Support"
            title="Jablko Support — AI guide & chat"
            className="group relative flex items-center rounded-2xl focus:outline-none focus:ring-2 focus:ring-rose-400 cursor-pointer"
          >
            <ApplePortrait size="md" speaking={isSpeaking} />
            <span className="absolute -top-1.5 -left-1.5 px-1.5 py-0.5 rounded-md bg-rose-600 border border-rose-300 text-[9px] font-extrabold text-white shadow">
              AI
            </span>
          </button>
        </div>
      )}
    </>
  );
}
