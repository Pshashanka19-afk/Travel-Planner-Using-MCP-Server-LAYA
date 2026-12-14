/**
 * Laya Web UI Controller — Auth Gate + Two-Step AI Tourist Guide
 */
(function () {
  const API = window.LayaAPI;

  const CURRENCY_SYMBOLS = {
    USD: "$",
    INR: "₹",
    EUR: "€",
    GBP: "£",
    JPY: "¥",
    AED: "AED ",
    AUD: "A$",
    CAD: "C$",
    SGD: "S$",
    THB: "฿",
    CHF: "CHF ",
    KRW: "₩",
  };

  const QUICK_PLACE_SUGGESTIONS = [
    { aliases: ["begur"], short_name: "Begur", display_name: "Begur, Bengaluru, Karnataka, India", subtitle: "Bengaluru, Karnataka, India", place_type: "Neighborhood" },
    { aliases: ["bengaluru", "bangalore"], short_name: "Bengaluru", display_name: "Bengaluru, Karnataka, India", subtitle: "Karnataka, India", place_type: "City" },
    { aliases: ["belur", "beluru"], short_name: "Belur", display_name: "Belur (Beluru), Karnataka, India", subtitle: "Karnataka, India", place_type: "Town" },
    { aliases: ["belgaum", "belagavi"], short_name: "Belagavi", display_name: "Belagavi (Belgaum), Karnataka, India", subtitle: "Karnataka, India", place_type: "City" },
    { aliases: ["bellary", "ballari"], short_name: "Ballari", display_name: "Ballari (Bellary), Karnataka, India", subtitle: "Karnataka, India", place_type: "City" },
    { aliases: ["berhampur"], short_name: "Berhampur", display_name: "Berhampur, Odisha, India", subtitle: "Odisha, India", place_type: "City" },
    { aliases: ["betul"], short_name: "Betul", display_name: "Betul, Madhya Pradesh, India", subtitle: "Madhya Pradesh, India", place_type: "City" },
  ];

  const state = {
    user: null,
    gender: "neutral",
    currency: localStorage.getItem("tp_currency") || "USD",
    fxRatesFromUsd: { USD: 1.0, INR: 84.5, EUR: 0.92, GBP: 0.79, JPY: 152.0, AED: 3.6725, AUD: 1.54, CAD: 1.4, SGD: 1.34, THB: 34.5, CHF: 0.88, KRW: 1395.0 },
    fxSource: "loading",
    activePage: "guide",
    guideStep: "place", // 'place' | 'details' | 'workspace'
    travelCategory: "domestic", // 'domestic' | 'international'
    lastFeasibility: null,
    placeQuery: "",
    selectedGeo: null,
    activeGuide: null,
    displayCurrency: "USD",
    trips: [],
    chatHistory: [],
    voiceEnabled: false,
    voiceRepliesUserEnabled: false,
    voiceMuted: false,
    voiceAvailable: true,
    voiceUnavailableMessage: "",
    recognition: null,
    wakeRecognition: null,
    wakeStandbyActive: false,
    wakePausedByUser: false,
    voiceSessionActive: false,
    voiceProcessing: false,
    voiceIsSpeaking: false,
    voiceTripDraft: {},
    voiceConversation: [],
    speechSequence: 0,
    voiceLastSpokenText: "",
    voiceLastSpokenAt: 0,
    voiceMicStream: null,
    voiceAudioCtx: null,
    voiceWaveRaf: 0,
    voiceAudioEl: null,
    voiceLanguages: [],
    cloudTtsStatus: { cloud_tts_configured: false, cloud_tts_provider: "none" },
    voicePrefs: {
      lang: "en-IN",
      micLang: "auto",
      autoDetect: true,
      voiceName: "auto",
      speed: 1.0,
      muted: false,
    },
    discoverCategory: "all",
    discoverPage: 1,
    discoverLat: null,
    discoverLon: null,
    discoverLastPayload: null,
    discoverMapInstance: null,
  };

  const $ = (id) => document.getElementById(id);

  function escapeHtml(val) {
    if (val === null || val === undefined) return "";
    return String(val)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  function isStandaloneGreeting(message) {
    const normalized = String(message || "").toLocaleLowerCase().replace(/[^a-z]+/g, " ").trim().replace(/\s+/g, " ");
    return /^(?:h+i+|he+y+|h+e+l+l+o+|y+o+|h+o+w+d+y+|s+u+p+|good morning|good afternoon|good evening|namaste|vanakkam|what s up|whats up|how are you)(?:\s+(?:there|laya|guide|assistant|friend|[a-z]{2,20}))?$/.test(normalized);
  }

  function formatGuideMarkdown(text) {
    const escaped = escapeHtml(text || "");
    return escaped
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/\n/g, "<br>");
  }

  function showToast(message, isError = false) {
    const toast = $("toast");
    if (!toast) return;
    toast.textContent = message;
    toast.className = `toast is-visible ${isError ? "is-error" : "is-ok"}`;
    window.clearTimeout(showToast._timer);
    showToast._timer = window.setTimeout(() => {
      toast.classList.remove("is-visible");
    }, 3800);
  }

  const VOICE_PREFS_STORAGE_KEY = "laya_voice_prefs_v1";

  const KNOWN_FEMALE_VOICE_MARKERS = [
    "female", "woman", "girl", "neerja", "swara", "स्वरा", "sapna", "ಸಪ್ನಾ",
    "pallavi", "பல்லவி", "saranya", "சரண்யா", "kani", "கனி", "venba", "வெண்பா",
    "shruti", "శ్రుతి", "tanvi", "dhwani", "kavya", "vani", "kalpana", "heera", "lekha",
    "veena", "raveena", "aditi", "kajal", "nida", "dalia", "aria", "jenny", "zira", "sara",
    "ava", "emma", "michelle", "libby", "sonia", "maisie", "natasha", "clara", "helena",
    "elena", "denise", "eloise", "vivienne", "charline", "sylvie", "ariane", "katja", "hedda",
    "amala", "elsa", "isabella", "elvira", "laura", "lucia", "sabina", "ximena", "paloma",
    "salome", "maría", "catalina", "sofia", "camila", "nanami", "七海", "ayumi", "haruka",
    "sayaka", "sunhi", "xiaoxiao", "xiaoyi", "yaoyao", "huihui", "hanhan", "yating",
    "zariyah", "زارية", "salma", "سلمى", "فاطمة", "ليلى", "نورا", "مريم", "أمينة", "أمل",
    "سناء", "إيمان", "منى", "عائشة", "ريم", "أماني", "رنا",
    "hana", "samantha", "victoria", "karen", "moira", "tessa", "monica", "paulina", "amelie",
    "anna", "kyoko", "yuna", "ting-ting", "tingting", "mei-jia", "sin-ji", "nova", "shimmer",
    "google हिन्दी", "google us english",
  ];

  const KNOWN_MALE_VOICE_MARKERS = [
    "male", "prabhat", "madhur", "मधुर", "valluvar", "வள்ளுவர்", "குமார்", "சூர்யா", "அன்பு",
    "mohan", "మోహన్", "gagan", "ಗಗನ್", "david", "mark", "guy", "andrew", "brian",
    "christopher", "eric", "roger", "steffan", "ryan", "thomas", "liam", "william", "connor",
    "luke", "mitchell", "wayne", "james", "sam", "conrad", "killian", "alvaro", "álvaro",
    "jorge", "tomas", "marcelo", "lorenzo", "gonzalo", "juan", "emilio", "luis", "rodrigo",
    "henri", "rémy", "gerard", "jean", "antoine", "thierry", "fabrice", "keita", "圭太",
    "hyunsu", "yunxi", "yunjian", "hamed", "حامد", "شاكر", "حمدان", "عبدالله", "علي", "باسل",
    "باسل", "فهد", "رامي", "أحمد", "جمال", "معاذ", "ليث", "هادي", "صالح",
    "alex", "daniel", "rishi", "oliver", "arthur",
  ];

  function loadVoicePrefs() {
    try {
      const raw = window.localStorage?.getItem(VOICE_PREFS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          state.voicePrefs = { ...state.voicePrefs, ...parsed };
          state.voiceMuted = Boolean(state.voicePrefs.muted);
        }
      }
    } catch (_e) {}
    if (!state.voicePrefs.lang || /^en-(?:US|GB|AU)$/i.test(state.voicePrefs.lang)) {
      state.voicePrefs.lang = "en-IN";
    }
    if (state.voicePrefs.micLang && /^en-(?:US|GB|AU)$/i.test(state.voicePrefs.micLang)) {
      state.voicePrefs.micLang = "en-IN";
    }
    state.voiceEnabled = false;
    if ($("voice-language")) $("voice-language").value = state.voicePrefs.lang;
  }

  function saveVoicePrefs() {
    try {
      window.localStorage?.setItem(VOICE_PREFS_STORAGE_KEY, JSON.stringify({
        ...state.voicePrefs,
        muted: Boolean(state.voiceMuted),
      }));
    } catch (_e) {}
  }

  function inspectVoiceGender(voice) {
    if (!voice) return "unknown";
    if (typeof voice.gender === "string") {
      const g = voice.gender.toLowerCase();
      if (g === "female" || g === "male") return g;
    }
    const name = String(voice.name || "").toLowerCase();
    // Exclude substring overlap like "female" containing "male" by checking female first
    if (KNOWN_FEMALE_VOICE_MARKERS.some((marker) => name.includes(marker))) return "female";
    if (
      KNOWN_MALE_VOICE_MARKERS.some((marker) => {
        const m = marker.toLowerCase();
        return /^[a-z0-9 _-]+$/i.test(m)
          ? new RegExp(`\\b${m}\\b`, "i").test(name)
          : name.includes(m);
      })
    ) {
      return "male";
    }
    return "unknown";
  }

  function setVoiceStatus(message) {
    const status = $("voice-status");
    if (status) status.textContent = message;
  }

  function setVoiceUiState(mode) {
    const pill = $("voice-state-pill");
    const wave = $("voice-waveform-bars");
    const feedback = $("voice-feedback-inline");
    const stopListenBtn = $("voice-stop-listen-btn");
    const stopSpeakBtn = $("voice-stop-speak-btn");
    const settingsStopBtn = $("voice-settings-stop-btn");
    if (pill) {
      pill.classList.remove("is-listening", "is-thinking", "is-speaking");
      if (mode === "listening") {
        pill.textContent = "Listening";
        pill.classList.add("is-listening");
      } else if (mode === "thinking") {
        pill.textContent = "Processing";
        pill.classList.add("is-thinking");
      } else if (mode === "speaking") {
        pill.textContent = "Speaking";
        pill.classList.add("is-speaking");
      } else if (mode === "paused") {
        pill.textContent = "Paused";
      } else {
        pill.textContent = "Ready";
      }
    }
    if (feedback) {
      const hasTranscript = Boolean(($("voice-transcript")?.textContent || "").trim());
      feedback.hidden = !state.voiceSessionActive && mode !== "thinking" && mode !== "speaking" && !hasTranscript;
    }
    if (wave) {
      wave.classList.toggle("is-active", mode === "listening" || mode === "speaking");
    }
    if (stopListenBtn) stopListenBtn.hidden = !state.voiceSessionActive;
    const isSpeakingNow =
      mode === "speaking" ||
      state.voiceIsSpeaking ||
      Boolean(window.speechSynthesis && window.speechSynthesis.speaking);
    if (stopSpeakBtn) stopSpeakBtn.hidden = !isSpeakingNow;
    if (settingsStopBtn) settingsStopBtn.hidden = !isSpeakingNow;
  }

  function renderVoiceHistory() {
    const drawer = $("voice-console-drawer");
    const list = $("voice-history-list");
    if (!drawer || !list) return;
    if (!state.voiceConversation.length) {
      list.innerHTML = "";
      return;
    }
    drawer.hidden = false;
    list.innerHTML = state.voiceConversation
      .map((turn) => {
        const isUser = turn.role === "user";
        return `
          <div class="voice-history-item ${isUser ? "is-user" : "is-assistant"}">
            <div class="voice-history-meta">${isUser ? "You" : "Laya"}</div>
            <div>${escapeHtml(turn.content)}</div>
          </div>
        `;
      })
      .join("");
    list.scrollTop = list.scrollHeight;
  }

  function stopMicWaveform() {
    if (state.voiceWaveRaf) {
      window.cancelAnimationFrame(state.voiceWaveRaf);
      state.voiceWaveRaf = 0;
    }
    if (state.voiceMicStream) {
      try {
        state.voiceMicStream.getTracks().forEach((t) => t.stop());
      } catch (_e) {}
      state.voiceMicStream = null;
    }
    if (state.voiceAudioCtx) {
      try {
        state.voiceAudioCtx.close();
      } catch (_e) {}
      state.voiceAudioCtx = null;
    }
    document.querySelectorAll("#voice-waveform-bars span").forEach((bar) => {
      bar.style.height = "";
    });
  }

  async function startMicWaveform() {
    if (state.voiceMicStream || !navigator.mediaDevices?.getUserMedia) return true;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      state.voiceMicStream = stream;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 32;
        src.connect(analyser);
        state.voiceAudioCtx = ctx;
        const data = new Uint8Array(analyser.frequencyBinCount);
        const bars = Array.from(document.querySelectorAll("#voice-waveform-bars span"));
        const tick = () => {
          if (!state.voiceSessionActive) return;
          analyser.getByteFrequencyData(data);
          bars.forEach((bar, i) => {
            const amp = data[i % data.length] || 0;
            bar.style.height = `${Math.max(4, Math.min(18, Math.round(4 + (amp / 255) * 14)))}px`;
          });
          state.voiceWaveRaf = window.requestAnimationFrame(tick);
        };
        tick();
      }
      return true;
    } catch (err) {
      const name = String(err?.name || "");
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setVoiceStatus("Microphone permission was denied. Allow microphone access in your browser site settings, or type a command below.");
        const fb = $("voice-fallback-form");
        if (fb) fb.hidden = false;
        const dr = $("voice-console-drawer");
        if (dr) dr.hidden = false;
        return false;
      }
      if (name === "NotFoundError") {
        setVoiceStatus("No microphone was detected on this device. You can type a command below.");
        const fb = $("voice-fallback-form");
        if (fb) fb.hidden = false;
        const dr = $("voice-console-drawer");
        if (dr) dr.hidden = false;
        return false;
      }
      // Continue cleanly to SpeechRecognition if AudioContext blocked
      return true;
    }
  }

  function stopSpeakingNow() {
    state.speechSequence += 1;
    state.voiceIsSpeaking = false;
    if (state.voiceAudioEl) {
      try {
        state.voiceAudioEl.pause();
        state.voiceAudioEl.currentTime = 0;
      } catch (_e) {}
      state.voiceAudioEl = null;
    }
    if (window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch (_e) {}
    }
    const stopSpeakBtn = $("voice-stop-speak-btn");
    if (stopSpeakBtn) stopSpeakBtn.hidden = true;
    const settingsStopBtn = $("voice-settings-stop-btn");
    if (settingsStopBtn) settingsStopBtn.hidden = true;
    setVoiceUiState(state.voiceSessionActive ? "listening" : "ready");
    if (state.voiceSessionActive && !state.recognition && !state.voiceProcessing) {
      window.setTimeout(() => startVoiceInput("assistant"), 300);
    }
  }

  function pickBestFemaleVoice(langCode, manualVoiceName = "auto") {
    if (!window.speechSynthesis || typeof window.speechSynthesis.getVoices !== "function") {
      return { voice: null, femaleAvailable: false, gender: "unavailable", languageVoices: [] };
    }
    const voices = window.speechSynthesis.getVoices() || [];
    const target = String(langCode || "en-IN").toLowerCase();
    const base = target.split("-")[0];
    const matching = voices.filter((v) => {
      const vl = String(v.lang || "").toLowerCase();
      return vl === target || vl.startsWith(`${base}-`) || vl === base;
    });
    const sorted = [...matching].sort((a, b) => {
      const ga = inspectVoiceGender(a);
      const gb = inspectVoiceGender(b);
      const score = (v, g) => (g === "female" ? 0 : g === "unknown" ? 1 : 2) + (String(v.lang).toLowerCase() === target ? 0 : 0.2);
      return score(a, ga) - score(b, gb);
    });

    if (manualVoiceName && manualVoiceName !== "auto") {
      const explicit = voices.find((v) => v.name === manualVoiceName);
      if (explicit) {
        const g = inspectVoiceGender(explicit);
        return { voice: explicit, femaleAvailable: g === "female", gender: g, languageVoices: sorted };
      }
    }

    const bestFemale = sorted.find((v) => inspectVoiceGender(v) === "female") || null;
    if (bestFemale) {
      return { voice: bestFemale, femaleAvailable: true, gender: "female", languageVoices: sorted };
    }
    const fallbackMatch = sorted[0] || null;
    return {
      voice: fallbackMatch,
      femaleAvailable: false,
      gender: fallbackMatch ? inspectVoiceGender(fallbackMatch) : "none",
      languageVoices: sorted,
    };
  }

  function refreshVoiceCapabilitiesUI() {
    const langCode = $("voice-language")?.value || state.voicePrefs.lang || "en-IN";
    const voiceSel = $("voice-select-voice");
    const genderStatus = $("voice-gender-status");
    const supportBadge = $("voice-lang-support-badge");
    const speedSlider = $("voice-speed-slider");
    const speedVal = $("voice-speed-value");
    const autoToggle = $("voice-autodetect-toggle");
    const autoLabel = $("voice-autodetect-label");
    const muteBtn = $("voice-mute-btn");

    if (speedSlider) speedSlider.value = String(state.voicePrefs.speed || 1.0);
    if (speedVal) speedVal.textContent = `${Number(state.voicePrefs.speed || 1.0).toFixed(2)}x`;
    if (autoToggle) autoToggle.checked = Boolean(state.voicePrefs.autoDetect);
    if (autoLabel) autoLabel.textContent = state.voicePrefs.autoDetect ? "ON" : "OFF";
    if (muteBtn) {
      muteBtn.setAttribute("aria-pressed", String(state.voiceMuted));
      muteBtn.textContent = state.voiceMuted ? "🔇 Muted" : "🔊 Voice On";
    }

    const picked = pickBestFemaleVoice(langCode, state.voicePrefs.voiceName);
    const cloudAvailable = Boolean(state.cloudTtsStatus?.cloud_tts_configured);
    const cloudProviderName = state.cloudTtsStatus?.cloud_tts_provider || "Cloud Neural Female";

    if (voiceSel) {
      const allVoices = window.speechSynthesis?.getVoices?.() || [];
      const langVoices = picked.languageVoices.length ? picked.languageVoices : allVoices;
      const opts = [`<option value="auto">Auto · Best Female Voice</option>`];
      if (cloudAvailable) {
        opts.push(`<option value="cloud:female">Cloud Neural Female (${escapeHtml(cloudProviderName)})</option>`);
      }
      langVoices.slice(0, 30).forEach((v) => {
        const g = inspectVoiceGender(v);
        const tag = g === "female" ? "Female" : g === "male" ? "Male — fallback" : "Unverified gender";
        opts.push(`<option value="${escapeHtml(v.name)}">${escapeHtml(v.name)} (${escapeHtml(v.lang)} · ${tag})</option>`);
      });
      voiceSel.innerHTML = opts.join("");
      const exists = Array.from(voiceSel.options).some((o) => o.value === state.voicePrefs.voiceName);
      voiceSel.value = exists ? state.voicePrefs.voiceName : "auto";
    }

    if (genderStatus) {
      if (cloudAvailable && state.voicePrefs.voiceName === "cloud:female") {
        genderStatus.textContent = `Cloud Female (${cloudProviderName})`;
      } else if (picked.femaleAvailable && picked.voice) {
        genderStatus.textContent = `Active: ${picked.voice.name} (Female)`;
      } else if (cloudAvailable) {
        genderStatus.textContent = `Cloud Female Neural Voice Ready (${cloudProviderName})`;
      } else if (picked.voice) {
        genderStatus.textContent = `No female voice on device for ${langCode} — fallback: ${picked.voice.name} (${picked.gender})`;
      } else {
        genderStatus.textContent = `No local TTS voice installed for ${langCode}`;
      }
    }

    if (supportBadge) {
      const langMeta = (state.voiceLanguages || []).find((l) => l.code === langCode);
      const hasStt = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition) && (!langMeta || langMeta.stt_available !== false);
      const hasAi = Boolean(langMeta ? langMeta.ai_understanding_available : true);
      const hasFemaleTts = picked.femaleAvailable || Boolean(langMeta?.cloud_female_tts_ready) || cloudAvailable;
      const fullReady = hasStt && hasAi && hasFemaleTts;
      supportBadge.classList.toggle("is-limited", !fullReady);
      const sttText = hasStt ? "Speech Recognition Ready" : "Speech Recognition Limited";
      const aiText =
        langMeta?.ai_source === "openai_cloud"
          ? "OpenAI Multilingual NLU"
          : langMeta?.ai_source === "native_multilingual_nlu"
            ? "Verified Native + AI NLU"
            : "Local AI / Fallback NLU";
      const ttsText = hasFemaleTts ? "Female Voice Verified" : "No Female Device Voice (Needs Cloud Key / Device Pack)";
      supportBadge.innerHTML = `<strong>${fullReady ? "Full Support" : "Partial Support"}</strong> · ${escapeHtml(sttText)} · ${escapeHtml(aiText)} · ${escapeHtml(ttsText)}`;
    }
  }

  async function populateVoiceLanguageCatalog() {
    const langSel = $("voice-language");
    const micSel = $("voice-mic-language");
    try {
      const data = await API.getVoiceLanguages();
      state.voiceLanguages = data.languages || [];
      state.cloudTtsStatus = data.providers || { cloud_tts_configured: false, cloud_tts_provider: "none" };
      const indian = state.voiceLanguages.filter((l) => l.region === "india");
      const intl = state.voiceLanguages.filter((l) => l.region !== "india");
      const buildOptions = (list) =>
        list
          .map((l) => `<option value="${escapeHtml(l.code)}">${escapeHtml(l.name)} (${escapeHtml(l.native_name)})</option>`)
          .join("");
      const groupedHtml = `
        <optgroup label="Indian Languages (${indian.length})">${buildOptions(indian)}</optgroup>
        <optgroup label="International Languages (${intl.length})">${buildOptions(intl)}</optgroup>
      `;
      if (langSel) {
        langSel.innerHTML = groupedHtml;
        const targetLang = state.voicePrefs.lang || "en-IN";
        if (Array.from(langSel.options).some((o) => o.value === targetLang)) {
          langSel.value = targetLang;
        } else {
          langSel.value = "en-IN";
        }
      }
      if (micSel) {
        micSel.innerHTML = `<option value="auto">Match Conversation Language (en-IN)</option>${groupedHtml}`;
        if (state.voicePrefs.micLang && Array.from(micSel.options).some((o) => o.value === state.voicePrefs.micLang)) {
          micSel.value = state.voicePrefs.micLang;
        }
      }
    } catch (_e) {
      // Keep default HTML options cleanly
    }
    refreshVoiceCapabilitiesUI();
  }

  async function speakGuideReply(text, actionLabel = null, overrideLang = null) {
    if (!text) return false;
    const cleanText = String(text).replace(/\*\*/g, "").trim();
    if (!cleanText) return false;

    state.voiceConversation.push({ role: "assistant", content: cleanText, action: actionLabel });
    state.voiceConversation = state.voiceConversation.slice(-14);
    renderVoiceHistory();

    const transcript = $("voice-transcript");
    if (transcript) {
      transcript.textContent = `Laya: ${cleanText}`;
    }

    if (state.voiceMuted || !state.voiceEnabled) {
      state.voiceProcessing = false;
      setVoiceUiState(state.voiceSessionActive ? "listening" : "ready");
      if (state.voiceSessionActive && !state.recognition) window.setTimeout(() => startVoiceInput("assistant"), 350);
      else if (!state.voiceSessionActive && !state.wakePausedByUser) maybeStartWakeWordListener();
      return false;
    }

    // Prevent speaking exact duplicate text twice in quick succession
    const now = Date.now();
    if (cleanText === state.voiceLastSpokenText && now - state.voiceLastSpokenAt < 3500) {
      state.voiceProcessing = false;
      setVoiceUiState(state.voiceSessionActive ? "listening" : "ready");
      return false;
    }
    state.voiceLastSpokenText = cleanText;
    state.voiceLastSpokenAt = now;

    const sequence = ++state.speechSequence;
    const chosenLang = overrideLang || $("voice-language")?.value || state.voicePrefs.lang || "en-IN";
    const speakRate = Number(state.voicePrefs.speed || 1.0);
    state.voiceProcessing = true;
    state.voiceIsSpeaking = true;
    if (state.recognition) {
      try { state.recognition.stop(); } catch (_e) {}
    }
    if (state.voiceAudioEl) {
      try { state.voiceAudioEl.pause(); } catch (_e) {}
      state.voiceAudioEl = null;
    }
    try { window.speechSynthesis?.cancel(); } catch (_e) {}

    const finishSpeech = () => {
      if (sequence !== state.speechSequence) return;
      state.voiceProcessing = false;
      state.voiceIsSpeaking = false;
      state.voiceAudioEl = null;
      setVoiceUiState(state.voiceSessionActive ? "listening" : "ready");
      setVoiceStatus(state.voiceSessionActive ? "Listening for your next command..." : "Tap the microphone to speak with Laya.");
      if (state.voiceSessionActive && !state.recognition) {
        window.setTimeout(() => startVoiceInput("assistant"), 350);
      }
    };

    const picked = pickBestFemaleVoice(chosenLang, state.voicePrefs.voiceName);
    const shouldTryCloud =
      Boolean(state.cloudTtsStatus?.cloud_tts_configured) &&
      (state.voicePrefs.voiceName === "cloud:female" || !picked.femaleAvailable);

    if (shouldTryCloud) {
      try {
        setVoiceStatus("Laya (Cloud Female Voice) is speaking...");
        setVoiceUiState("speaking");
        const ttsRes = await API.synthesizeVoiceTTS({
          text: cleanText,
          language: chosenLang,
          speed: speakRate,
          voice_preference: state.voicePrefs.voiceName,
        });
        if (sequence !== state.speechSequence) return false;
        if (ttsRes?.available && ttsRes.audio_base64) {
          const audio = new Audio(`data:${ttsRes.mime_type || "audio/mpeg"};base64,${ttsRes.audio_base64}`);
          audio.playbackRate = speakRate;
          state.voiceAudioEl = audio;
          audio.onended = finishSpeech;
          audio.onerror = finishSpeech;
          await audio.play();
          return true;
        }
      } catch (_err) {
        // Fall back smoothly to SpeechSynthesis below
      }
    }

    if (!window.speechSynthesis) {
      finishSpeech();
      return false;
    }

    const utterance = new SpeechSynthesisUtterance(cleanText);
    utterance.lang = chosenLang;
    utterance.rate = speakRate;
    utterance.pitch = 1.04;
    if (picked.voice) utterance.voice = picked.voice;

    setVoiceStatus(picked.femaleAvailable ? "Laya is speaking..." : `Speaking (${chosenLang})...`);
    setVoiceUiState("speaking");
    utterance.onend = finishSpeech;
    utterance.onerror = finishSpeech;
    window.speechSynthesis.speak(utterance);
    return true;
  }

  function startVoiceInput(target) {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setVoiceStatus("Speech recognition is not supported in this browser (try Chrome, Edge, or Android Chrome), or type a command below.");
      const fb = $("voice-fallback-form");
      if (fb) fb.hidden = false;
      const dr = $("voice-console-drawer");
      if (dr) dr.hidden = false;
      return;
    }
    if (!window.isSecureContext) {
      setVoiceStatus("Browser microphone access requires HTTPS or localhost. Use a secure URL or type your command below.");
      const fb = $("voice-fallback-form");
      if (fb) fb.hidden = false;
      const dr = $("voice-console-drawer");
      if (dr) dr.hidden = false;
      return;
    }
    if (state.recognition || !state.voiceSessionActive || state.voiceIsSpeaking) {
      return;
    }
    const recognition = new SpeechRecognition();
    state.recognition = recognition;
    const micPref = $("voice-mic-language")?.value || state.voicePrefs.micLang || "auto";
    const convLang = $("voice-language")?.value || state.voicePrefs.lang || "en-IN";
    recognition.lang = micPref === "auto" ? convLang : micPref;
    recognition.interimResults = true;
    recognition.continuous = false;
    recognition.maxAlternatives = 1;
    recognition.onstart = () => {
      setVoiceStatus(`Listening (${recognition.lang})... speak naturally in your preferred language.`);
      setVoiceUiState("listening");
      $("main-voice-btn")?.classList.add("is-listening");
      const label = $("main-voice-btn")?.querySelector(".main-voice-label");
      if (label) label.textContent = "Listening…";
    };
    recognition.onresult = (event) => {
      let finalText = "";
      let interimText = "";
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const transcript = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) finalText += transcript;
        else interimText += transcript;
      }
      const transcriptBox = $("voice-transcript");
      if (transcriptBox && interimText) transcriptBox.textContent = `Hearing: ${interimText}`;
      if (finalText.trim()) {
        const cleaned = finalText.trim();
        if (transcriptBox) transcriptBox.textContent = `You said: “${cleaned}”`;
        state.voiceProcessing = true;
        setVoiceUiState("thinking");
        routeVoiceCommand(cleaned);
      }
    };
    recognition.onerror = (event) => {
      if (event.error === "aborted") return;
      if (event.error === "no-speech") {
        setVoiceStatus("I didn't hear anything clearly — still listening. Speak whenever ready.");
        return;
      }
      if (event.error === "not-allowed" || event.error === "service-not-allowed") {
        setVoiceStatus("Microphone access is blocked. Allow microphone permission in your browser settings or type a command below.");
        const fb = $("voice-fallback-form");
        if (fb) fb.hidden = false;
        stopVoiceSession();
        return;
      }
      if (event.error === "audio-capture") {
        setVoiceStatus("No working microphone found. Check device audio settings or type a command below.");
        const fb = $("voice-fallback-form");
        if (fb) fb.hidden = false;
        stopVoiceSession();
        return;
      }
      if (event.error === "network") {
        setVoiceStatus("Speech recognition service unavailable in this browser (requires Chrome/Edge with internet). Type a command below.");
        const fb = $("voice-fallback-form");
        if (fb) fb.hidden = false;
        const dr = $("voice-console-drawer");
        if (dr) dr.hidden = false;
        stopVoiceSession({ disableWake: true });
        return;
      }
      setVoiceStatus(`Voice recognition notice (${event.error}). Retrying cleanly...`);
    };
    recognition.onend = () => {
      state.recognition = null;
      $("main-voice-btn")?.classList.remove("is-listening");
      const label = $("main-voice-btn")?.querySelector(".main-voice-label");
      if (label) label.textContent = state.voiceSessionActive ? "Listening Ready" : "Speak with Laya";
      if (state.voiceSessionActive && !state.voiceProcessing && !state.voiceIsSpeaking) {
        window.setTimeout(() => startVoiceInput("assistant"), 380);
      }
    };
    try { recognition.start(); }
    catch (_error) {
      state.recognition = null;
      if (state.voiceSessionActive) {
        window.setTimeout(() => {
          if (state.voiceSessionActive && !state.recognition && !state.voiceIsSpeaking) {
            try { startVoiceInput("assistant"); } catch (_err) {}
          }
        }, 420);
      } else {
        setVoiceStatus("Could not start microphone recognition. Check browser permission and try again.");
      }
    }
  }

  const WAKE_PHRASE_RE = /\b(?:he+y+|hi+|ok(?:ay)?|hello+|yo+|ह+े+|हा+य+)\s*[,:.\s-]*(?:l+a+y+a+|leia|liya|liah|laia|laiya|lahia|layaah|layer|lawyer|liar|leah|लया|ಲಯಾ|லயா|లయా)\b/i;
  let wakeDebounceTimer = null;

  function parseWakePhrase(transcript) {
    const raw = String(transcript || "").trim();
    if (!raw) return null;
    const match = WAKE_PHRASE_RE.exec(raw);
    if (!match) return null;
    const trailing = raw
      .slice(match.index + match[0].length)
      .replace(/^[\s,.:;!?-]+/, "")
      .trim();
    return { matched: match[0], command: trailing };
  }

  function playWakeChime() {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      [587.33, 880].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        gain.gain.setValueAtTime(0.001, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.06, now + idx * 0.08 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.16);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.18);
      });
      window.setTimeout(() => ctx.close?.().catch(() => {}), 500);
    } catch (_e) {}
  }

  function stopWakeWordListener() {
    window.clearTimeout(wakeDebounceTimer);
    wakeDebounceTimer = null;
    state.wakeStandbyActive = false;
    if (state.wakeRecognition) {
      try {
        state.wakeRecognition.onend = null;
        state.wakeRecognition.abort();
      } catch (_e) {}
      state.wakeRecognition = null;
    }
  }

  function triggerWakeTransition(commandText) {
    stopWakeWordListener();
    playWakeChime();
    state.wakePausedByUser = false;
    state.voiceEnabled = !state.voiceMuted;
    const feedback = $("voice-feedback-inline");
    if (feedback) feedback.hidden = false;
    if (commandText) {
      setVoiceStatus("Executing command...");
      setVoiceUiState("thinking");
      window.setTimeout(() => routeVoiceCommand(commandText), 180);
    } else {
      setVoiceStatus("Yes, I'm listening...");
      setVoiceUiState("listening");
      // Wait cleanly for Chrome's previous SpeechRecognition instance to release the mic
      window.setTimeout(() => startVoiceSession({ fromWakeWord: true }), 340);
    }
  }

  function startWakeWordListener() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (
      !SpeechRecognition ||
      !window.isSecureContext ||
      !state.user ||
      state.wakePausedByUser ||
      state.voiceSessionActive ||
      state.voiceIsSpeaking ||
      state.recognition ||
      state.wakeRecognition
    ) {
      return;
    }
    const wr = new SpeechRecognition();
    state.wakeRecognition = wr;
    state.wakeStandbyActive = true;
    const convLang = $("voice-language")?.value || state.voicePrefs.lang || "en-IN";
    wr.lang = convLang;
    wr.continuous = true;
    wr.interimResults = true;
    wr.maxAlternatives = 3;

    wr.onresult = (event) => {
      for (let i = event.resultIndex; i < event.results.length; i += 1) {
        const res = event.results[i];
        let wakeHit = null;
        for (let a = 0; a < res.length; a += 1) {
          wakeHit = parseWakePhrase(res[a]?.transcript || "");
          if (wakeHit) break;
        }
        if (!wakeHit) continue;
        window.clearTimeout(wakeDebounceTimer);
        if (res.isFinal) {
          triggerWakeTransition(wakeHit.command);
          return;
        }
        // Interim hit: if bare "Hey Laya", wait 650ms for any trailing command before waking active mic
        wakeDebounceTimer = window.setTimeout(() => {
          triggerWakeTransition(wakeHit.command);
        }, wakeHit.command ? 900 : 650);
        return;
      }
    };

    wr.onerror = (event) => {
      if (event.error === "aborted" || event.error === "no-speech") return;
      if (event.error === "not-allowed" || event.error === "service-not-allowed" || event.error === "audio-capture" || event.error === "network") {
        stopWakeWordListener();
      }
    };

    wr.onend = () => {
      state.wakeRecognition = null;
      if (
        state.wakeStandbyActive &&
        !state.wakePausedByUser &&
        !state.voiceSessionActive &&
        !state.voiceIsSpeaking &&
        !state.recognition
      ) {
        window.setTimeout(() => startWakeWordListener(), 550);
      }
    };

    try {
      wr.start();
    } catch (_e) {
      state.wakeRecognition = null;
      state.wakeStandbyActive = false;
    }
  }

  async function maybeStartWakeWordListener() {
    if (state.wakePausedByUser || state.voiceSessionActive || !state.user) return;
    if (!navigator.permissions?.query) return;
    try {
      const perm = await navigator.permissions.query({ name: "microphone" });
      if (perm.state === "granted") {
        startWakeWordListener();
      }
    } catch (_e) {
      // Browser does not support microphone permission query cleanly
    }
  }

  function stopVoiceSession(opts = {}) {
    state.voiceSessionActive = false;
    state.voiceProcessing = false;
    state.voiceIsSpeaking = false;
    if (opts.disableWake) state.wakePausedByUser = true;
    if (state.recognition) {
      try { state.recognition.stop(); } catch (_e) {}
      state.recognition = null;
    }
    stopMicWaveform();
    if (window.speechSynthesis) {
      try { window.speechSynthesis.cancel(); } catch (_e) {}
    }
    state.speechSequence += 1;
    const button = $("main-voice-btn");
    button?.classList.remove("is-listening", "is-session-active");
    button?.setAttribute("aria-pressed", "false");
    const label = button?.querySelector(".main-voice-label");
    if (label) label.textContent = "Speak with Laya";
    setVoiceUiState("ready");
    setVoiceStatus("");
    if (!opts.disableWake && !state.wakePausedByUser) {
      window.setTimeout(() => maybeStartWakeWordListener(), 450);
    }
  }

  async function startVoiceSession(opts = {}) {
    stopWakeWordListener();
    state.wakePausedByUser = false;
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition || !window.isSecureContext) {
      const msg = !window.isSecureContext
        ? "Voice microphone requires HTTPS or localhost. Type your travel command below."
        : "Speech recognition is unsupported in this browser (try Chrome, Edge, or Android Chrome). Type your travel command below.";
      setVoiceStatus(msg);
      const fb = $("voice-fallback-form");
      if (fb) fb.hidden = false;
      const dr = $("voice-console-drawer");
      if (dr) dr.hidden = false;
      showToast(msg, false);
      return;
    }
    state.voiceSessionActive = true;
    state.voiceEnabled = !state.voiceMuted;
    $("main-voice-btn")?.setAttribute("aria-pressed", "true");
    $("main-voice-btn")?.classList.add("is-session-active");
    const feedback = $("voice-feedback-inline");
    if (feedback) feedback.hidden = false;
    setVoiceStatus(opts.fromWakeWord ? "Yes, I'm listening..." : "Listening... speak naturally.");
    setVoiceUiState("listening");
    // Start SpeechRecognition directly without holding an exclusive getUserMedia stream lock
    startVoiceInput("assistant");
  }

  async function routeVoiceCommand(text) {
    const trimmed = String(text || "").trim();
    if (!trimmed) {
      state.voiceProcessing = false;
      return;
    }
    const transcriptBox = $("voice-transcript");
    if (transcriptBox) transcriptBox.textContent = `You said: “${trimmed}”`;
    state.voiceConversation.push({ role: "user", content: trimmed });
    state.voiceConversation = state.voiceConversation.slice(-14);
    renderVoiceHistory();

    try {
      setVoiceStatus("Executing command...");
      setVoiceUiState("thinking");

      const today = new Date();
      const localToday = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

      const activeLang = $("voice-language")?.value || state.voicePrefs.lang || "en-IN";
      const res = await API.executeVoiceCommand({
        message: trimmed,
        language: activeLang,
        preferred_language: activeLang,
        auto_detect: Boolean(state.voicePrefs.autoDetect),
        user_id: state.user?.user_id || null,
        user_name: state.user?.name || null,
        gender: state.gender || "female",
        context: {
          page: state.activePage,
          guide_step: state.guideStep,
          today: localToday,
          preferred_language: activeLang,
          auto_detect: Boolean(state.voicePrefs.autoDetect),
          origin: $("plan-origin")?.value?.trim() || "Bengaluru",
          destination: state.voiceTripDraft?.destination || state.activeGuide?.trip?.destination || state.placeQuery || null,
          trip: state.activeGuide?.trip || null,
          trip_draft: state.voiceTripDraft || {},
          active_guide: state.activeGuide || null,
          recent_conversation: state.voiceConversation.slice(-6),
        },
      });

      if (res.session_context) {
        state.voiceTripDraft = res.session_context;
      }

      const rawReplyLang = res.response_language || activeLang || "en-IN";
      const replyLang = rawReplyLang === "en-US" ? "en-IN" : rawReplyLang;
      if (res.auto_detected && replyLang && $("voice-language")) {
        const langSel = $("voice-language");
        if (Array.from(langSel.options).some((o) => o.value === replyLang)) {
          langSel.value = replyLang;
          state.voicePrefs.lang = replyLang;
          saveVoicePrefs();
          refreshVoiceCapabilitiesUI();
        }
      }

      const uiAction = res.ui_action;
      const reply = String(res.spoken_reply || "Done.");

      if (uiAction === "stop_speaking") {
        stopSpeakingNow();
        setVoiceStatus("Speech stopped.");
        return;
      }
      if (uiAction === "stop_listening") {
        stopVoiceSession({ disableWake: true });
        return;
      }
      if (uiAction === "sync_planner_form") {
        const sc = res.session_context || {};
        if (sc.destination) {
          state.placeQuery = sc.destination;
          if ($("place-blank-input")) $("place-blank-input").value = sc.destination;
          if ($("chosen-place-preview")) $("chosen-place-preview").textContent = sc.destination;
        }
        if (sc.duration_days && $("plan-duration-days")) $("plan-duration-days").value = String(sc.duration_days);
        if (sc.budget && $("plan-budget")) $("plan-budget").value = String(sc.budget);
        if (sc.travellers && $("plan-travellers")) $("plan-travellers").value = String(sc.travellers);
        setPage("guide");
        setGuideStep("details");
      } else if (uiAction === "apply_guide_payload" && res.trip_payload) {
        state.voiceSessionActive = false;
        $("main-voice-btn")?.classList.remove("is-listening", "is-session-active");
        $("main-voice-btn")?.setAttribute("aria-pressed", "false");
        applyGuidePayload(res.trip_payload, true);
        $("page-guide")?.classList.remove("voice-home");
      } else if (uiAction === "update_days_guide" && res.data?.days_guide && state.activeGuide) {
        state.activeGuide.days_guide = res.data.days_guide;
        renderDaysGuide(res.data.days_guide, state.activeGuide.short_destination || state.activeGuide.trip?.destination || "");
        if (res.data.map_waypoints) {
          state.activeGuide.map_waypoints = res.data.map_waypoints;
          window.LayaTravelMap3D?.render(
            $("guide-3d-map-panel"),
            res.data.map_waypoints,
            state.activeHiddenGems || [],
            state.activeGuide.short_destination || "",
            state.activeGuide
          );
        }
      } else if (uiAction === "apply_chat_update" && res.data) {
        if (state.activeGuide) {
          if (res.data.days_guide) {
            state.activeGuide.days_guide = res.data.days_guide;
            renderDaysGuide(res.data.days_guide, state.activeGuide.short_destination || "");
          }
          if (res.data.map_waypoints) {
            state.activeGuide.map_waypoints = res.data.map_waypoints;
            window.LayaTravelMap3D?.render(
              $("guide-3d-map-panel"),
              res.data.map_waypoints,
              state.activeHiddenGems || [],
              state.activeGuide.short_destination || "",
              state.activeGuide
            );
          }
          if (res.data.budget_breakdown) {
            state.activeGuide.budget_breakdown = res.data.budget_breakdown;
            renderBudgetStrip(res.data.budget_breakdown);
            renderBudgetOptimizer(res.data.budget_breakdown);
          }
        }
      } else if (uiAction === "render_hotels" && res.data?.hotels) {
        setPage("guide");
        if (state.activeGuide) {
          setGuideStep("workspace");
          state.activeGuide.hotels = res.data.hotels;
        }
        renderGuideHotels(res.data.hotels, res.data.location || "");
        $("guide-stays-panel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } else if (uiAction === "render_weather" && res.data?.weather) {
        setPage("guide");
        if (state.activeGuide) setGuideStep("workspace");
        renderWeatherStrip(res.data.weather, "");
      } else if (uiAction === "scroll_to_itinerary") {
        setPage("guide");
        if (state.activeGuide) setGuideStep("workspace");
        $("guide-days-container")?.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (uiAction === "scroll_to_budget") {
        setPage("guide");
        if (state.activeGuide) setGuideStep("workspace");
        $("guide-budget-strip")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } else if (uiAction === "scroll_to_map") {
        setPage("guide");
        if (state.activeGuide) setGuideStep("workspace");
        $("guide-3d-map-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
      } else if (uiAction === "focus_bookings") {
        setPage("guide");
        if (state.activeGuide) setGuideStep("workspace");
        $("guide-autonomous-dashboard")?.scrollIntoView({ behavior: "smooth", block: "center" });
      } else if (uiAction === "render_fares") {
        setPage("fares");
      }

      speakGuideReply(reply, res.executed_action, replyLang);
    } catch (error) {
      const friendly = error?.message || "Could not process that voice command right now.";
      setVoiceStatus(friendly);
      state.voiceProcessing = false;
      setVoiceUiState(state.voiceSessionActive ? "listening" : "ready");
      showToast(friendly, true);
    }
  }

  async function runVoiceDiscovery(intent) {
    const location = intent.destination || state.activeGuide?.trip?.destination || state.placeQuery;
    if (!location) {
      speakGuideReply(intent.reply || "Which city should I search?");
      return;
    }
    setPage("guide");
    setVoiceStatus(`Searching ${location}...`);
    let reply = "";
    if (intent.action === "weather") {
      const data = await API.getWeather({ location, start_date: intent.start_date, end_date: intent.end_date });
      const day = data.days?.[0];
      reply = `${data.location || location}: ${data.current_summary || day?.weather_summary || "Forecast available"}${data.current_temp_c != null ? `, ${Math.round(data.current_temp_c)} degrees Celsius` : ""}.${day?.temp_max_c != null ? ` Today’s high is ${Math.round(day.temp_max_c)} degrees.` : ""}`;
    } else if (intent.action === "hotel_search") {
      const data = await API.searchHotels({ location, budget: Number(intent.budget || 180), guest_count: Number(intent.travellers || 1), min_rating: 1, user_id: state.user?.user_id });
      const names = (data.hotels || []).slice(0, 4).map((hotel) => hotel.name).filter(Boolean);
      reply = data.count ? `I found ${data.count} stays in ${location}${names.length ? `, including ${names.join(", ")}` : ""}. ${data.pricing_note || "Check the provider for current rates and availability."}` : `I could not find stays in ${location} from the available sources.`;
    } else if (intent.action === "restaurant_search") {
      const data = await API.searchRestaurants({ location, cuisine: intent.cuisine || null, user_id: state.user?.user_id });
      const names = (data.restaurants || []).slice(0, 4).map((item) => item.name).filter(Boolean);
      reply = data.count ? `I found ${data.count} eateries in ${location}${names.length ? `, including ${names.join(", ")}` : ""}. These are provider listings; check recent reviews and opening hours.` : `I could not find eateries in ${location} from the available sources.`;
    } else {
      const data = await API.searchPlaces({ location, category: intent.category || null, user_id: state.user?.user_id });
      const names = (data.places || []).slice(0, 4).map((item) => item.name).filter(Boolean);
      reply = data.count ? `I found ${data.count} places in ${location}${names.length ? `, including ${names.join(", ")}` : ""}.` : `I could not find places in ${location} from the available sources.`;
    }
    speakGuideReply(reply);
  }

  async function updateVoiceTrip(intent) {
    const trip = state.activeGuide?.trip;
    if (!trip?.trip_id) return false;
    const updates = {};
    const start = intent.start_date || trip.start_date;
    let end = intent.end_date || trip.end_date;
    if (intent.duration_days) {
      const durationEnd = new Date(`${start}T12:00:00`);
      durationEnd.setDate(durationEnd.getDate() + Math.max(1, Number(intent.duration_days)) - 1);
      end = durationEnd.toISOString().slice(0, 10);
    }
    if (intent.start_date) updates.start_date = start;
    if (intent.end_date || intent.duration_days) updates.end_date = end;
    if (intent.travellers) updates.number_of_travellers = Number(intent.travellers);
    if (intent.travelling_with) updates.travelling_with = intent.travelling_with;
    if (intent.budget) updates.total_budget = Number(intent.budget);
    if (intent.currency) updates.currency = String(intent.currency).toUpperCase();
    if (!Object.keys(updates).length) return false;
    await API.updateTrip(trip.trip_id, updates);
    const refreshed = await API.loadTripGuide(trip.trip_id, state.user?.user_id);
    applyGuidePayload(refreshed, true);
    speakGuideReply(`I updated your trip details for ${trip.destination}.`);
    return true;
  }

  async function submitVoiceTripPlan() {
    const draft = state.voiceTripDraft || {};
    const button = $("plan-submit-btn");
    setGenerateButtonLoading(button, true);
    startAiGenAnimation();
    try {
      const response = await API.planGuidedTrip({
        place_query: state.placeQuery,
        start_date: draft.start_date,
        end_date: draft.end_date,
        total_budget: Number(draft.budget),
        currency: String(draft.currency || "INR").toUpperCase(),
        travellers: Number(draft.travellers),
        travelling_with: draft.travelling_with,
        user_id: state.user?.user_id || null,
        user_name: state.user?.name || null,
        gender: state.gender,
      });
      state.voiceTripDraft = {};
      await completeAiGenAnimation();
      applyGuidePayload(response, true);
      $("page-guide")?.classList.remove("voice-home");
    } catch (error) {
      stopAiGenAnimation();
      throw error;
    } finally {
      setGenerateButtonLoading(button, false);
    }
  }

  function mapsLink(lat, lon, query) {
    let destination = query || "";
    if (lat !== null && lat !== undefined && lon !== null && lon !== undefined) {
      destination = `${lat},${lon}`;
    }
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destination)}`;
  }

  function mapsSearchLink(query) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query || "")}`;
  }

  function autoResizeTextarea(el) {
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }

  /* ==================== AUTHENTICATION FLOW ==================== */
  function showAuthScreen(opts = {}) {
    state.user = null;
    $("auth-screen").style.display = "flex";
    $("main-app").style.display = "none";
    $("main-app").classList.remove("is-ready");
    window.LayaCinematicAuth?.mount({ startAtAuth: Boolean(opts.skipIntro) });
  }

  function getFirstName() {
    const raw = state.user?.name || "";
    const first = raw.trim().split(/\s+/)[0];
    return first ? ` ${first}` : "";
  }

  function convertCurrency(amount, fromCode, toCode) {
    const val = Number(amount || 0);
    const src = (fromCode || "USD").toUpperCase();
    const dst = (toCode || "USD").toUpperCase();
    if (src === dst) return val;
    const rates = state.fxRatesFromUsd || { USD: 1.0 };
    const rSrc = src === "USD" ? 1.0 : Number(rates[src] || 1.0);
    const rDst = dst === "USD" ? 1.0 : Number(rates[dst] || 1.0);
    return (val / (rSrc || 1.0)) * rDst;
  }

  function formatMoney(amount, code) {
    const c = (code || "USD").toUpperCase();
    const sym = CURRENCY_SYMBOLS[c] || `${c} `;
    const num = Number(amount || 0);
    const decimals = c === "JPY" || c === "KRW" || c === "INR" || num >= 100 ? 0 : 2;
    return `${sym}${num.toLocaleString(undefined, { maximumFractionDigits: decimals, minimumFractionDigits: decimals })}`;
  }

  async function loadLiveFxRates() {
    try {
      const res = await API.getCurrencyRates("USD");
      if (res && res.rates) {
        state.fxRatesFromUsd = res.rates;
        state.fxSource = res.source || "live";
        updateFxPreview();
      }
    } catch (_err) {
      state.fxSource = "fallback";
      updateFxPreview();
    }
  }

  function updateFxPreview() {
    const el = $("live-fx-preview");
    if (!el) return;
    const amount = Number($("plan-budget")?.value || 0);
    const curr = ($("plan-currency")?.value || "USD").toUpperCase();
    state.currency = curr;
    localStorage.setItem("tp_currency", curr);
    if (!amount || amount <= 0) {
      el.textContent = "Enter a budget to see live multi-currency equivalents.";
      return;
    }
    const samples = ["USD", "INR", "EUR", "GBP", "AED", "JPY"].filter((c) => c !== curr).slice(0, 4);
    const converted = samples.map((c) => `${formatMoney(convertCurrency(amount, curr, c), c)} ${c}`).join(" · ");
    const tag = state.fxSource && state.fxSource !== "fallback" ? "Live FX" : "FX";
    el.textContent = `${tag}: ≈ ${converted}`;
  }

  function getLocalGreeting(placeText, gender) {
    const clean = (placeText || "").trim();
    const shortCity = clean.split(",")[0].trim() || "your destination";
    const lower = clean.toLowerCase();
    const g = gender === "male" || gender === "female" ? gender : "neutral";

    const rules = [
      [["chennai", "madras", "tamil nadu", "pondicherry", "puducherry", "madurai", "ooty", "kodaikanal", "coimbatore"], {
        male: `Vanakkam machi! 🙏 Have a great time in ${shortCity} — Marina breeze & filter kaapi await!`,
        female: `Vanakkam! 🙏 Have a great time in ${shortCity} — coastal vibes & filter kaapi await!`,
        neutral: `Vanakkam! 🙏 Have a great time in ${shortCity}!`,
      }],
      [["mumbai", "bombay", "pune", "lonavala", "maharashtra"], {
        male: `Kya bhidu! 🌊 Aamchi ${shortCity} calling — full bole toh mazaa aayega!`,
        female: `Welcome to ${shortCity}! 🌊 Full bole toh mazaa aayega — Marine Drive vibes await!`,
        neutral: `Kya bhidu! 🌊 Welcome to ${shortCity} — iconic vibes await!`,
      }],
      [["bangalore", "bengaluru"], {
        male: `Namaskara macha! ☕ Namma Bengaluru vibes — epic weather & filter coffee await!`,
        female: `Namaskara! ☕ Welcome to Namma Bengaluru — dreamy weather & cozy cafes await!`,
        neutral: `Namaskara macha! ☕ Welcome to Namma Bengaluru!`,
      }],
      [["mysore", "mysuru", "coorg", "nandi hills", "hampi", "mangalore", "karnataka"], {
        male: `Namaskara macha! 👑 Royal ${shortCity} vibes await!`,
        female: `Namaskara! 👑 Royal ${shortCity} awaits — timeless memories ahead!`,
        neutral: `Namaskara! 👑 Welcome to royal ${shortCity}!`,
      }],
      [["goa", "panaji", "calangute", "anjuna", "palolem"], {
        male: `Susegad vibes only, bro! 🌴 Mog asundi — welcome to ${shortCity}!`,
        female: `Susegad vibes only! 🌴 Mog asundi — golden beaches await in ${shortCity}!`,
        neutral: `Susegad vibes only! 🌴 Mog asundi — welcome to ${shortCity}!`,
      }],
      [["hyderabad", "telangana"], {
        male: `Adaab miya! 🍛 Charminar, Irani chai & biryani await in ${shortCity}!`,
        female: `Adaab! 🍛 Royal ${shortCity} & legendary flavors await!`,
        neutral: `Adaab! 🍛 Welcome to ${shortCity}!`,
      }],
      [["kolkata", "calcutta", "darjeeling"], {
        male: `Nomoshkar bondhu! 🚋 City of Joy magic awaits in ${shortCity}!`,
        female: `Nomoshkar! 🚋 Soulful charm & sweet moments await in ${shortCity}!`,
        neutral: `Nomoshkar bondhu! 🚋 Welcome to ${shortCity}!`,
      }],
      [["delhi", "new delhi", "gurgaon", "noida"], {
        male: `Oye bhai, kya haal hai! 🔥 Dilli vibes & legendary street food await in ${shortCity}!`,
        female: `Heyy! 🔥 Heritage, markets & amazing food await in ${shortCity}!`,
        neutral: `Namaste! 🔥 Welcome to ${shortCity}!`,
      }],
      [["jaipur", "udaipur", "jodhpur", "jaisalmer", "rajasthan"], {
        male: `Khamma Ghani! 🏰 Padharo mhare des — royal forts await in ${shortCity}!`,
        female: `Khamma Ghani! 🏰 Padharo mhare des — dreamy palaces await in ${shortCity}!`,
        neutral: `Khamma Ghani! 🏰 Padharo mhare des — welcome to ${shortCity}!`,
      }],
      [["kerala", "munnar", "kochi", "alleppey", "wayanad"], {
        male: `Namaskaram chetta! 🌿 Welcome to God's Own Country — ${shortCity}!`,
        female: `Namaskaram! 🌿 Serene hills & backwaters await in ${shortCity}!`,
        neutral: `Namaskaram! 🌿 Welcome to ${shortCity}!`,
      }],
      [["paris", "france"], {
        male: `Bonjour mon ami! 🥐 C'est magnifique — welcome to ${shortCity}!`,
        female: `Bonjour ma belle! 🥐 C'est magnifique — welcome to ${shortCity}!`,
        neutral: `Bonjour! 🥐 Welcome to ${shortCity}!`,
      }],
      [["tokyo", "kyoto", "osaka", "japan"], {
        male: `Konnichiwa! 🗼 Sugoi adventure ahead in ${shortCity}!`,
        female: `Konnichiwa! 🌸 Magical streets & cafes await in ${shortCity}!`,
        neutral: `Konnichiwa! 🗼 Welcome to ${shortCity}!`,
      }],
      [["dubai", "uae"], {
        male: `Marhaba habibi! ✨ Yalla — ${shortCity} awaits!`,
        female: `Marhaba! ✨ Yalla — dazzling skylines await in ${shortCity}!`,
        neutral: `Marhaba! ✨ Welcome to ${shortCity}!`,
      }],
      [["london", "uk"], {
        male: `Cheers mate! 🎡 Have a brilliant time in ${shortCity}!`,
        female: `Hello lovely! 🎡 Have a brilliant time in ${shortCity}!`,
        neutral: `Cheers! 🎡 Welcome to ${shortCity}!`,
      }],
    ];

    for (const [kws, map] of rules) {
      if (kws.some((k) => lower.includes(k))) return map[g];
    }
    return `Have an amazing time exploring ${shortCity}! ✨`;
  }

  function getChatAvatarUrl() {
    if (!state._chatAvatarUrl && window.LayaCharacter3D?.renderAvatarSnapshot) {
      state._chatAvatarUrl = window.LayaCharacter3D.renderAvatarSnapshot(240);
    }
    return state._chatAvatarUrl || "";
  }

  function applyChatCharacterAvatar() {
    const avatarUrl = getChatAvatarUrl();
    const headerImg = $("chat-header-avatar");
    if (headerImg && avatarUrl) {
      headerImg.src = avatarUrl;
    }
    document.querySelectorAll(".chat-msg-avatar, .chat-empty-avatar").forEach((img) => {
      if (avatarUrl) img.src = avatarUrl;
    });
  }

  function refreshPersonaGreetings() {
    const g = state.gender || "neutral";
    const first = getFirstName();
    applyChatCharacterAvatar();

    const step1 = $("step1-guide-greeting");
    if (step1) {
      if (g === "male") {
        step1.innerHTML = `Yoo man${escapeHtml(first)}! 🔥 Ready for an adventure? Where do you want to go — <strong>let's discuss it!</strong>`;
      } else if (g === "female") {
        step1.innerHTML = `Heyy beauty${escapeHtml(first)}! ✨ Where do you want to go next? Tell me your dream place and <strong>let's discuss it together!</strong>`;
      } else {
        step1.innerHTML = `Hey${escapeHtml(first)}! 🌟 Where do you want to go next? Tell me your dream spot and <strong>let's discuss it together!</strong>`;
      }
    }

    const step2 = $("step2-guide-greeting");
    if (step2) {
      const placeShort = state.selectedGeo?.short_name || (
        state.placeQuery
          ? (state.placeQuery.length > 50 ? `${state.placeQuery.slice(0, 50)}…` : state.placeQuery)
          : "that spot"
      );
      const localWish = getLocalGreeting(state.selectedGeo?.display_name || state.placeQuery, g);
      if (g === "male") {
        step2.innerHTML = `<strong>${escapeHtml(localWish)}</strong><br>Oh, <strong>${escapeHtml(placeShort)}</strong>?! Better choice${escapeHtml(first)} — you seriously have elite taste! 🔥 Drop your <strong>travel dates</strong> and <strong>budget</strong> below!`;
      } else if (g === "female") {
        step2.innerHTML = `<strong>${escapeHtml(localWish)}</strong><br>Omg <strong>${escapeHtml(placeShort)}</strong>!! Heyy beauty${escapeHtml(first)}, better choice — you have amazing taste! 💖 Tell me your <strong>travel dates</strong> and <strong>budget</strong> below!`;
      } else {
        step2.innerHTML = `<strong>${escapeHtml(localWish)}</strong><br>Oh, <strong>${escapeHtml(placeShort)}</strong>?! Better choice${escapeHtml(first)} — you have great taste! ✨ Share your <strong>travel dates</strong> and <strong>budget</strong> below!`;
      }
    }
  }

  function enterAuthenticatedApp(user) {
    state.user = user;
    state.gender = user.gender || localStorage.getItem("tp_guide_gender") || "neutral";
    window.LayaCinematicAuth?.unmount();
    $("auth-screen").style.display = "none";
    const app = $("main-app");
    app.style.display = "block";
    window.requestAnimationFrame(() => app.classList.add("is-ready"));

    const displayName = user.name || user.email || user.user_id || "Traveler";
    $("user-name-badge").textContent = displayName;
    applyChatCharacterAvatar();
    if ($("plan-currency")) $("plan-currency").value = state.currency;

    refreshPersonaGreetings();
    refreshHealth();
    loadLiveFxRates();
    loadLocalAtmosphere();
    loadLayaRecommendations({ city: state.currentLocation || "Chennai" });
    setPage("guide");
    setGuideStep("place");
    loadPreferencesIntoForm();

    window.LayaTravelMap3D?.renderShowcaseGlobe($("editorial-globe-stage"), (placeQuery) => {
      const placeInput = $("place-blank-input");
      if (placeInput) {
        state.selectedGeo = null;
        placeInput.value = placeQuery;
        state.placeQuery = placeQuery;
        autoResizeTextarea(placeInput);
        $("place-char-count").textContent = `${placeInput.value.length} / 4000 chars`;
        setPage("guide");
        setGuideStep("details");
      }
    });
    if (!state._editorialInit) {
      state._editorialInit = true;
      window.LayaEditorialMotion?.init();
    }
    window.LayaEditorialMotion?.playHeroEntrance();
    maybeStartWakeWordListener();
  }

  function renderLayaRecommendations(data) {
    if (!data) return;
    const heading = $("laya-rec-heading");
    if (heading) {
      heading.textContent = `${data.headline || "Laya Recommendations"} · Next ${data.window_days || 3} Days (${data.start_date} → ${data.end_date})`;
    }
    const homeWeatherEl = $("laya-rec-home-weather");
    if (homeWeatherEl) {
      const hw = data.home_weather || {};
      homeWeatherEl.textContent = hw.available
        ? `Live in ${data.user_city}: ${hw.summary}`
        : `Origin: ${data.user_city}`;
    }
    const indiaIntro = $("laya-rec-india-intro");
    if (indiaIntro) {
      indiaIntro.textContent = data.india_intro || "";
    }
    const indiaGrid = $("laya-rec-india-grid");
    if (indiaGrid) {
      const picks = data.india_recommendations || [];
      if (!picks.length) {
        indiaGrid.innerHTML = `<div class="loading-card">No India recommendations returned for this query.</div>`;
      } else {
        indiaGrid.innerHTML = picks
          .map((item) => {
            const wSummary = item.weather?.summary || "Seasonal travel window";
            const badgeTag = item.nearby_from_user_city ? `Easy from ${data.user_city}` : item.vibe;
            return `
              <article class="laya-rec-card">
                <div class="laya-rec-card-media">
                  <img src="${escapeHtml(item.image || "/static/assets/hero-travel.jpg")}" alt="${escapeHtml(item.name)}" loading="lazy" />
                  <div class="laya-rec-card-scrim" aria-hidden="true"></div>
                  <span class="laya-rec-rank-pill">${escapeHtml(item.day_label || `Place ${item.rank}`)}</span>
                  <span class="laya-rec-vibe-pill">${escapeHtml(badgeTag || "India")}</span>
                </div>
                <div class="laya-rec-card-body">
                  <div class="laya-rec-card-head">
                    <h3>${escapeHtml(item.name)}</h3>
                    <span class="laya-rec-state">${escapeHtml(item.state || "India")}</span>
                  </div>
                  <p class="laya-rec-weather-line">🌤️ ${escapeHtml(wSummary)}</p>
                  <p class="laya-rec-reason">${escapeHtml(item.reason || "")}</p>
                  <div class="laya-rec-card-actions">
                    <button class="btn-orange-sm js-rec-plan" type="button" data-place="${escapeHtml(item.query || item.name)}" data-origin="${escapeHtml(data.user_city || "Chennai")}" data-start="${escapeHtml(data.start_date || "")}" data-end="${escapeHtml(data.end_date || "")}">✨ Plan 3-Day Trip →</button>
                    <button class="btn-outline-sm js-rec-explore" type="button" data-place="${escapeHtml(item.query || item.name)}">Explore</button>
                  </div>
                </div>
              </article>
            `;
          })
          .join("");
      }
    }

    const localInfo = data.local_places_around || {};
    const localIntro = $("laya-rec-local-intro");
    if (localIntro) {
      localIntro.textContent = data.local_intro || `For local places around ${data.user_city}:`;
    }
    const localMeta = $("laya-rec-local-meta");
    if (localMeta) {
      const chips = [];
      if (localInfo.season_note) {
        chips.push(`<div class="laya-local-highlight"><strong>Seasonal Local Pulse:</strong> ${escapeHtml(localInfo.season_note)}</div>`);
      }
      const guide = localInfo.city_guide;
      if (guide && Array.isArray(guide.foods) && guide.foods.length) {
        chips.push(`<div class="laya-local-tags"><strong>Local Flavors:</strong> ${guide.foods.map((f) => `<span class="vibe-chip">${escapeHtml(f)}</span>`).join("")}</div>`);
      }
      if (Array.isArray(localInfo.suggested_day_trips) && localInfo.suggested_day_trips.length) {
        chips.push(
          `<div class="laya-local-tags"><strong>Nearby Escapes:</strong> ${localInfo.suggested_day_trips
            .map((spot) => `<button class="vibe-chip js-rec-explore" type="button" data-place="${escapeHtml(spot)}">${escapeHtml(spot)} →</button>`)
            .join("")}</div>`
        );
      }
      if (chips.length) {
        localMeta.innerHTML = chips.join("");
        localMeta.hidden = false;
      } else {
        localMeta.hidden = true;
      }
    }

    const localGrid = $("laya-rec-local-grid");
    if (localGrid) {
      const localPlaces = localInfo.places || [];
      if (!localPlaces.length) {
        localGrid.innerHTML = `
          <div class="laya-local-empty">
            <p class="muted-dark">Click <strong>Explore ${escapeHtml(data.user_city)}</strong> to load live mapped attractions around ${escapeHtml(data.user_city)}.</p>
            <button class="btn-outline-sm js-rec-explore" type="button" data-place="${escapeHtml(data.user_city)}">Explore ${escapeHtml(data.user_city)} →</button>
          </div>
        `;
      } else {
        localGrid.innerHTML = localPlaces
          .map((p) => {
            const distText = p.distance_km != null ? `${Number(p.distance_km).toFixed(1)} km away` : "Nearby";
            const cat = p.category || "Attraction";
            const mapsUrl =
              p.latitude != null && p.longitude != null
                ? `https://www.openstreetmap.org/?mlat=${p.latitude}&mlon=${p.longitude}#map=15/${p.latitude}/${p.longitude}`
                : "";
            return `
              <article class="laya-local-card">
                <div class="laya-local-card-top">
                  <span class="laya-local-cat">${escapeHtml(cat)}</span>
                  <span class="laya-local-dist">${escapeHtml(distText)}</span>
                </div>
                <h4>${escapeHtml(p.name)}</h4>
                <p class="muted-dark">${escapeHtml(p.description || p.address || `Local landmark in ${data.user_city}`)}</p>
                <div class="laya-local-card-actions">
                  ${p.wikipedia_url ? `<a class="btn-outline-sm" href="${escapeHtml(p.wikipedia_url)}" target="_blank" rel="noopener">Wikipedia</a>` : ""}
                  ${mapsUrl ? `<a class="btn-outline-sm" href="${escapeHtml(mapsUrl)}" target="_blank" rel="noopener">Map</a>` : ""}
                  <button class="btn-orange-sm js-rec-explore" type="button" data-place="${escapeHtml(`${p.name}, ${data.user_city}`)}">Explore</button>
                </div>
              </article>
            `;
          })
          .join("");
      }
    }
  }

  async function loadLayaRecommendations(opts = {}) {
    const city = String(opts.city || $("laya-rec-city-input")?.value || state.currentLocation || "Chennai").trim() || "Chennai";
    const indiaGrid = $("laya-rec-india-grid");
    if (indiaGrid && !opts.silent) {
      indiaGrid.innerHTML = `<div class="loading-card">Checking live 3-day weather &amp; seasonal picks from ${escapeHtml(city)}…</div>`;
    }
    try {
      const data = await API.getLayaRecommendations({
        city,
        days: 3,
        lat: opts.lat,
        lon: opts.lon,
        user_name: state.user?.name || "",
        gender: state.gender || "neutral",
      });
      state.lastLayaRecommendations = data;
      renderLayaRecommendations(data);
    } catch (err) {
      if (indiaGrid) {
        indiaGrid.innerHTML = `<div class="loading-card">Could not load Laya Recommendations right now (${escapeHtml(err.message)}).</div>`;
      }
    }
  }

  function loadLocalAtmosphere() {
    const hour = new Date().getHours();
    const phase = hour >= 5 && hour < 12 ? "morning" : hour >= 12 && hour < 17 ? "afternoon" : hour >= 17 && hour < 21 ? "evening" : "night";
    document.body.dataset.timePhase = phase;
    const firstName = getFirstName().trim() || "traveler";
    const greeting = phase === "morning" ? "Good morning" : phase === "afternoon" ? "Good afternoon" : phase === "evening" ? "Good evening" : "Good night";
    const noteEl = $("voice-context-note");
    if (noteEl) noteEl.textContent = `${greeting}, ${firstName} — ready whenever you want to map out your trip.`;
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(async (position) => {
      try {
        const location = await API.resolveFareOrigin(position.coords.latitude, position.coords.longitude);
        const weather = await API.getWeather({ location: location.origin });
        const temp = weather.current_apparent_c ?? weather.current_temp_c;
        const summary = weather.current_summary || weather.days?.[0]?.weather_summary || "current conditions";
        const mood = /rain|shower|storm/i.test(summary) ? "rainy" : Number(temp) >= 32 ? "hot" : /clear|sun|fair/i.test(summary) ? "sunny" : "mild";
        document.body.dataset.weatherMood = mood;
        const tempText = temp == null ? "" : ` (${Math.round(temp)}°C)`;
        if (noteEl) noteEl.textContent = `${greeting}, ${firstName} · Live local weather in ${location.origin}: ${summary}${tempText}`;
        state.currentWeather = weather;
        state.currentLocation = location.origin;
        const recCityInput = $("laya-rec-city-input");
        if (recCityInput && !state._customRecCityEdited) {
          recCityInput.value = location.origin;
        }
        if (!state._customRecCityEdited) {
          loadLayaRecommendations({
            city: location.origin,
            lat: position.coords.latitude,
            lon: position.coords.longitude,
          });
        }
      } catch (_error) {
        document.body.dataset.weatherMood = "unknown";
      }
    }, () => {
      document.body.dataset.weatherMood = "unknown";
    }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 300000 });
  }

  function setAuthMode(mode) {
    const isSignin = mode === "signin";
    $("tab-signin").classList.toggle("is-active", isSignin);
    $("tab-signup").classList.toggle("is-active", !isSignin);
    $("tab-signin")?.setAttribute("aria-selected", String(isSignin));
    $("tab-signup")?.setAttribute("aria-selected", String(!isSignin));
    $("signin-form").style.display = isSignin ? "flex" : "none";
    $("signup-form").style.display = isSignin ? "none" : "flex";
    setAuthError("");
  }

  function setAuthError(msg) {
    const box = $("auth-error-box");
    if (!box) return;
    if (!msg) {
      box.textContent = "";
      box.classList.remove("is-visible");
    } else {
      box.textContent = msg;
      box.classList.add("is-visible");
    }
  }

  async function bootstrapAuth() {
    const token = API.getToken();
    if (!token) {
      showAuthScreen();
      return;
    }
    try {
      const res = await API.me();
      if (res && res.user) {
        enterAuthenticatedApp(res.user);
      } else {
        API.setToken("");
        showAuthScreen();
      }
    } catch (_err) {
      API.setToken("");
      showAuthScreen();
    }
  }

  /* ==================== MOTION, COUNTERS, FAVORITES & AI LOADER ==================== */
  const prefersReducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function runWithViewTransition(callback) {
    if (typeof document.startViewTransition === "function" && !prefersReducedMotion()) {
      document.startViewTransition(callback);
    } else {
      callback();
    }
  }

  function getFavoritesSet() {
    try {
      return new Set(JSON.parse(localStorage.getItem("laya_favorites") || "[]"));
    } catch (_err) {
      return new Set();
    }
  }

  function syncFavoriteButtons() {
    const favs = getFavoritesSet();
    document.querySelectorAll(".heart-fav-btn[data-fav-id]").forEach((btn) => {
      const isFav = favs.has(btn.dataset.favId);
      btn.classList.toggle("is-favorited", isFav);
      btn.setAttribute("aria-pressed", String(isFav));
    });
  }

  function toggleFavorite(favId, btn) {
    if (!favId) return;
    const favs = getFavoritesSet();
    const adding = !favs.has(favId);
    if (adding) favs.add(favId);
    else favs.delete(favId);
    localStorage.setItem("laya_favorites", JSON.stringify([...favs]));
    if (btn) {
      btn.classList.toggle("is-favorited", adding);
      btn.setAttribute("aria-pressed", String(adding));
      btn.classList.remove("is-popping");
      void btn.offsetWidth;
      btn.classList.add("is-popping");
    }
    if (state.user?.user_id) {
      const card = btn?.closest("article");
      const title = card?.querySelector("h3")?.textContent?.trim() || favId;
      const placeQuery = card?.dataset?.place || card?.querySelector("[data-place]")?.dataset?.place || title;
      const imgUrl = card?.querySelector("img")?.getAttribute("src") || null;
      if (adding) {
        API.saveFavorite({
          dest_key: favId,
          name: title,
          place_query: placeQuery,
          image_url: imgUrl,
          user_id: state.user.user_id,
        }).catch(() => {});
      } else {
        API.removeFavorite(favId, state.user.user_id).catch(() => {});
      }
    }
    showToast(adding ? "Saved to your favorite spots ♥" : "Removed from favorites");
  }

  function animateCounter(el, target, formatter) {
    if (!el) return;
    const endVal = Number(target || 0);
    if (prefersReducedMotion() || endVal <= 0) {
      el.textContent = formatter ? formatter(endVal) : String(endVal);
      return;
    }
    const duration = 700;
    const startTime = performance.now();
    function tick(now) {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = endVal * eased;
      el.textContent = formatter ? formatter(current) : String(Math.round(current));
      if (progress < 1) window.requestAnimationFrame(tick);
      else el.textContent = formatter ? formatter(endVal) : String(endVal);
    }
    window.requestAnimationFrame(tick);
  }

  function initScrollAndParallaxAnimations() {
    const revealEls = document.querySelectorAll(".scroll-reveal");
    if (prefersReducedMotion() || !("IntersectionObserver" in window)) {
      revealEls.forEach((el) => {
        el.classList.add("is-visible");
      });
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          entry.target.classList.add("is-visible");
          observer.unobserve(entry.target);
        });
      },
      { threshold: 0.12 }
    );
    revealEls.forEach((el) => observer.observe(el));

    // Parallax fallback for browsers without native CSS view-timeline support
    if (!CSS.supports("(animation-timeline: view()) and (animation-range: entry)")) {
      const hero = document.querySelector(".travel-hero");
      const heroImg = hero?.querySelector(".hero-bg-img");
      if (hero && heroImg) {
        const updateParallax = () => {
          const rect = hero.getBoundingClientRect();
          if (rect.bottom > 0 && rect.top < window.innerHeight) {
            const offset = Math.max(-22, Math.min(22, rect.top * -0.12));
            heroImg.style.transform = `scale(1.08) translateY(${offset}px)`;
          }
        };
        window.addEventListener("scroll", updateParallax, { passive: true });
        updateParallax();
      }
    }
  }

  const DESTINATION_FACTS = {
    imphal: [
      "Loktak Lake near Imphal holds the world's only floating national park (Keibul Lamjao), built on natural floating mats of vegetation called phumdis.",
      "Ima Keithel in Imphal is Asia's largest all-women run market, thriving for over 500 years.",
      "Kangla Fort sits along the Imphal River and served as the historic royal seat of the Kingdom of Manipur.",
    ],
    goa: [
      "Over 30% of Goa is forested sanctuary land — far beyond its 105 km Arabian Sea coastline.",
      "Old Goa's Basilica of Bom Jesus is a UNESCO World Heritage landmark dating back to 1605.",
      "Fontainhas in Panaji preserves Asia's largest Latin Quarter of ochre-and-indigo Portuguese-era homes.",
    ],
    munnar: [
      "Munnar's high-altitude tea estates sit around 1,600 metres where three mountain streams — Mudrapuzha, Nallathanni, and Kundala — meet.",
      "Once every twelve years, the blue Neelakurinji blossom blankets Munnar's Eravikulam slopes.",
      "Eravikulam National Park above Munnar protects the largest wild population of the endangered Nilgiri Tahr.",
    ],
    jaipur: [
      "Jaipur was Asia's first planned grid city, designed in 1727 around ancient Vastu Shilpa principles.",
      "Hawa Mahal's 953 honeycomb windows act as natural Venturi cooling chimneys against desert heat.",
      "The Jantar Mantar in Jaipur still houses the world's largest stone sundial, accurate to two seconds.",
    ],
    sikkim: [
      "Sikkim was the world's first 100% organic state and sits beside Khangchendzonga, Earth's third-highest peak.",
      "Yumthang Valley turns into a Himalayan alpine meadow of over 24 species of rhododendrons each spring.",
      "Tsomgo Lake at 3,753 metres freezes in winter and reflects golden alpine ridges at dawn.",
    ],
    manali: [
      "Manali sits at the northern end of Kullu Valley along the Beas River corridor leading into Lahaul via the 9 km Atal Tunnel.",
      "Hadimba Devi Temple rests inside a centuries-old cedar forest above Old Manali built without mortar in 1553.",
      "Solang Valley transitions effortlessly from alpine paragliding meadows in summer to snow trails in winter.",
    ],
    chennai: [
      "Marina Beach stretches roughly 13 km along the Bay of Bengal as India's longest natural urban shoreline.",
      "Mylapore's Kapaleeshwarar neighbourhood predates colonial Madras by over a millennium with living Carnatic music heritage.",
      "Fort St. George (1644) contains St. Mary's Church, the oldest surviving Anglican church in India.",
    ],
    bengaluru: [
      "Lalbagh Botanical Garden houses a volcanic Peninsular Gneiss rock outcrop dating back nearly 3 billion years.",
      "Cubbon Park covers over 300 acres of shaded rain trees, bamboo groves, and neoclassical civic architecture in central Bengaluru.",
      "Despite sitting inland on the Deccan plateau, Bengaluru's 900-metre elevation keeps evenings noticeably cooler year-round.",
    ],
    tokyo: [
      "Tokyo blends neon districts like Shibuya with centuries-old quiet cedar shrines such as Meiji Jingu set inside a 170-acre urban forest.",
      "Tokyo holds more Michelin-starred restaurants than any other city on Earth, yet neighborhood ramen counters stay fiercely affordable.",
      "Shinkansen bullet trains linking Tokyo and Kyoto run within seconds of schedule across 500+ km.",
    ],
    paris: [
      "Paris is divided into 20 spiral-numbered arrondissements radiating outward from Île de la Cité along the Seine.",
      "Every tree along Paris boulevards is measured, mapped, and tended individually by city arborists.",
      "Pont Neuf is paradoxically Paris's oldest standing stone bridge across the Seine, completed in 1607.",
    ],
  };

  const GENERIC_PLACE_FACTS = [
    "Quiet morning hours between 6:30 AM and 9:00 AM let you experience major landmarks before day-trip crowds arrive.",
    "Pairing a central neighborhood stay with walkable local markets often cuts daily transit time in half.",
    "Regional street breakfasts usually reflect centuries of local harvest history faster than fine-dining menus.",
    "Scheduling one unhurried afternoon without fixed tickets gives every journey room for spontaneous local discoveries.",
  ];

  function getFactsForDestination(placeText) {
    const lower = String(placeText || "").toLowerCase();
    for (const [key, list] of Object.entries(DESTINATION_FACTS)) {
      if (lower.includes(key)) return list;
    }
    return GENERIC_PLACE_FACTS;
  }

  const CALM_PROGRESS_STEPS = [
    { icon: "🧭", text: "Mapping scenic routes...", pct: 22 },
    { icon: "🏡", text: "Selecting calm stays near your sights...", pct: 50 },
    { icon: "🌿", text: "Gathering local highlights & dining...", pct: 78 },
    { icon: "✨", text: "Shaping your day-by-day plan...", pct: 95 },
  ];
  let aiGenTimer = null;
  let aiGenStartAt = 0;

  function setGenerateButtonLoading(btn, isLoading) {
    if (!btn) return;
    btn.disabled = isLoading;
    btn.classList.toggle("is-loading", isLoading);
    btn.setAttribute("aria-busy", String(isLoading));
    const label = btn.querySelector(".btn-label");
    if (label) label.textContent = isLoading ? "Planning your trip..." : "Plan My Trip →";
  }

  function setAiGenVisual(pct, icon, message, factText) {
    const ring = $("ai-gen-ring-fg");
    const pctEl = $("ai-gen-pct");
    const iconEl = $("ai-gen-icon");
    const msgEl = $("ai-gen-message");
    const factEl = $("ai-gen-fact-text");
    const circumference = 326.73;
    if (ring) ring.style.strokeDashoffset = String(circumference * (1 - Math.max(0, Math.min(100, pct)) / 100));
    if (pctEl) pctEl.textContent = `${Math.round(pct)}%`;
    if (msgEl && message) msgEl.textContent = message;
    if (factEl && factText) factEl.textContent = factText;
    if (iconEl && icon && iconEl.textContent !== icon) {
      iconEl.textContent = icon;
      iconEl.classList.remove("is-swapping");
      void iconEl.offsetWidth;
      iconEl.classList.add("is-swapping");
    }
  }

  function startAiGenAnimation() {
    const overlay = $("ai-gen-overlay");
    if (!overlay) return;
    window.clearInterval(aiGenTimer);
    aiGenStartAt = performance.now();
    overlay.hidden = false;
    const placeLabel = state.placeQuery || $("guide-dest-heading")?.textContent || "";
    const facts = getFactsForDestination(placeLabel);
    let idx = 0;
    setAiGenVisual(CALM_PROGRESS_STEPS[0].pct, CALM_PROGRESS_STEPS[0].icon, CALM_PROGRESS_STEPS[0].text, facts[0]);
    aiGenTimer = window.setInterval(() => {
      idx += 1;
      const step = CALM_PROGRESS_STEPS[Math.min(CALM_PROGRESS_STEPS.length - 1, idx)];
      const fact = facts[idx % facts.length];
      setAiGenVisual(step.pct, step.icon, step.text, fact);
    }, 1800);
  }

  async function completeAiGenAnimation() {
    const overlay = $("ai-gen-overlay");
    if (!overlay || overlay.hidden) return;
    const elapsed = performance.now() - aiGenStartAt;
    if (!prefersReducedMotion() && elapsed < 1000) {
      await new Promise((r) => window.setTimeout(r, 1000 - elapsed));
    }
    window.clearInterval(aiGenTimer);
    setAiGenVisual(100, "✨", "Your journey is ready.");
    if (!prefersReducedMotion()) {
      await new Promise((r) => window.setTimeout(r, 260));
    }
    overlay.hidden = true;
  }

  function stopAiGenAnimation() {
    window.clearInterval(aiGenTimer);
    const overlay = $("ai-gen-overlay");
    if (overlay) overlay.hidden = true;
  }

  /* ==================== NAVIGATION & STEPS ==================== */
  function setPage(pageName) {
    const safePage = pageName === "intelligence" ? "guide" : pageName;
    runWithViewTransition(() => {
      state.activePage = safePage;
      $("main-app")?.classList.toggle("tool-active", safePage !== "guide");
      $("main-app")?.classList.toggle("is-trip-page", safePage === "guide" && state.guideStep === "workspace");
      document.querySelectorAll(".seg-btn").forEach((btn) => {
        const isMatch = btn.dataset.page === safePage;
        btn.classList.toggle("is-active", isMatch);
        if (isMatch) btn.setAttribute("aria-current", "page");
        else btn.removeAttribute("aria-current");
      });
      document.querySelectorAll(".page-section").forEach((sec) => {
        sec.classList.toggle("is-active", sec.id === `page-${safePage}`);
      });
    });
    if (safePage !== "guide" && window.location.hash === "#/trip") {
      window.history.replaceState(null, "", `#/${safePage}`);
    }
    window.scrollTo({ top: 0, behavior: "auto" });
    window.dispatchEvent(new Event("scroll"));

    if (safePage === "trips") {
      loadTrips();
    } else if (safePage === "history") {
      loadHistory("hotels");
    } else if (safePage === "dashboard") {
      loadAndRenderDashboard();
    } else if (safePage === "discover") {
      if (!state.discoverLastPayload) {
        runGlobalPlacesDiscovery({ page: 1 });
      }
    }
  }

  function inferTravelCategory(placeText, selectedGeo) {
    const country = String(selectedGeo?.country || "").trim().toLowerCase();
    if (country) {
      return country === "india" || country === "in" ? "domestic" : "international";
    }
    const text = String(placeText || "").trim().toLowerCase();
    if (!text) return "domestic";
    if (/\bindia\b/.test(text)) return "domestic";
    const intlHints = [
      "paris", "france", "tokyo", "kyoto", "osaka", "japan", "bangkok", "phuket",
      "chiang mai", "thailand", "dubai", "abu dhabi", "uae", "bali", "indonesia",
      "singapore", "london", "uk", "united kingdom", "new york", "usa", "united states",
      "switzerland", "zurich", "italy", "rome", "venice", "spain", "barcelona",
      "madrid", "maldives", "sri lanka", "colombo", "vietnam", "hanoi", "malaysia",
      "kuala lumpur", "nepal", "kathmandu", "bhutan", "europe", "australia", "sydney"
    ];
    return intlHints.some((hint) => text.includes(hint)) ? "international" : "domestic";
  }

  function setGuideStep(step, opts = {}) {
    runWithViewTransition(() => {
      state.guideStep = step;
      $("guide-step-place")?.classList.toggle("is-active", step === "place");
      $("guide-step-details")?.classList.toggle("is-active", step === "details");
      $("guide-workspace")?.classList.toggle("is-active", step === "workspace");
      $("main-app")?.classList.toggle("is-trip-page", state.activePage === "guide" && step === "workspace");
    });

    if (step === "workspace") {
      if (!opts.fromHistory && window.location.hash !== "#/trip") {
        window.history.pushState({ step: "workspace" }, "", "#/trip");
      }
      window.scrollTo({ top: 0, behavior: "auto" });
      return;
    }

    if (!opts.fromHistory && window.location.hash === "#/trip") {
      window.history.replaceState({ step }, "", "#/home");
    }
    if (step === "place") {
      refreshPersonaGreetings();
      window.setTimeout(() => $("place-blank-input")?.focus(), 80);
    } else if (step === "details") {
      const preview = state.selectedGeo?.display_name || (
        state.placeQuery.length > 120
          ? `${state.placeQuery.slice(0, 120)}…`
          : state.placeQuery
      );
      setTravelCategory(inferTravelCategory(preview || state.placeQuery, state.selectedGeo));
      $("chosen-place-preview").textContent = preview || "Your Destination";
      refreshPersonaGreetings();
      updateFxPreview();
      window.setTimeout(() => $("plan-start-date")?.focus(), 80);
    }
  }

  function setTravelCategory(cat) {
    const mode = cat === "international" ? "international" : "domestic";
    state.travelCategory = mode;
    const isIntl = mode === "international";

    if ($("place-blank-input")) $("place-blank-input").required = true;

    const transEl = $("plan-transport");
    if (transEl) {
      Array.from(transEl.options).forEach((opt) => {
        if (opt.value === "trains" || opt.value === "buses") {
          opt.hidden = isIntl;
          opt.disabled = isIntl;
        }
      });
      if (isIntl && (transEl.value === "trains" || transEl.value === "buses")) {
        transEl.value = "flights";
      }
    }

    if ($("plan-currency") && !$("plan-currency").dataset.userTouched) {
      $("plan-currency").value = "INR";
    }
    if ($("plan-budget") && !$("plan-budget").dataset.userTouched) {
      $("plan-budget").value = isIntl ? "100000" : "15000";
    }
    if ($("step2-feasibility-panel")) $("step2-feasibility-panel").hidden = true;
    updateFxPreview();
  }

  function formatInr(amount) {
    return `₹${Number(Math.round(amount || 0)).toLocaleString("en-IN")}`;
  }

  function renderFeasibilityPanel(containerId, f) {
    const panel = $(containerId);
    if (!panel || !f) {
      if (panel) panel.hidden = true;
      return;
    }
    panel.hidden = false;
    panel.className = `panel-card feasibility-panel status-${f.outcome || "feasible"}`;

    const diff = Number(f.budget_difference_inr || 0);
    const diffLabel = diff >= 0 ? `+${formatInr(diff)} above minimum` : `-${formatInr(Math.abs(diff))} shortfall`;
    const localExtra =
      f.local_currency && f.local_currency !== "INR" && f.estimated_total_local
        ? `<small class="muted-dark">≈ ${escapeHtml(formatMoney(f.estimated_total_local, f.local_currency))} (${escapeHtml(f.local_currency)}) · FX ${f.exchange_rates_live ? "live" : "fallback"}</small>`
        : "";

    const rowsHtml = (f.expense_breakdown || [])
      .map((item) => {
        const badgeClass =
          item.source_type === "live"
            ? "slot-pill"
            : item.source_type === "not_applicable"
            ? "muted-dark"
            : "type-badge-sm";
        const srcText =
          item.source_type === "live"
            ? "LIVE"
            : item.source_type === "not_applicable"
            ? "N/A"
            : item.source_type === "calculated_buffer"
            ? "BUFFER"
            : "ESTIMATED RANGE";
        return `
          <tr>
            <td><strong>${escapeHtml(item.label)}</strong><br><small class="muted-dark">${escapeHtml(item.notes || "")}</small></td>
            <td><span class="${badgeClass}">${srcText}</span></td>
            <td>${item.applicable ? escapeHtml(formatInr(item.min_inr)) : "—"}</td>
            <td>${item.applicable ? escapeHtml(formatInr(item.estimated_inr)) : "—"}</td>
            <td>${item.applicable ? escapeHtml(formatInr(item.recommended_inr)) : "—"}</td>
          </tr>`;
      })
      .join("");

    const driversHtml =
      f.outcome === "not_feasible" && (f.main_shortfall_drivers || []).length
        ? `<p style="margin:8px 0 4px;"><strong>Primary shortfall drivers:</strong> ${f.main_shortfall_drivers
            .map((d) => `${escapeHtml(d.label)} (~${escapeHtml(formatInr(d.min_inr))} min)`)
            .join(" · ")}</p>`
        : "";

    const altHtml = (f.alternatives || []).length
      ? `
        <div class="feasibility-alt-box">
          <strong>Realistic Alternatives &amp; Consultant Guidance</strong>
          <ul style="margin:6px 0 8px 18px;padding:0;">
            ${f.alternatives.map((a) => `<li>${escapeHtml(a)}</li>`).join("")}
          </ul>
          <div style="display:flex;flex-wrap:wrap;gap:8px;">
            <button class="btn-orange-sm js-apply-min-budget" type="button" data-amt="${Number(f.minimum_realistic_budget_inr || 0)}">Use Min Budget (${escapeHtml(formatInr(f.minimum_realistic_budget_inr))})</button>
            <button class="btn-outline-sm js-apply-min-budget" type="button" data-amt="${Number(f.recommended_budget_inr || 0)}">Use Recommended (${escapeHtml(formatInr(f.recommended_budget_inr))})</button>
          </div>
        </div>`
      : "";

    const visaHtml = f.passport_and_visa
      ? `
        <div class="feasibility-visa-box">
          <strong>Passport &amp; Visa Advisory (${escapeHtml(f.passport_and_visa.destination_country)})</strong>
          <p style="margin:4px 0;">${escapeHtml(f.passport_and_visa.passport_requirement)}</p>
          <p style="margin:4px 0;">${escapeHtml(f.passport_and_visa.visa_advisory)}</p>
          <small class="muted-dark">${escapeHtml(f.passport_and_visa.entry_guarantee_disclaimer)}</small>
        </div>`
      : "";

    panel.innerHTML = `
      <div class="feasibility-head">
        <div>
          <span class="section-eyebrow">${escapeHtml(String(f.travel_category || "domestic").toUpperCase())} FEASIBILITY CHECK · ${escapeHtml(String(f.travel_style || "standard").toUpperCase())} STYLE</span>
          <h3 style="margin:4px 0;">${escapeHtml(f.headline)}</h3>
          <small class="muted-dark">${escapeHtml(f.origin || "")} → ${escapeHtml(f.destination || "")} (${Number(f.route_distance_km || 0).toFixed(0)} km est.) · ${f.days} day(s) / ${f.nights} night(s) · ${f.travellers} traveller(s)</small>
        </div>
        <span class="feasibility-status-badge status-${escapeHtml(f.outcome)}">${escapeHtml(f.status_label)}</span>
      </div>
      <div class="feasibility-kpis">
        <div class="feasibility-kpi-box"><span>Available Budget</span><strong>${escapeHtml(formatInr(f.available_budget_inr))}</strong></div>
        <div class="feasibility-kpi-box"><span>Minimum Estimated</span><strong>${escapeHtml(formatInr(f.minimum_realistic_budget_inr))}</strong></div>
        <div class="feasibility-kpi-box"><span>Recommended Budget</span><strong>${escapeHtml(formatInr(f.recommended_budget_inr))}</strong></div>
        <div class="feasibility-kpi-box"><span>Estimated Total Cost</span><strong>${escapeHtml(formatInr(f.estimated_total_cost_inr))}</strong>${localExtra}</div>
        <div class="feasibility-kpi-box"><span>Budget Difference</span><strong>${escapeHtml(diffLabel)}</strong><small class="muted-dark">Per person: ${escapeHtml(formatInr(f.per_person_cost_inr))} · Daily: ${escapeHtml(formatInr(f.daily_cost_inr))}</small></div>
      </div>
      ${driversHtml}
      ${visaHtml}
      ${altHtml}
      <details style="margin-top:10px;">
        <summary style="cursor:pointer;color:var(--gold-light);font-size:0.84rem;">View itemized expense breakdown &amp; price sources (Buffer: ${escapeHtml(formatInr(f.emergency_buffer_inr))})</summary>
        <div style="overflow-x:auto;">
          <table class="feasibility-table">
            <thead><tr><th>Expense Category</th><th>Source</th><th>Minimum</th><th>Estimated (${escapeHtml(f.travel_style)})</th><th>Recommended</th></tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
        </div>
        <p class="muted-dark" style="margin:8px 0 0;font-size:0.75rem;">${escapeHtml(f.limitation_notice || "")}</p>
      </details>
    `;

    panel.querySelectorAll(".js-apply-min-budget").forEach((btn) => {
      btn.addEventListener("click", () => {
        const amt = Number(btn.dataset.amt || 0);
        if (amt > 0 && $("plan-budget")) {
          $("plan-currency").value = "INR";
          $("plan-budget").value = String(amt);
          $("plan-budget").dataset.userTouched = "1";
          updateFxPreview();
          showToast(`Updated trip budget to ₹${amt.toLocaleString("en-IN")}. Click Validate & Generate Trip!`);
        }
      });
    });
  }

  function syncCompanionPills(value) {
    const val = (value || "").toLowerCase();
    document.querySelectorAll(".companion-pill[data-companion]").forEach((pill) => {
      pill.classList.toggle("is-active", pill.dataset.companion === val);
    });
  }

  function startNewTrip() {
    state.activeGuide = null;
    state.voiceTripDraft = {};
    state.placeQuery = "";
    state.selectedGeo = null;
    if ($("place-blank-input")) $("place-blank-input").value = "";
    if ($("plan-companions")) $("plan-companions").value = "";
    syncCompanionPills("");
    $("page-guide")?.classList.remove("voice-home");
    if ($("voice-manual-toggle")) $("voice-manual-toggle").textContent = "Voice focus mode";
    setPage("guide");
    setGuideStep("place");
  }

  async function refreshVoiceAvailability() {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    const button = $("main-voice-btn");
    const label = button?.querySelector(".main-voice-label");
    const fb = $("voice-fallback-form");
    if (!window.isSecureContext) {
      state.voiceAvailable = false;
      const msg = "Microphone requires HTTPS or localhost. Type a travel command below to use the voice assistant.";
      setVoiceStatus(msg);
      if (fb) fb.hidden = false;
      return;
    }
    if (!SpeechRecognition) {
      state.voiceAvailable = false;
      const msg = "Browser Speech Recognition is not supported here (use Chrome, Edge, or Android Chrome), or type a command below.";
      setVoiceStatus(msg);
      if (fb) fb.hidden = false;
      if (label) label.textContent = "Voice Console";
      return;
    }
    state.voiceAvailable = true;
    state.voiceUnavailableMessage = "";
    if (button) button.removeAttribute("title");
    if (label && !state.voiceSessionActive) label.textContent = "Voice Assistant";
    setVoiceStatus("Voice Assistant ready — tap the microphone and speak naturally.");
    setVoiceUiState("ready");
    refreshVoiceCapabilitiesUI();
  }

  async function refreshHealth() {
    loadVoicePrefs();
    populateVoiceLanguageCatalog();
    if (window.speechSynthesis && typeof window.speechSynthesis.addEventListener === "function") {
      if (!refreshHealth._voicesBound) {
        window.speechSynthesis.addEventListener("voiceschanged", refreshVoiceCapabilitiesUI);
        refreshHealth._voicesBound = true;
      }
    }
    const badge = $("db-health-pill");
    try {
      const h = await API.health();
      if (badge) {
        const connected = h.database === "connected";
        badge.textContent = connected ? "Atlas Live" : "Atlas Offline";
        badge.className = `status-pill ${connected ? "is-online" : "is-warn"}`;
      }
    } catch (_err) {
      if (badge) {
        badge.textContent = "API Offline";
        badge.className = "status-pill is-warn";
      }
    }
    refreshVoiceAvailability();
  }

  /* ==================== RENDERING AI TOURIST GUIDE ==================== */
  function renderBudgetStrip(breakdown) {
    const el = $("guide-budget-strip");
    if (!el || !breakdown) return;
    const baseCurr = (breakdown.currency || "USD").toUpperCase();
    const dispCurr = (state.displayCurrency || baseCurr).toUpperCase();

    const tot = convertCurrency(breakdown.total_budget, baseCurr, dispCurr);
    const stay = convertCurrency(breakdown.nightly_stay_budget, baseCurr, dispCurr);
    const food = convertCurrency(breakdown.daily_food_budget, baseCurr, dispCurr);
    const act = convertCurrency(breakdown.daily_activity_budget, baseCurr, dispCurr);

    el.innerHTML = `
      <div class="budget-pill"><span>Total Budget (${escapeHtml(dispCurr)})</span><strong data-kpi="tot">${escapeHtml(formatMoney(tot, dispCurr))}</strong></div>
      <div class="budget-pill"><span>Duration</span><strong data-kpi="days">${breakdown.days} Days</strong></div>
      <div class="budget-pill"><span>Stay Target</span><strong data-kpi="stay">${escapeHtml(formatMoney(stay, dispCurr))}/night</strong></div>
      <div class="budget-pill"><span>Food Target</span><strong data-kpi="food">${escapeHtml(formatMoney(food, dispCurr))}/day</strong></div>
      <div class="budget-pill"><span>Sights & Local</span><strong data-kpi="act">${escapeHtml(formatMoney(act, dispCurr))}/day</strong></div>
    `;
    animateCounter(el.querySelector('[data-kpi="tot"]'), tot, (v) => formatMoney(v, dispCurr));
    animateCounter(el.querySelector('[data-kpi="days"]'), breakdown.days, (v) => `${Math.max(1, Math.round(v))} Days`);
    animateCounter(el.querySelector('[data-kpi="stay"]'), stay, (v) => `${formatMoney(v, dispCurr)}/night`);
    animateCounter(el.querySelector('[data-kpi="food"]'), food, (v) => `${formatMoney(v, dispCurr)}/day`);
    animateCounter(el.querySelector('[data-kpi="act"]'), act, (v) => `${formatMoney(v, dispCurr)}/day`);
  }

  function renderWeatherStrip(forecast, advice) {
    const strip = $("guide-weather-strip");
    if (!strip) return;
    const days = forecast?.days || [];
    const hasCurrent = forecast?.current_temp_c !== null && forecast?.current_temp_c !== undefined;

    const currentHtml = hasCurrent
      ? `
      <div class="wx-live-now">
        <div class="wx-now-badge">LIVE RIGHT NOW</div>
        <div class="wx-now-temp">${Number(forecast.current_temp_c).toFixed(1)}°C</div>
        <div class="wx-now-meta">
          <strong>${escapeHtml(forecast.current_summary || "Live conditions")}</strong> ·
          Feels like ${forecast.current_apparent_c ?? "--"}°C ·
          Humidity ${forecast.current_humidity ?? "--"}% ·
          Wind ${forecast.current_wind_kmh ?? "--"} km/h
        </div>
      </div>`
      : "";

    if (days.length === 0 && !hasCurrent) {
      strip.innerHTML = `
        <div class="weather-strip-head">
          <strong>Weather & Packing Guide</strong>
          <span class="provider-chip">Open-Meteo</span>
        </div>
        <div class="muted-note">${escapeHtml(advice || "Pack comfortable layers for your trip.")}</div>
      `;
      return;
    }

    const cards = days
      .slice(0, 6)
      .map(
        (d) => `
        <div class="weather-mini-card">
          <div class="wx-date">${escapeHtml(d.date)}</div>
          <div class="wx-cond">${escapeHtml(d.weather_summary)}</div>
          <div class="wx-temp">
            <span class="wx-max">${d.temp_max_c ?? "--"}°</span> /
            <span class="wx-min">${d.temp_min_c ?? "--"}°C</span>
          </div>
          <div class="wx-rain">Rain: ${d.precipitation_probability_max ?? 0}%${d.uv_index_max ? ` · UV ${Number(d.uv_index_max).toFixed(0)}` : ""}</div>
          ${d.sunrise ? `<div class="wx-sun">☀ ${escapeHtml(d.sunrise)} · ☾ ${escapeHtml(d.sunset || "")}</div>` : ""}
        </div>`
      )
      .join("");

    strip.innerHTML = `
      <div class="weather-strip-head">
        <strong>Precise Live Weather · ${escapeHtml(forecast.location || "")}</strong>
        <span class="provider-chip">${escapeHtml(forecast.timezone || "open_meteo")}</span>
      </div>
      ${currentHtml}
      <div class="weather-mini-grid">${cards}</div>
      ${advice ? `<div class="wx-advice-note">${escapeHtml(advice)}</div>` : ""}
      ${forecast.note ? `<div class="muted-note">${escapeHtml(forecast.note)}</div>` : ""}
    `;
  }

  function renderBudgetOptimizer(breakdown) {
    const el = $("guide-budget-optimizer");
    if (!el || !breakdown || !breakdown.categories) {
      if (el) el.hidden = true;
      return;
    }
    el.hidden = false;
    const baseCurr = (breakdown.currency || "USD").toUpperCase();
    const dispCurr = (state.displayCurrency || baseCurr).toUpperCase();
    const fmt = (amt) => formatMoney(convertCurrency(amt || 0, baseCurr, dispCurr), dispCurr);

    const alertsHtml = (breakdown.alerts || []).length
      ? `<div class="budget-alerts-stack">${breakdown.alerts.map((a) => `<div class="budget-alert-item ${a.level === "critical" ? "is-critical" : ""}">${escapeHtml(a.message)}</div>`).join("")}</div>`
      : "";

    const catsHtml = (breakdown.categories || [])
      .map((c) => {
        const barPct = Math.min(100, Math.max(0, Number(c.percent_used || 0)));
        const cls = c.status === "over_budget" ? "is-over" : (c.status === "near_limit" ? "is-near" : "");
        return `
        <div class="budget-cat-row">
          <div class="budget-cat-top">
            <span>${escapeHtml(c.label)} (${c.share_pct}%)</span>
            <strong>${escapeHtml(fmt(c.estimated))} est.</strong>
          </div>
          <div class="budget-bar-track"><div class="budget-bar-fill ${cls}" style="width: ${barPct}%;"></div></div>
          <div class="budget-cat-sub">
            <span>Spent: ${escapeHtml(fmt(c.actual))}</span>
            <span>Left: ${escapeHtml(fmt(c.remaining))}</span>
          </div>
        </div>`;
      })
      .join("");

    const expensesHtml = (breakdown.expenses || []).length
      ? `<div class="budget-expense-list">${breakdown.expenses
          .map(
            (e) => `
          <div class="budget-expense-item">
            <div><strong>${escapeHtml(e.title)}</strong> · <span class="muted-dark">${escapeHtml(e.category)} · Day ${e.day_number} · Paid by ${escapeHtml(e.paid_by || "Organizer")}</span></div>
            <div style="display:flex;align-items:center;gap:8px;">
              <strong>${escapeHtml(fmt(e.amount))}</strong>
              <button class="btn-outline-sm js-del-expense" type="button" data-expense-id="${escapeHtml(e.expense_id)}">✕</button>
            </div>
          </div>`
          )
          .join("")}</div>`
      : `<p class="muted-dark" style="font-size:0.83rem;margin:6px 0;">No actual expenses logged yet. Log receipts below to track estimated vs actual spending.</p>`;

    const tipsHtml = (breakdown.optimization_suggestions || [])
      .map((s) => `<li>${escapeHtml(s)}</li>`)
      .join("");

    const trip = state.activeGuide?.trip;
    el.innerHTML = `
      <div class="budget-opt-head">
        <div>
          <span class="section-eyebrow">SMART BUDGET OPTIMIZER · 7 CATEGORIES</span>
          <h3 style="margin:2px 0;">Estimated vs Actual &amp; Group Split</h3>
          <p class="budget-opt-disclaimer">${escapeHtml(breakdown.estimate_disclaimer || "Estimated planning targets only, not confirmed live prices.")}</p>
        </div>
        <button id="budget-reduce-20-btn" class="btn-outline-sm" type="button">📉 Reduce Budget by 20%</button>
      </div>
      ${alertsHtml}
      <div class="budget-summary-stats">
        <div class="budget-stat-box"><span>Total Estimated Target</span><strong>${escapeHtml(fmt(breakdown.total_budget))}</strong></div>
        <div class="budget-stat-box"><span>Actual Logged Spend</span><strong>${escapeHtml(fmt(breakdown.total_actual))}</strong></div>
        <div class="budget-stat-box"><span>Remaining Headroom</span><strong>${escapeHtml(fmt(breakdown.total_remaining))}</strong></div>
        <div class="budget-stat-box"><span>Per Traveler (${breakdown.travellers || 1})</span><strong>${escapeHtml(fmt(breakdown.per_person_budget))} est.</strong></div>
      </div>
      <div class="budget-cats-grid">${catsHtml}</div>
      ${
        trip?.trip_id
          ? `<form id="budget-expense-form" class="budget-expense-form">
              <select id="exp-category" aria-label="Expense category">
                <option value="hotels">Hotels</option>
                <option value="flights">Flights</option>
                <option value="food" selected>Food</option>
                <option value="transportation">Transportation</option>
                <option value="activities">Activities</option>
                <option value="shopping">Shopping</option>
                <option value="emergency">Emergency</option>
              </select>
              <input id="exp-title" type="text" placeholder="Expense title (e.g., Local lunch)" required />
              <input id="exp-amount" type="number" min="1" step="0.01" placeholder="Amount (${escapeHtml(baseCurr)})" required />
              <input id="exp-day" type="number" min="1" max="${breakdown.days || 14}" value="1" aria-label="Day number" />
              <input id="exp-payer" type="text" value="${escapeHtml(state.user?.name || "Organizer")}" placeholder="Paid by" />
              <button class="btn-orange-sm" type="submit">+ Log</button>
            </form>`
          : ""
      }
      ${expensesHtml}
      ${tipsHtml ? `<ul class="budget-tips-list">${tipsHtml}</ul>` : ""}
    `;
  }

  function renderTransportRecs(recs) {
    const el = $("guide-transport-recs");
    if (!el) return;
    if (!recs || (!recs.origin_airport && !recs.destination_airport && !(recs.local_transit || []).length)) {
      el.hidden = true;
      return;
    }
    el.hidden = false;
    const orig = recs.origin_airport;
    const dest = recs.destination_airport;
    const transitList = (recs.local_transit || []).slice(0, 3).map((t) => escapeHtml(t)).join(" · ");
    el.innerHTML = `
      <span class="section-eyebrow">TRANSPORTATION RECOMMENDATIONS</span>
      <div class="transport-recs-grid">
        ${orig ? `<div class="transport-rec-box"><strong>Origin Hub: ${escapeHtml(orig.iata)}</strong><br><span class="muted-dark">${escapeHtml(orig.name)} (${escapeHtml(orig.city)})</span></div>` : ""}
        ${dest ? `<div class="transport-rec-box"><strong>Destination Hub: ${escapeHtml(dest.iata)}</strong><br><span class="muted-dark">${escapeHtml(dest.name)}</span>${recs.airport_note ? `<br><small class="muted-dark">${escapeHtml(recs.airport_note)}</small>` : ""}</div>` : ""}
        <div class="transport-rec-box"><strong>Getting Around</strong><br><span class="muted-dark">${transitList || `Preferred mode: ${escapeHtml(recs.preferred_mode || "flexible")}. Use Fare Search tab to check live provider availability.`}</span></div>
      </div>
    `;
  }

  const DAY_NATURE_PLATES = [
    "/static/assets/hero-travel.jpg",
    "/static/assets/dest-munnar.jpg",
    "/static/assets/dest-goa.jpg",
    "/static/assets/dest-jaipur.jpg",
    "/static/assets/dest-tokyo.jpg",
  ];

  function pickDestinationPhoto(destLabel, idx = 0) {
    const lower = String(destLabel || "").toLowerCase();
    if (lower.includes("goa") || lower.includes("beach") || lower.includes("coast")) {
      return idx % 2 === 0 ? "/static/assets/dest-goa.jpg" : "/static/assets/hero-travel.jpg";
    }
    if (lower.includes("munnar") || lower.includes("kerala") || lower.includes("coorg") || lower.includes("forest")) {
      return idx % 2 === 0 ? "/static/assets/dest-munnar.jpg" : "/static/assets/hero-travel.jpg";
    }
    if (lower.includes("jaipur") || lower.includes("udaipur") || lower.includes("mysore")) {
      return idx % 2 === 0 ? "/static/assets/dest-jaipur.jpg" : "/static/assets/dest-munnar.jpg";
    }
    if (lower.includes("tokyo") || lower.includes("japan")) {
      return idx % 2 === 0 ? "/static/assets/dest-tokyo.jpg" : "/static/assets/hero-travel.jpg";
    }
    return DAY_NATURE_PLATES[idx % DAY_NATURE_PLATES.length];
  }

  function renderDaysGuide(daysGuide, fallbackDest) {
    const container = $("guide-days-container");
    if (!container) return;
    container.classList.remove("is-drawn");
    if (!daysGuide || daysGuide.length === 0) {
      container.innerHTML = `<div class="empty-card">No day-by-day stops generated yet. Ask your AI Tourist Guide on the right to suggest places!</div>`;
      return;
    }

    const pinSvg = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7zm0 9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z"/></svg>`;
    const chevronSvg = `<svg class="day-chevron" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true"><path fill-rule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clip-rule="evenodd"/></svg>`;

    const daysHtml = daysGuide
      .map((day, dayIdx) => {
        const collapseId = `day-stops-panel-${dayIdx}`;
        const stopsHtml = (day.stops || [])
          .map((s, stopIdx) => {
            const slotLabel = escapeHtml((s.time_slot || "flexible").toUpperCase());
            const typeLabel = escapeHtml((s.item_type || "place").toUpperCase());
            const mapUrl = mapsLink(s.latitude, s.longitude, `${s.title} ${s.address || fallbackDest}`);
            const reviewsUrl = mapsSearchLink(`${s.title} ${s.address || fallbackDest}`);
            const ratingLine = s.rating ? `<p class="card-rating">★ ${Number(s.rating).toFixed(1)}${s.review_count ? ` · ${Number(s.review_count).toLocaleString()} reviews` : ""}</p>` : "";
            const baseCurr = (s.cost_currency || state.activeGuide?.budget_breakdown?.currency || "USD").toUpperCase();
            const dispCurr = (state.displayCurrency || baseCurr).toUpperCase();
            const estBadge = s.estimated_cost
              ? `<span class="stop-cost-chip">~${escapeHtml(formatMoney(convertCurrency(s.estimated_cost, baseCurr, dispCurr), dispCurr))} ${escapeHtml(s.price_source === "live_provider" ? "live" : "est.")}</span>`
              : "";
            const transitLine = s.transit_from_prev && s.transit_from_prev.distance_km
              ? `<div class="stop-transit-chip">🧭 ${escapeHtml(String(s.transit_from_prev.distance_km))} km via ${escapeHtml(s.transit_from_prev.mode || "local")} (~${escapeHtml(String(s.transit_from_prev.estimated_minutes || s.transit_from_prev.travel_minutes || 0))} min${s.transit_from_prev.estimated_cost_inr ? ` · ~₹${Number(s.transit_from_prev.estimated_cost_inr).toLocaleString("en-IN")}` : ""})</div>`
              : "";
            return `
            <div class="guide-stop-card" style="--stop-idx: ${stopIdx};">
              <div class="guide-stop-slot">
                <span class="slot-pill">${slotLabel}</span>
                <span class="type-badge-sm">${typeLabel}</span>
                <span class="stop-map-pin" title="Mapped stop">${pinSvg}</span>
              </div>
              <div class="guide-stop-body">
                ${transitLine}
                <div class="stop-schedule-line">
                  ${s.schedule_window ? `<span>🕒 ${escapeHtml(s.schedule_window)}</span>` : ""}
                  ${estBadge}
                </div>
                <h4>${escapeHtml(s.title)}</h4>
                ${ratingLine}
                <p class="guide-tip-text">${escapeHtml(s.guide_tip)}</p>
                ${s.selection_reason ? `<p class="stop-rationale-line">Why selected: ${escapeHtml(s.selection_reason)}${s.price_source ? ` · Source: ${escapeHtml(s.price_source)}` : ""}</p>` : ""}
                ${s.address ? `<p class="card-address">${escapeHtml(s.address)}</p>` : ""}
                <div class="guide-stop-links">
                  <a class="btn-outline-sm" href="${reviewsUrl}" target="_blank" rel="noopener">Reviews</a>
                  <a class="btn-outline-sm" href="${mapUrl}" target="_blank" rel="noopener">Directions ↗</a>
                  ${s.booking_url ? `<a class="btn-outline-sm" href="${escapeHtml(s.booking_url)}" target="_blank" rel="noopener">Book ↗</a>` : ""}
                  ${s.wikipedia_url ? `<a class="btn-outline-sm" href="${escapeHtml(s.wikipedia_url)}" target="_blank" rel="noopener">Wikipedia</a>` : ""}
                </div>
              </div>
            </div>`;
          })
          .join("");

        const dayStopWithPhoto = (day.stops || []).find((st) => st && st.image_url);
        const dayPhotoSrc = dayStopWithPhoto?.image_url || pickDestinationPhoto(fallbackDest || day.headline, dayIdx);

        return `
        <div class="day-guide-card" style="--day-idx: ${dayIdx};">
          <span class="day-timeline-node" aria-hidden="true"></span>
          <div class="day-photo-banner">
            <img src="${escapeHtml(dayPhotoSrc)}" alt="${escapeHtml(day.headline || `Day ${day.day_number}`)}" loading="lazy" decoding="async" />
            <div class="day-photo-scrim" aria-hidden="true"></div>
            <span class="day-photo-caption">CHAPTER ${String(day.day_number || dayIdx + 1).padStart(2, "0")} · ${escapeHtml((fallbackDest || day.headline || "ITINERARY").toUpperCase())}</span>
          </div>
          <div class="day-guide-head">
            <div>
              <h3>${escapeHtml(day.headline || `Day ${day.day_number}`)}</h3>
              <span class="day-date-sub">${escapeHtml(day.date || "")}</span>
            </div>
            <div class="day-head-right">
              ${day.weather_summary ? `<span class="day-wx-badge">${escapeHtml(day.weather_summary)}</span>` : ""}
              <button class="day-collapse-btn" type="button" aria-expanded="true" aria-controls="${collapseId}">
                <span>Day details</span>${chevronSvg}
              </button>
            </div>
          </div>
          <div id="${collapseId}" class="day-stops-collapse">
            <div class="day-stops-inner">
              <div class="day-stops-stack">${stopsHtml}</div>
              ${
                state.activeGuide?.trip?.trip_id
                  ? `<div class="day-regen-bar">
                      <input class="day-regen-input" type="text" data-day="${day.day_number}" placeholder="Customize Day ${day.day_number} (e.g., waterfalls, cafes, temples)..." />
                      <button class="btn-outline-sm js-regen-day-btn" type="button" data-day="${day.day_number}">↻ Regenerate Day ${day.day_number}</button>
                    </div>`
                  : ""
              }
            </div>
          </div>
        </div>`;
      })
      .join("");

    container.innerHTML = `<div class="timeline-track" aria-hidden="true"><div class="timeline-progress-line"></div></div>${daysHtml}`;
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        container.classList.add("is-drawn");
      });
    });
  }

  function renderGuideHotels(hotels, dest) {
    const grid = $("guide-hotels-grid");
    if (!grid) return;
    if (!hotels || hotels.length === 0) {
      grid.innerHTML = `<div class="empty-card">No live stays returned for this query — ask the AI Guide for alternative stay options!</div>`;
      return;
    }
    const favs = getFavoritesSet();
    grid.innerHTML = hotels
      .slice(0, 6)
      .map((h) => {
        const favId = `stay-${h.hotel_id || h.name}`;
        const isFav = favs.has(favId);
        const ratingBadge = h.rating
          ? `<span class="rating-pill">★ ${Number(h.rating).toFixed(1)}</span>`
          : `<span class="rating-pill is-neutral">Live Venue</span>`;
        const dispCurr = (state.displayCurrency || "USD").toUpperCase();
        let priceHtml = `<div class="price-tag is-unpriced">Check rates via map</div>`;
        if (h.price_per_night) {
          const converted = convertCurrency(h.price_per_night, h.currency || "USD", dispCurr);
          priceHtml = `<div class="price-tag">${escapeHtml(formatMoney(converted, dispCurr))}<span>/night</span></div>`;
        }
        const amenities = (h.amenities || [])
          .slice(0, 3)
          .map((a) => `<span class="amenity-chip">${escapeHtml(a)}</span>`)
          .join("");
        return `
        <article class="listing-card">
          <div class="card-banner card-banner-hotel">
            <span class="type-badge">${escapeHtml((h.hotel_type || "stay").toUpperCase())}</span>
            ${ratingBadge}
          </div>
          <button class="heart-fav-btn ${isFav ? "is-favorited" : ""}" type="button" data-fav-id="${escapeHtml(favId)}" aria-label="Save ${escapeHtml(h.name)} to favorites" aria-pressed="${isFav}">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"/></svg>
          </button>
          <div class="card-body">
            <h3>${escapeHtml(h.name)}</h3>
            <p class="card-address">${escapeHtml(h.address || h.location || dest)}</p>
            <div class="chip-row">${amenities || `<span class="amenity-chip">${escapeHtml(h.source || "live")}</span>`}</div>
            <div class="card-footer">
              ${priceHtml}
              <a class="btn-outline-sm" href="${mapsSearchLink(`${h.name} ${dest}`)}" target="_blank" rel="noopener">Reviews</a>
              <a class="btn-orange-sm" href="${mapsLink(h.latitude, h.longitude, `${h.name} ${dest}`)}" target="_blank" rel="noopener">View on Map</a>
            </div>
          </div>
        </article>`;
      })
      .join("");
  }

  function appendChatMessage(role, text, cards) {
    state.chatHistory.push({ role, text, cards });
    renderChatMessages();
    if (role === "guide" && state.voiceRepliesUserEnabled) {
      speakGuideReply(text);
    }
  }

  function renderChatMessages() {
    const box = $("chat-messages");
    if (!box) return;
    const avatarUrl = getChatAvatarUrl();
    applyChatCharacterAvatar();

    if (!state.chatHistory.length) {
      box.innerHTML = `
        <div id="chat-empty-state" class="chat-empty-state">
          <div class="chat-empty-avatar-ring">
            <img class="chat-empty-avatar" src="${escapeHtml(avatarUrl)}" alt="Laya travel companion" width="84" height="84" />
          </div>
          <h4>Ask your Laya companion</h4>
          <p class="muted-dark">Want to swap a day, discover quieter trails, or adjust your budget? Start a conversation below.</p>
        </div>
      `;
      return;
    }

    box.innerHTML = state.chatHistory
      .map((m) => {
        const isUser = m.role === "user";
        let extraHtml = "";
        if (!isUser && m.cards) {
          const allLinks = [
            ...(m.cards.places || []).slice(0, 3).map((p) => ({
              label: `📍 ${p.name}`,
              url: mapsLink(p.latitude, p.longitude, `${p.name} ${p.location}`),
            })),
            ...(m.cards.restaurants || []).slice(0, 3).map((r) => ({
              label: `🍽 ${r.name}`,
              url: mapsLink(r.latitude, r.longitude, `${r.name} ${r.location}`),
            })),
            ...(m.cards.hotels || []).slice(0, 2).map((h) => ({
              label: `🏨 ${h.name}`,
              url: mapsLink(h.latitude, h.longitude, `${h.name} ${h.location}`),
            })),
          ];
          if (allLinks.length > 0) {
            extraHtml = `<div class="chat-venue-chips">${allLinks
              .map(
                (lk) =>
                  `<a class="chat-venue-chip" href="${lk.url}" target="_blank" rel="noopener">${escapeHtml(lk.label)}</a>`
              )
              .join("")}</div>`;
          }
        }
        if (isUser) {
          return `
          <div class="chat-bubble is-user">
            <div class="chat-role">You</div>
            <div class="chat-text">${formatGuideMarkdown(m.text)}</div>
          </div>`;
        }
        return `
        <div class="chat-msg-row">
          <img class="chat-msg-avatar" src="${escapeHtml(avatarUrl)}" alt="Laya travel companion" width="34" height="34" />
          <div class="chat-bubble is-guide">
            <div class="chat-role">Laya</div>
            <div class="chat-text">${formatGuideMarkdown(m.text)}</div>
            ${extraHtml}
          </div>
        </div>`;
      })
      .join("");
    box.scrollTop = box.scrollHeight;
  }

  function renderSuggestions(prompts) {
    const box = $("chat-suggestions");
    if (!box) return;
    box.innerHTML = (prompts || [])
      .map(
        (p) =>
          `<button class="suggestion-chip" type="button" data-prompt="${escapeHtml(p)}">${escapeHtml(p)}</button>`
      )
      .join("");
  }

  async function loadAndRenderHiddenGems(destination, opts = {}) {
    const panel = $("guide-hidden-gems-panel");
    if (!panel || !destination) return;
    panel.hidden = false;
    const activeCat = opts.category || "all";
    panel.innerHTML = `<div class="loading-card">Discovering hidden gems, quiet viewpoints &amp; local cafes in ${escapeHtml(destination)}...</div>`;
    try {
      const res = await API.getHiddenGems({
        location: destination,
        category: activeCat === "all" ? "" : activeCat,
        lat: opts.lat ?? null,
        lon: opts.lon ?? null,
        limit: 8,
      });
      state.activeHiddenGems = res.gems || [];
      renderHiddenGemsCards(destination, res, activeCat);
      if (state.activeGuide) {
        window.LayaTravelMap3D?.render(
          $("guide-3d-map-panel"),
          state.activeGuide.map_waypoints || [],
          state.activeHiddenGems,
          state.activeGuide.short_destination || destination,
          state.activeGuide
        );
      }
    } catch (err) {
      panel.innerHTML = `<div class="empty-card">${escapeHtml(err.message || "Could not load hidden gems right now.")}</div>`;
    }
  }

  function renderHiddenGemsCards(destination, payload, activeCat = "all") {
    const panel = $("guide-hidden-gems-panel");
    if (!panel) return;
    const gems = payload?.gems || [];
    const cats = [{ key: "all", label: "All Hidden Gems" }, ...(payload?.available_categories || [])];
    panel.hidden = false;
    const filtersHtml = cats
      .map(
        (c) => `<button class="pref-pill ${activeCat === c.key ? "is-active" : ""} js-gem-cat" type="button" data-cat="${escapeHtml(c.key)}" data-dest="${escapeHtml(destination)}">${escapeHtml(c.label)}</button>`
      )
      .join("");
    const cardsHtml = gems.length
      ? `<div class="gems-grid">${gems
          .map(
            (g) => `
          <article class="gem-card">
            <img class="gem-card-img" src="${escapeHtml(g.image_url || "/static/assets/dest-munnar.jpg")}" alt="${escapeHtml(g.name)}" loading="lazy" />
            <div class="gem-card-body">
              <div class="gem-meta-row">
                <span>${escapeHtml(g.category_label || g.category)}</span>
                <span>🕒 ${escapeHtml(g.visit_time || "1–2 hrs")}</span>
                ${g.distance_km != null ? `<span>📍 ${escapeHtml(g.distance_km)} km</span>` : ""}
              </div>
              <h4>${escapeHtml(g.name)}</h4>
              <p class="muted-dark" style="font-size:0.82rem;margin:0;">${escapeHtml(g.description || "")}</p>
              <div class="guide-stop-links" style="margin-top:auto;padding-top:6px;">
                <a class="btn-outline-sm" href="${escapeHtml(g.map_url || "#")}" target="_blank" rel="noopener">Open Map ↗</a>
              </div>
            </div>
          </article>`
          )
          .join("")}</div>`
      : `<div class="empty-card">No hidden gems matched this filter in ${escapeHtml(destination)}. Try "All Hidden Gems".</div>`;

    panel.innerHTML = `
      <div class="gems-head">
        <div>
          <span class="section-eyebrow">AI HIDDEN GEMS FINDER</span>
          <h3 style="margin:2px 0;">Lesser-Known Spots in ${escapeHtml(destination)}</h3>
        </div>
        <button class="btn-outline-sm js-gem-cat" type="button" data-cat="${escapeHtml(activeCat)}" data-dest="${escapeHtml(destination)}">↻ Refresh Gems</button>
      </div>
      <div class="gems-filter-row">${filtersHtml}</div>
      ${cardsHtml}
    `;
  }

  async function loadAndRenderIntelligence(containerId, location, opts = {}) {
    const el = $(containerId);
    if (!el || !location) return;
    el.hidden = false;
    el.innerHTML = `<div class="loading-card">Fetching live weather, AQI, local time, sun times &amp; FX for ${escapeHtml(location)}...</div>`;
    try {
      const res = await API.getIntelligence({
        location,
        currency: opts.currency || state.displayCurrency || "INR",
        start_date: opts.start_date || null,
        end_date: opts.end_date || null,
        carrier_code: opts.carrier_code || null,
        flight_number: opts.flight_number || null,
        flight_date: opts.flight_date || null,
      });
      const cards = res.cards || {};
      const wx = cards.weather || {};
      const wxNow = wx.data || {};
      const aqi = cards.air_quality || {};
      const lt = cards.local_time || {};
      const sun = cards.sunrise_sunset || {};
      const fx = cards.currency || {};
      const fs = cards.flight_status || {};
      const adv = cards.travel_advisories || {};

      const badge = (ok, okLabel = "LIVE", downLabel = "UNAVAILABLE") =>
        `<span class="intel-status-badge ${ok ? "is-live" : "is-down"}">${ok ? okLabel : downLabel}</span>`;
      const fmtTs = (ts) => (ts ? new Date(ts).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "--");

      const baseCurr = (fx.base || "INR").toUpperCase();
      const usdRate = fx.rates?.USD ?? "--";
      const eurRate = fx.rates?.EUR ?? "--";

      el.innerHTML = `
        <div class="gems-head">
          <div>
            <span class="section-eyebrow">LIVE TRAVEL INTELLIGENCE · ${escapeHtml(res.resolved_location || location)}</span>
            <h3 style="margin:2px 0;">Real-Time Operational Dashboard</h3>
          </div>
          <small class="muted-dark">Snapshot ${escapeHtml(fmtTs(res.generated_at))}</small>
        </div>
        <div class="intel-cards-grid">
          <div class="intel-card">
            <div class="intel-card-head"><h4>🌦 Weather</h4>${badge(wx.available)}</div>
            <div class="intel-metric">${wx.available && wxNow.current_temp_c != null ? `${Number(wxNow.current_temp_c).toFixed(1)}°C` : "Unavailable"}</div>
            <p class="muted-dark" style="margin:0;font-size:0.82rem;">${wx.available ? `${escapeHtml(wxNow.current_summary || "Forecast")} · Wind ${wxNow.current_wind_kmh ?? "--"} km/h` : escapeHtml(wx.reason || "Live weather unavailable.")}</p>
            <span class="intel-timestamp">Updated ${escapeHtml(fmtTs(wx.fetched_at))} · Open-Meteo</span>
          </div>
          <div class="intel-card">
            <div class="intel-card-head"><h4>🍃 Air Quality</h4>${badge(aqi.available)}</div>
            <div class="intel-metric">${aqi.available && aqi.us_aqi != null ? `AQI ${Math.round(aqi.us_aqi)}` : "Unavailable"}</div>
            <p class="muted-dark" style="margin:0;font-size:0.82rem;">${aqi.available ? `${escapeHtml(aqi.rating)} · PM2.5: ${aqi.pm2_5 ?? "--"} µg/m³` : escapeHtml(aqi.reason || "Live AQI unavailable.")}</p>
            <span class="intel-timestamp">Updated ${escapeHtml(fmtTs(aqi.fetched_at))} · Open-Meteo AQI</span>
          </div>
          <div class="intel-card">
            <div class="intel-card-head"><h4>🕒 Local Time</h4>${badge(lt.available)}</div>
            <div class="intel-metric">${lt.available ? escapeHtml((lt.local_time || "").slice(11)) : "Unavailable"}</div>
            <p class="muted-dark" style="margin:0;font-size:0.82rem;">${lt.available ? `${escapeHtml(lt.timezone)} (UTC${escapeHtml(lt.utc_offset || "")})` : escapeHtml(lt.reason || "Timezone unavailable.")}</p>
            <span class="intel-timestamp">Updated ${escapeHtml(fmtTs(lt.fetched_at))}</span>
          </div>
          <div class="intel-card">
            <div class="intel-card-head"><h4>🌅 Sunrise &amp; Sunset</h4>${badge(sun.available)}</div>
            <div class="intel-metric">${sun.available ? `${escapeHtml(sun.sunrise || "--")} / ${escapeHtml(sun.sunset || "--")}` : "Unavailable"}</div>
            <p class="muted-dark" style="margin:0;font-size:0.82rem;">Date: ${escapeHtml(sun.date || "")}</p>
            <span class="intel-timestamp">Updated ${escapeHtml(fmtTs(sun.fetched_at))}</span>
          </div>
          <div class="intel-card">
            <div class="intel-card-head"><h4>💱 Exchange Rates (${escapeHtml(baseCurr)})</h4>${badge(fx.available, "LIVE", "FALLBACK")}</div>
            <div class="intel-metric">1 ${escapeHtml(baseCurr)} ≈ ${usdRate} USD</div>
            <p class="muted-dark" style="margin:0;font-size:0.82rem;">EUR: ${eurRate} · Source: ${escapeHtml(fx.source || "offline")}</p>
            <span class="intel-timestamp">Updated ${escapeHtml(fmtTs(fx.fetched_at))}</span>
          </div>
          <div class="intel-card">
            <div class="intel-card-head"><h4>🛫 Flight Status</h4>${badge(fs.available, "LIVE", "UNAVAILABLE")}</div>
            <div class="intel-metric" style="font-size:1.0rem;">${fs.available ? `${escapeHtml(fs.carrier_code)} ${escapeHtml(fs.flight_number)}` : "Not Retrieved"}</div>
            <p class="muted-dark" style="margin:0;font-size:0.82rem;">${escapeHtml(fs.reason || (fs.flights?.length ? `${fs.flights.length} schedule match(es) found.` : "Live schedule loaded."))}</p>
            <span class="intel-timestamp">Checked ${escapeHtml(fmtTs(fs.fetched_at))}</span>
          </div>
        </div>
        <div class="fx-converter-bar" data-fx-base="${escapeHtml(baseCurr)}">
          <strong>Quick Currency Converter:</strong>
          <input class="js-fx-amount" type="number" min="1" value="1000" style="width:110px;" aria-label="Amount to convert" />
          <select class="js-fx-from" aria-label="From currency">
            ${["INR", "USD", "EUR", "GBP", "JPY", "AED", "AUD", "CAD", "SGD", "THB", "CHF", "KRW"].map((c) => `<option value="${c}" ${c === baseCurr ? "selected" : ""}>${c}</option>`).join("")}
          </select>
          <span>→</span>
          <select class="js-fx-to" aria-label="To currency">
            ${["USD", "INR", "EUR", "GBP", "JPY", "AED", "AUD", "CAD", "SGD", "THB", "CHF", "KRW"].map((c) => `<option value="${c}" ${c === (baseCurr === "USD" ? "INR" : "USD") ? "selected" : ""}>${c}</option>`).join("")}
          </select>
          <strong class="js-fx-result">${escapeHtml(formatMoney(convertCurrency(1000, baseCurr, baseCurr === "USD" ? "INR" : "USD"), baseCurr === "USD" ? "INR" : "USD"))}</strong>
        </div>
        ${
          (adv.notes || []).length
            ? `<div class="budget-alert-item" style="margin-top:10px;"><strong>Advisories &amp; Alerts:</strong> ${adv.notes.map((n) => escapeHtml(n)).join(" · ")} <small>(${escapeHtml(adv.disclaimer || "")})</small></div>`
            : `<p class="muted-dark" style="font-size:0.78rem;margin:8px 0 0;">${escapeHtml(adv.disclaimer || "")}</p>`
        }
      `;
    } catch (err) {
      el.innerHTML = `<div class="empty-card">${escapeHtml(err.message || "Could not load live travel intelligence.")}</div>`;
    }
  }

  function renderPackingPanel(packing) {
    const panel = $("guide-packing-panel");
    if (!panel || !packing) {
      if (panel) panel.hidden = true;
      return;
    }
    panel.hidden = false;
    const items = packing.items || [];
    const packedCount = items.filter((i) => i.packed).length;
    const byCat = {};
    (packing.categories || []).forEach((c) => { byCat[c] = []; });
    items.forEach((it) => {
      if (!byCat[it.category]) byCat[it.category] = [];
      byCat[it.category].push(it);
    });

    const catsHtml = Object.entries(byCat)
      .filter(([, rows]) => rows.length > 0)
      .map(
        ([cat, rows]) => `
        <div class="packing-cat-card">
          <h4>${escapeHtml(cat)} (${rows.filter((r) => r.packed).length}/${rows.length})</h4>
          ${rows
            .map(
              (r) => `
            <label class="packing-item-row ${r.packed ? "is-packed" : ""}">
              <input class="js-pack-toggle" type="checkbox" data-item-id="${escapeHtml(r.item_id)}" ${r.packed ? "checked" : ""} />
              <span><strong>${escapeHtml(r.name)}</strong> (${escapeHtml(r.quantity)})<br><small class="muted-dark">${escapeHtml(r.reason || "")}</small></span>
            </label>`
            )
            .join("")}
        </div>`
      )
      .join("");

    panel.innerHTML = `
      <div class="gems-head">
        <div>
          <span class="section-eyebrow">AI SMART PACKING ASSISTANT · ${escapeHtml(String(packing.season || "").toUpperCase())}</span>
          <h3 style="margin:2px 0;">Checklist for ${escapeHtml(packing.destination)} (${packedCount}/${items.length} packed)</h3>
        </div>
        <span class="trip-status-pill status-active">${packing.duration_days || 1} Days · ${escapeHtml(packing.travel_type || "trip")}</span>
      </div>
      <div class="packing-cat-grid">${catsHtml}</div>
      <form id="packing-add-form" class="packing-add-form">
        <select id="pack-cat" aria-label="Packing category">
          ${(packing.categories || []).map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join("")}
        </select>
        <input id="pack-name" type="text" placeholder="Add custom item (e.g., Polarized sunglasses)" required style="flex:1 1 200px;" />
        <input id="pack-qty" type="text" value="1" placeholder="Qty" style="width:80px;" />
        <button class="btn-orange-sm" type="submit">+ Add Item</button>
      </form>
    `;
  }

  async function loadAndRenderPackingList(tripId) {
    if (!tripId) return;
    try {
      const res = await API.getPackingList(tripId, state.user?.user_id);
      state.activePacking = res.packing;
      renderPackingPanel(res.packing);
    } catch (_err) {
      // Optional panel if trip not loaded yet
    }
  }

  async function loadAndRenderDashboard() {
    const box = $("dashboard-overview-container");
    if (!box || !state.user) return;
    box.innerHTML = `<div class="loading-card">Loading your personalized dashboard from MongoDB Atlas...</div>`;
    try {
      const res = await API.getDashboard(state.user.user_id);
      const b = res.budget_overview || {};
      const upcoming = res.upcoming_trips || [];
      const previous = res.previous_trips || [];
      const favs = res.saved_destinations || [];
      const recs = res.recent_ai_recommendations || {};
      const wx = res.weather || null;
      const reminders = res.reminders || [];

      const renderTripMini = (t) => `
        <div class="trip-card">
          <div class="trip-card-head">
            <div>
              <h4 style="margin:0;">${escapeHtml(t.destination)}</h4>
              <small class="muted-dark">${escapeHtml(t.start_date)} → ${escapeHtml(t.end_date)} · ${escapeHtml(formatMoney(t.total_budget, t.currency || "INR"))}</small>
            </div>
            <button class="btn-orange-sm js-open-trip-guide" type="button" data-trip-id="${escapeHtml(t.trip_id)}">Open →</button>
          </div>
        </div>`;

      box.innerHTML = `
        <div class="panel-card">
          <span class="section-eyebrow">PERSONAL TRAVEL DASHBOARD</span>
          <h2>Welcome back, ${escapeHtml(state.user.name || "Traveler")}</h2>
          <div class="dashboard-kpi-grid" style="margin-top:12px;">
            <div class="budget-stat-box"><span>Upcoming &amp; Active Trips</span><strong>${upcoming.length}</strong></div>
            <div class="budget-stat-box"><span>Previous Trips</span><strong>${previous.length}</strong></div>
            <div class="budget-stat-box"><span>Saved Destinations</span><strong>${favs.length}</strong></div>
            <div class="budget-stat-box"><span>Planned / Actual Spend</span><strong>${escapeHtml(formatMoney(b.total_planned || 0, b.currency || "INR"))} / ${escapeHtml(formatMoney(b.total_actual || 0, b.currency || "INR"))}</strong></div>
          </div>
          ${
            wx?.current_temp_c != null
              ? `<p class="muted-dark" style="margin:12px 0 0;">🌦 <strong>Next Trip Weather (${escapeHtml(wx.location)}):</strong> ${Number(wx.current_temp_c).toFixed(1)}°C · ${escapeHtml(wx.current_summary || "")}</p>`
              : ""
          }
          <ul class="budget-tips-list" style="margin-top:10px;">
            ${reminders.map((r) => `<li>⏰ ${escapeHtml(r)}</li>`).join("")}
          </ul>
        </div>

        <div class="dashboard-two-col">
          <div class="panel-card">
            <h3>Upcoming Trips</h3>
            ${upcoming.length ? upcoming.slice(0, 4).map(renderTripMini).join("") : `<div class="empty-card">No upcoming trips yet. Use AI Guide to plan one!</div>`}
            <h3 style="margin-top:16px;">Previous Trips</h3>
            ${previous.length ? previous.slice(0, 3).map(renderTripMini).join("") : `<p class="muted-dark" style="font-size:0.84rem;">No completed/past trips recorded yet.</p>`}
          </div>

          <div class="panel-card">
            <h3>Saved Destinations &amp; Favourites</h3>
            ${
              favs.length
                ? favs
                    .map(
                      (f) => `
                  <div class="budget-expense-item">
                    <div><strong>♥ ${escapeHtml(f.name)}</strong></div>
                    <button class="btn-outline-sm js-plan-from-history" type="button" data-location="${escapeHtml(f.place_query || f.name)}">Plan Here →</button>
                  </div>`
                    )
                    .join("")
                : `<p class="muted-dark" style="font-size:0.84rem;">Tap ♥ on any destination or hotel card to save it here.</p>`
            }
            <h3 style="margin-top:16px;">Recent AI Recommendations</h3>
            ${
              (recs.hotels || []).length || (recs.places || []).length
                ? [...(recs.hotels || []).slice(0, 2), ...(recs.places || []).slice(0, 2)]
                    .map((r) => `<div class="budget-expense-item"><span>Explored <strong>${escapeHtml(r.location)}</strong></span><button class="btn-outline-sm js-plan-from-history" type="button" data-location="${escapeHtml(r.location)}">Revisit →</button></div>`)
                    .join("")
                : `<p class="muted-dark" style="font-size:0.84rem;">Plan a trip to populate recent AI recommendations.</p>`
            }
            <h3 style="margin-top:16px;">Join a Friend’s Shared Trip</h3>
            <form id="dashboard-join-collab-form" class="packing-add-form">
              <input id="join-invite-code" type="text" placeholder="Invite code (e.g., LAYA-A1B2C3)" required style="flex:1 1 160px;" />
              <button class="btn-orange-sm" type="submit">Join Group →</button>
            </form>
          </div>
        </div>
      `;
    } catch (err) {
      box.innerHTML = `<div class="empty-card">${escapeHtml(err.message || "Could not load dashboard.")}</div>`;
    }
  }

  function renderCollabPanel(collab) {
    const panel = $("guide-collab-panel");
    if (!panel || !collab) {
      if (panel) panel.hidden = true;
      return;
    }
    panel.hidden = false;
    const members = collab.members || [];
    const polls = collab.destination_polls || [];
    const suggestions = collab.activity_suggestions || [];
    const split = collab.split_summary || {};
    const updates = collab.updates || [];

    panel.innerHTML = `
      <div class="gems-head">
        <div>
          <span class="section-eyebrow">COLLABORATIVE GROUP TRAVEL</span>
          <h3 style="margin:2px 0;">Plan Together (${members.length} member${members.length === 1 ? "" : "s"})</h3>
        </div>
        <span class="collab-invite-pill">Invite Code: ${escapeHtml(collab.invite_code)}</span>
      </div>
      <div class="collab-grid">
        <div class="collab-box">
          <h4>🗳 Destination Voting</h4>
          ${polls
            .map(
              (p) => `<div class="budget-expense-item"><span><strong>${escapeHtml(p.name)}</strong> (${(p.votes || []).length} vote${(p.votes || []).length === 1 ? "" : "s"})</span><button class="btn-outline-sm js-collab-vote" type="button" data-dest="${escapeHtml(p.name)}">Vote</button></div>`
            )
            .join("")}
          <form id="collab-vote-form" class="packing-add-form">
            <input id="collab-vote-input" type="text" placeholder="Propose destination..." required style="flex:1 1 130px;" />
            <button class="btn-orange-sm" type="submit">+ Propose</button>
          </form>
        </div>

        <div class="collab-box">
          <h4>💡 Activity Suggestions</h4>
          ${suggestions.length ? suggestions.slice(0, 4).map((s) => `<div class="budget-expense-item"><span>Day ${s.day_number}: <strong>${escapeHtml(s.title)}</strong> <small class="muted-dark">by ${escapeHtml(s.suggested_by)}</small></span></div>`).join("") : `<p class="muted-dark" style="font-size:0.82rem;">No group suggestions yet.</p>`}
          <form id="collab-suggest-form" class="packing-add-form">
            <input id="collab-sugg-title" type="text" placeholder="Suggest activity..." required style="flex:1 1 120px;" />
            <input id="collab-sugg-day" type="number" min="1" value="1" style="width:60px;" aria-label="Day number" />
            <button class="btn-orange-sm" type="submit">+ Add</button>
          </form>
        </div>

        <div class="collab-box">
          <h4>🤝 Group Expense Split</h4>
          <p class="muted-dark" style="font-size:0.82rem;margin:0 0 6px;">Total Shared: <strong>${escapeHtml(formatMoney(split.total_group_spend || 0, collab.currency || "INR"))}</strong></p>
          ${
            (split.settlements || []).length
              ? split.settlements.map((tr) => `<div class="budget-expense-item"><span>${escapeHtml(tr.from)} → ${escapeHtml(tr.to)}</span><strong>${escapeHtml(formatMoney(tr.amount, collab.currency || "INR"))}</strong></div>`).join("")
              : `<p class="muted-dark" style="font-size:0.82rem;">All balanced. Log shared expenses below.</p>`
          }
          <form id="collab-expense-form" class="packing-add-form">
            <input id="collab-exp-title" type="text" placeholder="Expense" required style="flex:1 1 100px;" />
            <input id="collab-exp-amt" type="number" min="1" step="0.01" placeholder="Amt" required style="width:78px;" />
            <input id="collab-exp-payer" type="text" value="${escapeHtml(state.user?.name || "Organizer")}" placeholder="Paid by" required style="width:90px;" />
            <button class="btn-orange-sm" type="submit">Split</button>
          </form>
        </div>
      </div>
      ${
        updates.length
          ? `<p class="muted-dark" style="font-size:0.78rem;margin:10px 0 0;"><strong>Latest Update:</strong> ${escapeHtml(updates[0].actor)} — ${escapeHtml(updates[0].message)}</p>`
          : ""
      }
    `;
  }

  async function loadAndRenderCollab(tripId) {
    if (!tripId || !state.user?.user_id) return;
    try {
      const res = await API.shareTripCollab(tripId, state.user.user_id);
      state.activeCollab = res.collab;
      renderCollabPanel(res.collab);
    } catch (_err) {
      // Optional if not signed in
    }
  }

  function applyGuidePayload(res, resetChat = true) {
    state.activeGuide = res;
    if (res.exchange_rates) {
      state.fxRatesFromUsd = res.exchange_rates;
    }
    if (res.feasibility) {
      state.lastFeasibility = res.feasibility;
      renderFeasibilityPanel("guide-feasibility-panel", res.feasibility);
      renderFeasibilityPanel("step2-feasibility-panel", res.feasibility);
    } else {
      renderFeasibilityPanel("guide-feasibility-panel", null);
    }
    if (res.itinerary_generated === false) {
      setPage("guide");
      setGuideStep("details");
      $("step2-feasibility-panel")?.scrollIntoView({ behavior: "smooth", block: "center" });
      showToast(res.feasibility?.headline || "Your budget is currently insufficient for this trip.", true);
      return;
    }
    const trip = res.trip || {};
    const dest = res.resolved_destination || trip.destination || "Your Destination";
    const tripCurr = (res.budget_breakdown?.currency || trip.currency || state.currency || "USD").toUpperCase();
    state.displayCurrency = tripCurr;
    if ($("workspace-currency-select")) $("workspace-currency-select").value = tripCurr;

    $("guide-dest-heading").textContent = dest;
    const heroPhoto = $("guide-hero-photo");
    if (heroPhoto) {
      heroPhoto.src = pickDestinationPhoto(dest, 0);
    }
    const withWhom = trip.travelling_with ? ` · ${trip.travelling_with}` : "";
    $("guide-meta-line").textContent = `${trip.start_date || ""} → ${trip.end_date || ""} · ${trip.number_of_travellers || 2} travelers${withWhom} · Total Budget: ${formatMoney(trip.total_budget || 0, tripCurr)}`;
    $("edit-trip-start").value = trip.start_date || "";
    $("edit-trip-end").value = trip.end_date || "";
    $("edit-trip-travellers").value = String(trip.number_of_travellers || 2);
    $("edit-trip-companions").value = (trip.travelling_with || "solo").toLowerCase();
    $("edit-trip-budget").value = String(trip.total_budget || 0);
    $("edit-trip-currency").value = tripCurr;

    renderBudgetStrip(res.budget_breakdown);
    renderAutonomousDashboard(res);
    renderBudgetOptimizer(res.budget_breakdown);
    renderTransportRecs(res.transport_recommendations);
    renderWeatherStrip(res.weather, res.weather_advice);
    renderCityTips(res.india_city_guide);
    renderDaysGuide(res.days_guide, res.short_destination || dest);
    renderGuideHotels(res.hotels, res.short_destination || dest);
    renderSuggestions(res.suggested_prompts);

    window.LayaTravelMap3D?.render(
      $("guide-3d-map-panel"),
      res.map_waypoints || [],
      state.activeHiddenGems || [],
      res.short_destination || dest,
      res
    );
    loadAndRenderHiddenGems(res.short_destination || dest, {
      lat: res.destination_coords?.latitude ?? res.hotels?.[0]?.latitude ?? null,
      lon: res.destination_coords?.longitude ?? res.hotels?.[0]?.longitude ?? null,
    });
    if ($("guide-intelligence-panel")) {
      $("guide-intelligence-panel").hidden = true;
    }
    if (trip.trip_id) {
      loadAndRenderPackingList(trip.trip_id);
      loadAndRenderCollab(trip.trip_id);
    }

    if (resetChat) {
      state.chatHistory = [];
      appendChatMessage("guide", res.guide_message || `Welcome to ${dest}! Ask me anything about your trip.`);
    }

    setPage("guide");
    setGuideStep("workspace");
  }

  function renderBookingQueueRows(bookingsList, tripId) {
    const container = $("autonomous-booking-items");
    if (!container) return;
    if (!bookingsList || !bookingsList.length) {
      container.innerHTML = `<p class="auto-service-meta">No proposed reservations queued yet.</p>`;
      return;
    }
    container.innerHTML = bookingsList
      .map((b) => {
        const st = String(b.status || "proposed").toLowerCase();
        const wf = String(b.workflow_state || "").toLowerCase();
        const isConfirmed = st === "confirmed";
        const isApproved = Boolean(b.user_approved) || wf === "user_approved" || wf === "redirect_ready" || wf === "awaiting_supplier_checkout";
        const badgeClass = isConfirmed ? "is-confirmed" : isApproved ? "is-approved" : "";
        const badgeLabel = isConfirmed
          ? `Confirmed (${b.provider_reference || "ref"})`
          : isApproved
          ? "Approved · Supplier Checkout"
          : "Awaiting Approval";
        const dispAmount = `₹${Math.round(Number(b.amount || 0)).toLocaleString("en-IN")}`;
        const supplierLink = b.booking_url
          ? `<a class="btn-outline-sm" href="${escapeHtml(b.booking_url)}" target="_blank" rel="noopener">Open Supplier ↗</a>`
          : "";
        const refForm = !isConfirmed
          ? `<form class="booking-confirm-form js-booking-confirm-form" data-booking-id="${escapeHtml(b.booking_id)}" data-trip-id="${escapeHtml(tripId)}">
              <input type="text" name="provider_reference" minlength="4" maxlength="80" placeholder="Supplier Ref #" required aria-label="Supplier confirmation reference" />
              <button class="btn-outline-sm" type="submit">Confirm Ref</button>
            </form>`
          : "";
        return `
        <div class="booking-row" data-booking-id="${escapeHtml(b.booking_id)}">
          <div class="booking-row-left">
            <input type="checkbox" class="js-booking-select" value="${escapeHtml(b.booking_id)}" ${isConfirmed ? "disabled" : isApproved ? "" : "checked"} aria-label="Select ${escapeHtml(b.provider)} for approval" />
            <div>
              <div class="booking-row-title">${escapeHtml(b.title || b.provider)} <span class="auto-source-tag">${escapeHtml(String(b.booking_type || "service").toUpperCase())}</span></div>
              <div class="booking-row-meta">${dispAmount} · Provider: ${escapeHtml(b.provider)} (${escapeHtml(b.price_source || "estimated")}) · ${escapeHtml(b.selection_reason || b.supplier_note || "")}</div>
            </div>
          </div>
          <div class="booking-row-actions">
            <span class="booking-status-badge ${badgeClass}">${escapeHtml(badgeLabel)}</span>
            ${supplierLink}
            ${refForm}
          </div>
        </div>`;
      })
      .join("");
  }

  async function renderAutonomousDashboard(res) {
    const panel = $("guide-autonomous-dashboard");
    if (!panel) return;
    const pkg = res?.autonomous_package;
    const trip = res?.trip || {};
    const tripId = trip.trip_id || "";
    if (!pkg) {
      panel.hidden = true;
      panel.innerHTML = "";
      return;
    }

    const tr = pkg.selected_transport || {};
    const ht = pkg.selected_hotel || {};
    const meals = pkg.selected_restaurants || [];
    const attrs = pkg.selected_attractions || [];
    const skippedClosed = pkg.skipped_closed_attractions || [];
    const bv = pkg.budget_verification || {};
    const dispCurr = (state.displayCurrency || bv.currency || "INR").toUpperCase();
    const fmtInrToDisp = (inrVal) => {
      const converted = dispCurr === "INR" ? Number(inrVal || 0) : convertCurrency(Number(inrVal || 0), "INR", dispCurr);
      return `${formatMoney(converted, dispCurr)}${dispCurr !== "INR" ? ` (₹${Math.round(Number(inrVal || 0)).toLocaleString("en-IN")})` : ""}`;
    };

    const mealPreview = meals
      .slice(0, 3)
      .map((m) => `<strong>${escapeHtml(String(m.meal_slot || "Meal").toUpperCase())}:</strong> ${escapeHtml(m.name)} (~${fmtInrToDisp(m.estimated_group_meal_inr || 0)})`)
      .join("<br />");

    const prioLabelMap = {
      cheapest: "Cheapest Feasible",
      best_value: "Best Value for Money",
      most_comfortable: "Most Comfortable in Budget",
    };
    const prioText = prioLabelMap[pkg.optimization_priority] || "Best Value for Money";
    const summaryText = bv.fits_within_budget
      ? `Complete package verified at ${fmtInrToDisp(bv.total_estimated_cost_inr || 0)} — leaving ${fmtInrToDisp(bv.remaining_budget_inr || 0)} headroom plus ${fmtInrToDisp(bv.emergency_buffer_inr || 0)} reserve.`
      : `Combined package costs ${fmtInrToDisp(bv.total_estimated_cost_inr || 0)} against ${fmtInrToDisp(bv.available_budget_inr || 0)} budget.`;
    const dietaryLabel = ($("plan-dietary")?.value || "").trim() || "All cuisines";

    panel.hidden = false;
    panel.innerHTML = `
      <div class="auto-dash-head">
        <div>
          <span class="auto-dash-kicker">AUTONOMOUS COMPLETE TRIP ARCHITECT</span>
          <h3>End-to-End Optimized Package</h3>
          <p class="auto-dash-sub">${escapeHtml(summaryText)}</p>
        </div>
        <span class="auto-priority-badge">⚡ Priority: ${escapeHtml(prioText)}</span>
      </div>

      <div class="auto-cards-grid">
        <div class="auto-service-card">
          <span class="auto-service-type">Transport (Round Trip)</span>
          <h4>${escapeHtml(tr.provider || tr.mode || "Transport")}</h4>
          <div class="auto-service-price">${fmtInrToDisp(tr.price_inr || 0)}</div>
          <span class="auto-source-tag">${escapeHtml(tr.price_source || "estimated_range")}</span>
          <p class="auto-service-meta">${escapeHtml(tr.departure_date || "")} → ${escapeHtml(tr.return_date || "")}${tr.duration_label ? ` · ${escapeHtml(tr.duration_label)}` : ""}</p>
          <p class="auto-service-meta">${escapeHtml(tr.availability || (tr.direct_booking_supported ? "Live supplier inventory" : "Verify seats & fare via supplier link"))}</p>
          <p class="auto-service-reason">${escapeHtml(tr.selection_reason || "")}</p>
          ${tr.booking_url ? `<a class="btn-outline-sm" href="${escapeHtml(tr.booking_url)}" target="_blank" rel="noopener">Supplier Search ↗</a>` : ""}
        </div>

        <div class="auto-service-card">
          <span class="auto-service-type">Accommodation (${escapeHtml(String(ht.nights || 1))} Nights)</span>
          <h4>${escapeHtml(ht.name || "Selected Stay")}</h4>
          <div class="auto-service-price">${fmtInrToDisp(ht.total_cost_inr || 0)}</div>
          <span class="auto-source-tag">${escapeHtml(ht.price_source || "estimated_range")}</span>
          <p class="auto-service-meta">${escapeHtml(ht.room_type || "Standard Room")} · ${ht.rating ? `★ ${Number(ht.rating).toFixed(1)} · ` : ""}${ht.distance_to_attractions_km != null ? `${ht.distance_to_attractions_km} km to sights` : ""}</p>
          <p class="auto-service-meta">${escapeHtml(ht.cancellation_policy || "Check supplier cancellation terms")}</p>
          <p class="auto-service-reason">${escapeHtml(ht.selection_reason || "")}</p>
          ${ht.booking_url ? `<a class="btn-outline-sm" href="${escapeHtml(ht.booking_url)}" target="_blank" rel="noopener">Hotel Checkout ↗</a>` : ""}
        </div>

        <div class="auto-service-card">
          <span class="auto-service-type">Dining (${meals.length} Planned Stops)</span>
          <h4>Breakfast · Lunch · Dinner</h4>
          <div class="auto-service-price">${fmtInrToDisp(bv.restaurants_food_inr || 0)}</div>
          <span class="auto-source-tag">${escapeHtml(dietaryLabel)}</span>
          <p class="auto-service-reason">${mealPreview || "Curated local dining picks near hotel & sightseeing routes."}</p>
        </div>

        <div class="auto-service-card">
          <span class="auto-service-type">Sightseeing &amp; Local Transit</span>
          <h4>${attrs.length} Open Attractions Scheduled</h4>
          <div class="auto-service-price">${fmtInrToDisp((bv.activities_tickets_inr || 0) + (bv.local_transportation_inr || 0))}</div>
          <span class="auto-source-tag">Total Est. ${fmtInrToDisp(bv.total_estimated_cost_inr || 0)} / ${fmtInrToDisp(bv.available_budget_inr || 0)}</span>
          <p class="auto-service-meta">Buffer Reserve: ${fmtInrToDisp(bv.emergency_buffer_inr || 0)} · Headroom: ${fmtInrToDisp(bv.remaining_budget_inr || 0)}</p>
          ${skippedClosed.length ? `<p class="auto-service-meta">🕒 Skipped closed-day venues: ${escapeHtml(skippedClosed.map((c) => c.place || c.name).slice(0, 3).join(", "))}</p>` : ""}
          <p class="auto-service-reason">Local routing optimizes hotel proximity &amp; verified OSM opening hours.</p>
        </div>
      </div>

      <div class="booking-workflow-box">
        <div class="booking-workflow-head">
          <h4>Central Booking &amp; Supplier Checkout</h4>
          <button id="approve-selected-bookings-btn" class="btn-orange-sm" type="button" data-trip-id="${escapeHtml(tripId)}">Approve Selected &amp; Unlock Checkout</button>
        </div>
        <p class="booking-workflow-note">Laya never charges automatically or fakes confirmations. Approve items below to open verified supplier checkout links, complete payment with the supplier, and enter your real booking reference to mark them Confirmed.</p>
        <div id="autonomous-booking-items" class="booking-items-list"></div>
      </div>`;

    let bookingsList = res.bookings || [];
    if ((!bookingsList || !bookingsList.length) && tripId) {
      try {
        const fetched = await API.getTripBookings(tripId, state.user?.user_id);
        bookingsList = fetched?.bookings || [];
      } catch (_err) {
        bookingsList = [];
      }
    }
    renderBookingQueueRows(bookingsList, tripId);

    $("approve-selected-bookings-btn")?.addEventListener("click", async (ev) => {
      if (!tripId) return;
      const selectedIds = Array.from(panel.querySelectorAll(".js-booking-select:checked")).map((cb) => cb.value);
      if (!selectedIds.length) {
        showToast("Select at least one proposed booking item to approve.", true);
        return;
      }
      const btn = ev.currentTarget;
      btn.disabled = true;
      try {
        const updated = await API.approveTripBookings(tripId, {
          booking_ids: selectedIds,
          approved: true,
          user_id: state.user?.user_id || null,
        });
        renderBookingQueueRows(updated?.bookings || [], tripId);
        showToast("Selections approved! Use the supplier checkout links to authorize payment and record your booking reference.");
      } catch (err) {
        showToast(err.message, true);
      } finally {
        btn.disabled = false;
      }
    });

    panel.dataset.activeTripId = tripId;
    if (!panel.dataset.bookingSubmitBound) {
      panel.dataset.bookingSubmitBound = "1";
      panel.addEventListener("submit", async (ev) => {
        const form = ev.target.closest(".js-booking-confirm-form");
        if (!form) return;
        ev.preventDefault();
        const bId = form.dataset.bookingId;
        const tId = form.dataset.tripId || panel.dataset.activeTripId || "";
        const refInput = form.querySelector("input[name=provider_reference]");
        const refVal = (refInput?.value || "").trim();
        if (refVal.length < 4) {
          showToast("Enter the actual supplier confirmation reference (at least 4 characters).", true);
          return;
        }
        try {
          await API.confirmTripBooking(tId, bId, {
            provider_reference: refVal,
            user_id: state.user?.user_id || null,
          });
          const refreshed = await API.getTripBookings(tId, state.user?.user_id);
          renderBookingQueueRows(refreshed?.bookings || [], tId);
          showToast(`Booking confirmed with supplier reference ${refVal}.`);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    }
  }

  function renderCityTips(guide) {
    const panel = $("guide-city-tips");
    if (!panel) return;
    if (!guide) { panel.innerHTML = ""; panel.style.display = "none"; return; }
    panel.style.display = "block";
    const food = (guide.foods || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("");
    const transport = (guide.transit || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("");
    const query = encodeURIComponent(`${guide.city} public transport routes`);
    panel.innerHTML = `<h3>${escapeHtml(guide.city)} local guide</h3><p><strong>Local dishes to try</strong></p><ul>${food}</ul><p>These are regional specialties; ask for a current local recommendation if you have dietary needs.</p><p><strong>Getting around</strong></p><ul>${transport}</ul><a class="btn-outline-sm" href="https://www.google.com/maps/search/?api=1&query=${query}" target="_blank" rel="noopener">Explore local transit in Maps</a><small>City guide suggestions; routes and service status are not live in Laya.</small>`;
  }

  /* ==================== SAVED TRIPS & HISTORY ==================== */
  async function loadTrips() {
    const listEl = $("trips-list");
    if (!listEl || !state.user) return;
    listEl.innerHTML = `<div class="loading-card">Loading your saved trips from MongoDB Atlas...</div>`;
    try {
      const res = await API.listTrips({ user_id: state.user.user_id, limit: 25 });
      state.trips = res.trips || [];
      if (state.trips.length === 0) {
        listEl.innerHTML = `<div class="empty-card">No trips saved yet. Click <strong>+ Plan New Trip</strong> to start with your AI Tourist Guide!</div>`;
        return;
      }
      listEl.innerHTML = state.trips
        .map(
          (t) => `
        <div class="trip-card">
          <div class="trip-card-head">
            <div>
              <h3>${escapeHtml(t.destination)}</h3>
          <p>${escapeHtml(t.start_date)} → ${escapeHtml(t.end_date)} · ${t.number_of_travellers} travelers${t.travelling_with ? ` · ${escapeHtml(t.travelling_with)}` : ""} · ${escapeHtml(formatMoney(t.total_budget, t.currency || "USD"))}</p>
            </div>
            <span class="trip-status-pill status-${escapeHtml(t.status)}">${escapeHtml(t.status.toUpperCase())}</span>
          </div>
          <div class="trip-card-actions">
            <select class="trip-status-select" data-trip-id="${escapeHtml(t.trip_id)}">
              ${["planned", "active", "completed", "cancelled"]
                .map((s) => `<option value="${s}" ${t.status === s ? "selected" : ""}>${s}</option>`)
                .join("")}
            </select>
            <button class="btn-orange-sm js-open-trip-guide" type="button" data-trip-id="${escapeHtml(t.trip_id)}">Open in AI Guide</button>
          </div>
        </div>`
        )
        .join("");
    } catch (err) {
      listEl.innerHTML = `<div class="empty-card">${escapeHtml(err.message)}</div>`;
    }
  }

  async function loadHistory(kind) {
    const box = $("history-list");
    if (!box || !state.user) return;
    document.querySelectorAll(".history-tab").forEach((btn) => {
      btn.classList.toggle("is-active", btn.dataset.kind === kind);
    });
    box.innerHTML = `<div class="loading-card">Loading ${escapeHtml(kind)} search history...</div>`;
    try {
      const res = await API.getSearchHistory({ search_kind: kind, user_id: state.user.user_id, limit: 15 });
      const rows = res.searches || [];
      if (rows.length === 0) {
        box.innerHTML = `<div class="empty-card">No ${escapeHtml(kind)} search history saved yet. Plan a trip in the AI Guide to populate live discoveries!</div>`;
        return;
      }
      box.innerHTML = rows
        .map((row) => {
          const count = (row.search_results || row.results || []).length;
          return `
          <div class="trip-card">
            <div class="trip-card-head">
              <div>
                <h3>${escapeHtml(row.location)}</h3>
                <p>${count} venues saved · ${escapeHtml(row.created_at || "")}</p>
              </div>
              <button class="btn-orange-sm js-plan-from-history" type="button" data-location="${escapeHtml(row.location)}">Plan Here →</button>
            </div>
          </div>`;
        })
        .join("");
    } catch (err) {
      box.innerHTML = `<div class="empty-card">${escapeHtml(err.message)}</div>`;
    }
  }

  async function loadPreferencesIntoForm() {
    if (!state.user) return;
    try {
      const res = await API.getPreferences(state.user.user_id);
      const p = res.preferences;
      if (p) {
        $("pref-location").value = p.preferred_location || "";
        $("pref-rating").value = p.preferred_hotel_rating ?? 4.2;
        $("pref-budget").value = p.budget_per_night ?? 180;
        $("pref-type").value = p.preferred_hotel_type || "resort";
      }
    } catch (_err) {
      // Optional
    }
  }

  /* ==================== CHAT SUBMISSION ==================== */
  async function sendChatMessage(rawText) {
    const text = (rawText || "").trim();
    if (!text) return;

    appendChatMessage("user", text);
    const input = $("chat-input");
    if (input) {
      input.value = "";
      autoResizeTextarea(input);
      $("chat-char-count").textContent = "0 / 8000";
    }

    const typingText =
      state.gender === "male"
        ? "Hang tight bro, checking live spots for you..."
        : state.gender === "female"
        ? "One sec beauty, pulling together the best gems for you..."
        : "Checking live spots and crafting your answer...";
    state.chatHistory.push({ role: "guide", text: typingText, isTyping: true });
    renderChatMessages();

    const sendBtn = $("chat-send-btn");
    if (sendBtn) {
      sendBtn.disabled = true;
      sendBtn.textContent = "Thinking...";
    }

    try {
      const guide = state.activeGuide || {};
      const trip = guide.trip || {};
      const res = await API.chatWithGuide({
        message: text,
        trip_id: trip.trip_id || null,
        destination: guide.short_destination || trip.destination || state.placeQuery || null,
        start_date: trip.start_date || $("plan-start-date")?.value || null,
        end_date: trip.end_date || $("plan-end-date")?.value || null,
        total_budget: trip.total_budget || Number($("plan-budget")?.value || 1200),
        currency: trip.currency || state.displayCurrency || state.currency || "USD",
        user_id: state.user?.user_id || null,
        user_name: state.user?.name || null,
        gender: state.gender,
      });

      state.chatHistory = state.chatHistory.filter((m) => !m.isTyping);
      appendChatMessage("guide", res.reply, res.cards);
      if (res.india_city_guide) renderCityTips(res.india_city_guide);
      if (res.suggestions || res.suggested_prompts) {
        renderSuggestions(res.suggested_prompts || res.suggestions);
      }
      if (res.days_guide) {
        state.activeGuide.days_guide = res.days_guide;
        renderDaysGuide(res.days_guide, res.destination);
      }
      if (res.cards?.hidden_gems?.length) {
        state.activeHiddenGems = res.cards.hidden_gems;
        renderHiddenGemsCards(res.destination, { gems: res.cards.hidden_gems }, "all");
      }
      if (res.map_waypoints || res.cards?.hidden_gems?.length) {
        if (res.map_waypoints) state.activeGuide.map_waypoints = res.map_waypoints;
        window.LayaTravelMap3D?.render(
          $("guide-3d-map-panel"),
          state.activeGuide.map_waypoints || res.map_waypoints || [],
          state.activeHiddenGems || [],
          res.destination,
          state.activeGuide
        );
      }
      if (res.weather && res.weather.days) {
        renderWeatherStrip(res.weather, "");
      }
      if (res.budget_breakdown) {
        state.activeGuide.budget_breakdown = res.budget_breakdown;
        renderBudgetStrip(res.budget_breakdown);
        renderBudgetOptimizer(res.budget_breakdown);
      }
      if (res.trip) {
        state.activeGuide.trip = res.trip;
        state.activeGuide.short_destination = res.destination;
        const tripCurr = (res.trip.currency || state.displayCurrency || "USD").toUpperCase();
        $("guide-dest-heading").textContent = res.destination;
        $("guide-meta-line").textContent = `${res.trip.start_date} → ${res.trip.end_date} · ${res.trip.number_of_travellers} travelers · Total Budget: ${formatMoney(res.trip.total_budget || 0, tripCurr)}`;
      }
    } catch (err) {
      state.chatHistory = state.chatHistory.filter((m) => !m.isTyping);
      appendChatMessage("guide", `Aww, I hit a quick snag: ${err.message}`);
      showToast(err.message, true);
    } finally {
      if (sendBtn) {
        sendBtn.disabled = false;
        sendBtn.textContent = "Ask Guide →";
      }
    }
  }

  /* ==================== EVENT BINDINGS ==================== */
  /* ==================== GLOBAL PLACES DISCOVERY & INTERACTIVE MAP ==================== */
  async function runGlobalPlacesDiscovery(opts = {}) {
    const grid = $("discover-results-grid");
    const status = $("discover-status-bar");
    const coverageBar = $("discover-coverage-bar");
    const pagWrap = $("discover-pagination");
    const aiBox = $("discover-ai-curation");
    const mapWrap = $("discover-map-wrap");
    if (!grid || !status) return;

    const locInput = $("discover-location");
    const locVal = (opts.location !== undefined ? opts.location : locInput?.value || "").trim();
    if (opts.lat != null && opts.lon != null) {
      state.discoverLat = opts.lat;
      state.discoverLon = opts.lon;
    } else if (opts.clearCoords !== false && opts.location !== undefined) {
      state.discoverLat = null;
      state.discoverLon = null;
    }
    if (opts.bbox !== undefined) {
      state.discoverBbox = opts.bbox;
    } else if (opts.clearBbox !== false && (opts.location !== undefined || opts.clearCoords !== false)) {
      state.discoverBbox = null;
    }
    const page = opts.page || state.discoverPage || 1;
    const category = opts.category !== undefined ? opts.category : state.discoverCategory;
    const radiusVal = opts.radius_km !== undefined ? opts.radius_km : ($("discover-radius")?.value || "");
    const aiQuery = (opts.ai_query !== undefined ? opts.ai_query : "").trim();
    state.discoverPage = page;
    state.discoverCategory = category || "all";

    status.textContent = "Searching worldwide geographic providers (Overpass, Wikidata, Wikipedia, Wikimedia Commons & Photon)...";
    if (coverageBar) coverageBar.hidden = true;
    grid.innerHTML = `<div class="loading-card">Resolving geography &amp; discovering real attractions, natural wonders, local food &amp; adventure spots...</div>`;
    if (pagWrap) pagWrap.innerHTML = "";
    if (aiBox && !opts.recommend && !aiQuery) aiBox.hidden = true;

    try {
      const bboxParam = Array.isArray(state.discoverBbox) && state.discoverBbox.length === 4
        ? state.discoverBbox.map((v) => Number(v).toFixed(4)).join(",")
        : "";
      const res = await API.discoverPlaces({
        location: locVal,
        lat: state.discoverLat,
        lon: state.discoverLon,
        radius_km: radiusVal,
        bbox: bboxParam,
        ai_query: aiQuery,
        category: state.discoverCategory === "all" ? "" : state.discoverCategory,
        page,
        page_size: 12,
        sort_by: $("discover-sort")?.value || "relevance",
        recommend: opts.recommend || aiQuery ? "true" : "",
        preferences: $("discover-prefs")?.value || "",
        days: 3,
      });
      state.discoverLastPayload = res;
      if (locInput && res.resolved_location && state.discoverLat != null) {
        locInput.value = res.resolved_location;
      }
      renderDiscoverPayload(res);
    } catch (err) {
      status.textContent = `Discovery error: ${err.message}`;
      grid.innerHTML = `<div class="empty-card">Could not retrieve places (${escapeHtml(err.message)}). Verify the destination name or coordinates and try again.</div>`;
      if (mapWrap) mapWrap.innerHTML = "";
    }
  }

  function renderDiscoverPayload(res) {
    const grid = $("discover-results-grid");
    const status = $("discover-status-bar");
    const coverageBar = $("discover-coverage-bar");
    const pagWrap = $("discover-pagination");
    const aiBox = $("discover-ai-curation");
    const mapWrap = $("discover-map-wrap");
    if (!grid || !status) return;

    const places = res.places || [];
    const total = Number(res.total_count ?? places.length);
    status.innerHTML = `Showing <strong>${places.length}</strong> of <strong>${total}</strong> places in <strong>${escapeHtml(res.resolved_location || res.location)}</strong> · Sources: ${escapeHtml(res.source || "openstreetmap")} · Page ${res.page || 1} of ${res.total_pages || 1}`;

    if (coverageBar && res.coverage) {
      const cov = res.coverage;
      const sa = cov.search_area || {};
      const okSources = (cov.sources_succeeded || []).join(", ") || "none";
      const downSources = (cov.providers_unavailable || []).map((u) => u.provider).join(", ");
      coverageBar.hidden = false;
      coverageBar.innerHTML = `
        <span><strong>Search Area:</strong> ${escapeHtml(String(sa.radius_km || "auto"))} km radius${sa.partitioned ? ` (partitioned into ${sa.tiles_queried} tiles)` : ""}</span>
        <span><strong>Sources Returned Data:</strong> ${escapeHtml(okSources)}</span>
        ${downSources ? `<span><strong>Unavailable/Rate-Limited:</strong> ${escapeHtml(downSources)}</span>` : ""}
        <span>${escapeHtml(cov.coverage_note || "")}</span>
      `;
    }

    if (aiBox && (res.ai_answer || res.ai_curation)) {
      const ans = res.ai_answer;
      const ai = res.ai_curation;
      const ansHtml = ans
        ? `
          <div style="padding-bottom:10px;border-bottom:1px solid var(--border);">
            <div class="dmap-toolbar">
              <h4>Geospatial AI Answer</h4>
              <span class="slot-pill">${escapeHtml(ans.ai_provider || "grounded")}</span>
            </div>
            <p style="margin:6px 0 4px;">${escapeHtml(ans.answer || "")}</p>
            <p class="muted-dark" style="margin:0;font-size:0.78rem;">${escapeHtml(ans.limitations_note || "")}</p>
          </div>`
        : "";
      const daysHtml = ai && (ai.day_plans || []).length
        ? (ai.day_plans || [])
            .map(
              (d) => `
              <div class="discover-ai-day-box">
                <strong>Day ${d.day_number}: ${escapeHtml(d.theme || "")}</strong>
                <ol style="margin:6px 0 0 18px;padding:0;">
                  ${(d.stops || []).map((s) => `<li>${escapeHtml(s.name)}${s.estimated_duration ? ` <span class="muted-dark">(${escapeHtml(s.estimated_duration)})</span>` : ""}</li>`).join("")}
                </ol>
              </div>`
            )
            .join("")
        : "";
      const routeHtml = ai
        ? `
          <div class="dmap-toolbar" style="${ansHtml ? "margin-top:10px;" : ""}">
            <h4>${ai.used_openai ? "OpenAI Curated Sightseeing Route" : "AI Grounded Sightseeing Route"}</h4>
            <span class="slot-pill">${escapeHtml(ai.ai_provider || "grounded")}</span>
          </div>
          <p class="muted-dark" style="margin:0;">${escapeHtml(ai.summary || "")}</p>
          ${daysHtml ? `<div class="discover-ai-days">${daysHtml}</div>` : ""}`
        : "";
      aiBox.hidden = false;
      aiBox.innerHTML = ansHtml + routeHtml;
    } else if (aiBox) {
      aiBox.hidden = true;
    }

    if (mapWrap && window.LayaDiscoveryMap) {
      state.discoverMapInstance = window.LayaDiscoveryMap.render(mapWrap, {
        places,
        route: res.ai_curation?.optimized_route || [],
        center: res.center,
        onSearchArea: (area) => {
          runGlobalPlacesDiscovery({
            location: `${area.lat.toFixed(4)}, ${area.lon.toFixed(4)}`,
            lat: area.lat,
            lon: area.lon,
            bbox: area.bbox,
            clearBbox: false,
            clearCoords: false,
            page: 1,
          });
        },
        onPlanHere: (placeText) => {
          state.placeQuery = placeText;
          if ($("place-blank-input")) $("place-blank-input").value = placeText;
          setPage("guide");
          setGuideStep("details");
        },
      });
    }

    if (!places.length) {
      grid.innerHTML = `<div class="empty-card">No places matched this filter in ${escapeHtml(res.resolved_location || res.location)}. Try widening the radius, switching to "All Places", or panning the map.</div>`;
    } else {
      grid.innerHTML = places
        .map((p) => {
          const coords =
            p.latitude != null && p.longitude != null
              ? `${Number(p.latitude).toFixed(4)}° N, ${Number(p.longitude).toFixed(4)}° E`
              : "Coordinates unavailable";
          const catLabel = String(p.category || "attraction").replace(/_/g, " ").toUpperCase();
          return `
          <article class="discover-card">
            ${
              p.image_url
                ? `<img class="discover-card-img" src="${escapeHtml(p.image_url)}" alt="${escapeHtml(p.name)}" loading="lazy" decoding="async" />`
                : `<div class="discover-card-noimg">${escapeHtml(catLabel)} · ${escapeHtml(coords)}</div>`
            }
            <div class="discover-card-body">
              <div class="discover-card-badges">
                <span class="slot-pill">${escapeHtml(catLabel)}</span>
                ${p.is_hidden_gem ? `<span class="type-badge-sm">HIDDEN GEM</span>` : ""}
                ${p.distance_km != null ? `<span class="stop-cost-chip">${Number(p.distance_km).toFixed(1)} km from center</span>` : ""}
              </div>
              <h4>${escapeHtml(p.name)}</h4>
              ${p.description ? `<p class="guide-tip-text">${escapeHtml(p.description)}</p>` : ""}
              <div class="discover-facts-list">
                <span><strong>Address:</strong> ${escapeHtml(p.address || p.location || "See map coordinates")}</span>
                <span><strong>Coordinates:</strong> ${escapeHtml(coords)}</span>
                ${p.estimated_duration ? `<span><strong>Est. duration:</strong> ${escapeHtml(p.estimated_duration)}</span>` : ""}
                ${p.opening_hours ? `<span><strong>Hours:</strong> ${escapeHtml(p.opening_hours)}</span>` : ""}
                ${p.entry_fee ? `<span><strong>Entry fee:</strong> ${escapeHtml(p.entry_fee)}</span>` : ""}
                ${p.contact_phone ? `<span><strong>Contact:</strong> ${escapeHtml(p.contact_phone)}</span>` : ""}
                ${p.accessibility ? `<span><strong>Accessibility:</strong> ${escapeHtml(p.accessibility)}</span>` : ""}
              </div>
              <div class="guide-stop-links">
                <button class="btn-outline-sm js-discover-focus" type="button" data-pid="${escapeHtml(p.place_id)}">On Map</button>
                ${p.map_url ? `<a class="btn-outline-sm" href="${escapeHtml(p.map_url)}" target="_blank" rel="noopener">Maps ↗</a>` : ""}
                ${p.website ? `<a class="btn-outline-sm" href="${escapeHtml(p.website)}" target="_blank" rel="noopener">Website ↗</a>` : ""}
                ${p.wikipedia_url ? `<a class="btn-outline-sm" href="${escapeHtml(p.wikipedia_url)}" target="_blank" rel="noopener">Wikipedia</a>` : ""}
                <button class="btn-orange-sm js-discover-plan" type="button" data-place="${escapeHtml(p.name + ", " + (p.location || ""))}">Plan Here →</button>
              </div>
              ${p.attribution ? `<p class="discover-card-attr">${escapeHtml(p.attribution)}</p>` : ""}
            </div>
          </article>`;
        })
        .join("");
    }

    if (pagWrap) {
      const curPage = Number(res.page || 1);
      const totPages = Number(res.total_pages || 1);
      pagWrap.innerHTML = `
        <button id="discover-prev-page" class="btn-outline-sm" type="button" ${curPage <= 1 ? "disabled" : ""}>← Previous</button>
        <span class="muted-dark">Page ${curPage} of ${totPages} (${total} total)</span>
        <button id="discover-next-page" class="btn-outline-sm" type="button" ${!res.has_more ? "disabled" : ""}>Next →</button>
      `;
    }
  }

  function bindEvents() {
    const focusPlannerInput = () => {
      startNewTrip();
      window.setTimeout(() => {
        $("guide-step-place")?.scrollIntoView({ behavior: "smooth", block: "start" });
        $("place-blank-input")?.focus();
      }, 90);
    };
    $("hero-plan-cta")?.addEventListener("click", focusPlannerInput);
    $("nav-plan-cta")?.addEventListener("click", focusPlannerInput);
    $("hero-explore-cta")?.addEventListener("click", () => {
      setPage("guide");
      setGuideStep("place");
      window.setTimeout(() => {
        $("dest-showcase")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 60);
    });

    $("main-voice-btn")?.addEventListener("click", () => {
      if (state.voiceSessionActive) stopVoiceSession({ disableWake: false });
      else startVoiceSession();
    });
    $("voice-stop-listen-btn")?.addEventListener("click", stopVoiceSession);
    $("voice-stop-speak-btn")?.addEventListener("click", stopSpeakingNow);
    $("voice-mute-btn")?.addEventListener("click", (ev) => {
      state.voiceMuted = !state.voiceMuted;
      state.voiceEnabled = !state.voiceMuted;
      state.voicePrefs.muted = state.voiceMuted;
      saveVoicePrefs();
      if (state.voiceMuted) stopSpeakingNow();
      ev.currentTarget.setAttribute("aria-pressed", String(state.voiceMuted));
      ev.currentTarget.textContent = state.voiceMuted ? "🔇 Muted" : "🔊 Voice On";
    });
    $("voice-language")?.addEventListener("change", (ev) => {
      state.voicePrefs.lang = ev.currentTarget.value || "en-IN";
      saveVoicePrefs();
      refreshVoiceCapabilitiesUI();
      if (state.voiceSessionActive && state.recognition) {
        try { state.recognition.stop(); } catch (_e) {}
      }
    });
    $("voice-settings-toggle")?.addEventListener("click", (ev) => {
      const dr = $("voice-console-drawer");
      if (!dr) return;
      const opening = dr.hidden;
      dr.hidden = !opening;
      ev.currentTarget.setAttribute("aria-expanded", String(opening));
      if (opening) refreshVoiceCapabilitiesUI();
    });
    $("voice-select-voice")?.addEventListener("change", (ev) => {
      state.voicePrefs.voiceName = ev.currentTarget.value || "auto";
      saveVoicePrefs();
      refreshVoiceCapabilitiesUI();
    });
    $("voice-mic-language")?.addEventListener("change", (ev) => {
      state.voicePrefs.micLang = ev.currentTarget.value || "auto";
      saveVoicePrefs();
      if (state.voiceSessionActive && state.recognition) {
        try { state.recognition.stop(); } catch (_e) {}
      }
    });
    $("voice-autodetect-toggle")?.addEventListener("change", (ev) => {
      state.voicePrefs.autoDetect = Boolean(ev.currentTarget.checked);
      saveVoicePrefs();
      refreshVoiceCapabilitiesUI();
    });
    $("voice-speed-slider")?.addEventListener("input", (ev) => {
      const speed = Number(ev.currentTarget.value || 1.0);
      state.voicePrefs.speed = speed;
      const lbl = $("voice-speed-value");
      if (lbl) lbl.textContent = `${speed.toFixed(2)}x`;
      saveVoicePrefs();
    });
    $("voice-settings-stop-btn")?.addEventListener("click", stopSpeakingNow);
    $("voice-preview-btn")?.addEventListener("click", async () => {
      const langCode = $("voice-language")?.value || state.voicePrefs.lang || "en-IN";
      const previews = {
        "hi-IN": "नमस्ते! मैं लया हूँ। आपकी यात्रा की योजना बनाने में मुझे खुशी होगी।",
        "kn-IN": "ನಮಸ್ಕಾರ! ನಾನು ಲಯಾ, ನಿಮ್ಮ AI ಪ್ರಯಾಣ ಸಹಾಯಕಿ. ನಿಮ್ಮ ಪ್ರವಾಸವನ್ನು ಯೋಜಿಸಲು ಸಿದ್ಧಳಿದ್ದೇನೆ.",
        "ta-IN": "வணக்கம்! நான் லயா, உங்கள் AI பயண உதவியாளர்.",
        "te-IN": "నమస్కారం! నేను లయా, మీ AI ట్రావెల్ అసిస్టెంట్.",
        "es-ES": "¡Hola! Soy Laya, tu asistente de viajes con inteligencia artificial.",
        "fr-FR": "Bonjour ! Je suis Laya, votre assistante de voyage intelligente.",
        "ja-JP": "こんにちは！私はAIトラベルアシスタントのラヤです。",
        "ar-SA": "مرحباً! أنا لايا، مساعدتك الذكية للسفر.",
      };
      const sample = previews[langCode] || "Hello! I am Laya, your AI female travel companion. Ask me to plan your trip, compare hotels, or check your budget.";
      state.voiceLastSpokenText = "";
      await speakGuideReply(sample, "voice_preview", langCode);
    });
    $("voice-clear-history-btn")?.addEventListener("click", () => {
      state.voiceConversation = [];
      state.voiceTripDraft = {};
      renderVoiceHistory();
      setVoiceStatus("Conversation history & session draft cleared.");
    });
    $("voice-fallback-form")?.addEventListener("submit", async (ev) => {
      ev.preventDefault();
      const inp = $("voice-fallback-input");
      const val = (inp?.value || "").trim();
      if (!val) return;
      inp.value = "";
      const dr = $("voice-console-drawer");
      if (dr) dr.hidden = false;
      await routeVoiceCommand(val);
    });
    $("voice-manual-toggle")?.addEventListener("click", (event) => {
      const guide = $("page-guide");
      const voiceFocused = guide?.classList.toggle("voice-home") === true;
      const dr = $("voice-console-drawer");
      if (dr && voiceFocused) dr.hidden = false;
      event.currentTarget.textContent = voiceFocused ? "Show trip planning form" : "Voice focus mode";
    });
    $("voice-replies-btn")?.addEventListener("click", (event) => {
      state.voiceRepliesUserEnabled = !state.voiceRepliesUserEnabled;
      state.voiceEnabled = state.voiceRepliesUserEnabled;
      state.voiceMuted = !state.voiceRepliesUserEnabled;
      if (!state.voiceRepliesUserEnabled) stopSpeakingNow();
      event.currentTarget.setAttribute("aria-pressed", String(state.voiceRepliesUserEnabled));
      event.currentTarget.textContent = state.voiceRepliesUserEnabled ? "Replies on" : "Replies off";
    });
    document.querySelectorAll(".js-toggle-password").forEach((btn) => {
      btn.addEventListener("click", () => {
        const input = $(btn.dataset.target);
        if (!input) return;
        const show = input.type === "password";
        input.type = show ? "text" : "password";
        btn.textContent = show ? "Hide" : "Show";
        btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
      });
    });
    document.querySelectorAll(".companion-pill[data-companion]").forEach((pill) => {
      pill.addEventListener("click", () => {
        const val = pill.dataset.companion || "";
        if ($("plan-companions")) $("plan-companions").value = val;
        syncCompanionPills(val);
      });
    });
    $("plan-companions")?.addEventListener("change", (e) => {
      syncCompanionPills(e.target.value);
    });
    $("plan-preferences-pills")?.addEventListener("click", (e) => {
      const pill = e.target.closest(".pref-pill[data-pref]");
      if (!pill) return;
      pill.classList.toggle("is-active");
    });

    $("guide-hidden-gems-panel")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".js-gem-cat[data-cat]");
      if (!btn) return;
      loadAndRenderHiddenGems(btn.dataset.dest || state.activeGuide?.short_destination || "", {
        category: btn.dataset.cat,
      });
    });

    $("guide-3d-map-panel")?.addEventListener("click", (e) => {
      const gemBtn = e.target.closest(".js-map3d-gems-btn");
      if (!gemBtn) return;
      const dest = state.activeGuide?.short_destination || state.activeGuide?.trip?.destination || "";
      if (dest) {
        loadAndRenderHiddenGems(dest, {
          lat: Number(gemBtn.dataset.lat),
          lon: Number(gemBtn.dataset.lon),
        });
        $("guide-hidden-gems-panel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      }
    });

    $("intel-lookup-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const loc = $("intel-location")?.value?.trim();
      if (!loc) return;
      const rawFlight = ($("intel-flight-code")?.value || "").trim().toUpperCase();
      const flightMatch = rawFlight.match(/^([A-Z0-9]{2,3})\s*(\d{1,5})$/);
      loadAndRenderIntelligence("standalone-intel-results", loc, {
        currency: $("intel-currency")?.value || "INR",
        carrier_code: flightMatch ? flightMatch[1] : null,
        flight_number: flightMatch ? flightMatch[2] : null,
        flight_date: new Date().toISOString().slice(0, 10),
      });
    });

    document.addEventListener("input", (e) => {
      const fxBar = e.target.closest(".fx-converter-bar");
      if (fxBar) {
        const amt = Number(fxBar.querySelector(".js-fx-amount")?.value || 0);
        const from = fxBar.querySelector(".js-fx-from")?.value || "INR";
        const to = fxBar.querySelector(".js-fx-to")?.value || "USD";
        const out = fxBar.querySelector(".js-fx-result");
        if (out) out.textContent = formatMoney(convertCurrency(amt, from, to), to);
      }
    });

    $("guide-packing-panel")?.addEventListener("change", async (e) => {
      const cb = e.target.closest(".js-pack-toggle[data-item-id]");
      if (!cb || !state.activeGuide?.trip?.trip_id) return;
      try {
        const res = await API.togglePackingItem(
          state.activeGuide.trip.trip_id,
          cb.dataset.itemId,
          cb.checked,
          state.user?.user_id
        );
        state.activePacking = res.packing;
        renderPackingPanel(res.packing);
      } catch (err) {
        showToast(err.message, true);
      }
    });

    $("guide-packing-panel")?.addEventListener("submit", async (e) => {
      if (e.target.id !== "packing-add-form" || !state.activeGuide?.trip?.trip_id) return;
      e.preventDefault();
      try {
        const res = await API.addPackingItem(
          state.activeGuide.trip.trip_id,
          {
            category: $("pack-cat").value,
            name: $("pack-name").value.trim(),
            quantity: $("pack-qty").value.trim() || "1",
          },
          state.user?.user_id
        );
        state.activePacking = res.packing;
        renderPackingPanel(res.packing);
        showToast("Packing item added.");
      } catch (err) {
        showToast(err.message, true);
      }
    });

    $("dashboard-overview-container")?.addEventListener("click", (e) => {
      const openBtn = e.target.closest(".js-open-trip-guide[data-trip-id]");
      if (openBtn) {
        const tid = openBtn.dataset.tripId;
        API.loadTripGuide(tid, state.user?.user_id).then((res) => applyGuidePayload(res, true)).catch((err) => showToast(err.message, true));
        return;
      }
      const planBtn = e.target.closest(".js-plan-from-history[data-location]");
      if (planBtn && placeInput) {
        state.selectedGeo = null;
        placeInput.value = planBtn.dataset.location || "";
        state.placeQuery = placeInput.value.trim();
        setPage("guide");
        setGuideStep("details");
      }
    });

    $("dashboard-overview-container")?.addEventListener("submit", async (e) => {
      if (e.target.id !== "dashboard-join-collab-form") return;
      e.preventDefault();
      const code = $("join-invite-code")?.value?.trim();
      if (!code) return;
      try {
        const res = await API.joinTripCollab({
          invite_code: code,
          user_id: state.user?.user_id,
          user_name: state.user?.name,
        });
        showToast(`Joined shared trip for ${res.collab?.destination || "group"}!`);
        const guideRes = await API.loadTripGuide(res.collab.trip_id, null);
        applyGuidePayload(guideRes, true);
      } catch (err) {
        showToast(err.message, true);
      }
    });

    $("guide-collab-panel")?.addEventListener("click", async (e) => {
      const voteBtn = e.target.closest(".js-collab-vote[data-dest]");
      if (!voteBtn || !state.activeGuide?.trip?.trip_id) return;
      try {
        const res = await API.voteCollabDestination(state.activeGuide.trip.trip_id, {
          destination_name: voteBtn.dataset.dest,
          user_id: state.user?.user_id,
          user_name: state.user?.name,
        });
        renderCollabPanel(res.collab);
      } catch (err) {
        showToast(err.message, true);
      }
    });

    $("guide-collab-panel")?.addEventListener("submit", async (e) => {
      const tid = state.activeGuide?.trip?.trip_id;
      if (!tid) return;
      e.preventDefault();
      try {
        if (e.target.id === "collab-vote-form") {
          const res = await API.voteCollabDestination(tid, {
            destination_name: $("collab-vote-input").value.trim(),
            user_id: state.user?.user_id,
            user_name: state.user?.name,
          });
          renderCollabPanel(res.collab);
        } else if (e.target.id === "collab-suggest-form") {
          const res = await API.suggestCollabActivity(tid, {
            title: $("collab-sugg-title").value.trim(),
            day_number: Number($("collab-sugg-day").value || 1),
            user_id: state.user?.user_id,
            user_name: state.user?.name,
          });
          renderCollabPanel(res.collab);
        } else if (e.target.id === "collab-expense-form") {
          const res = await API.addCollabExpense(tid, {
            title: $("collab-exp-title").value.trim(),
            amount: Number($("collab-exp-amt").value),
            paid_by: $("collab-exp-payer").value.trim(),
            user_id: state.user?.user_id,
            user_name: state.user?.name,
          });
          renderCollabPanel(res.collab);
        }
      } catch (err) {
        showToast(err.message, true);
      }
    });

    const renderPhotoLensResults = (box, res, previewUrl) => {
      if (!box) return;
      const ver = res.verified_identification || {};
      const vs = res.visual_search || {};
      const scene = res.inferred_scene || {};
      const googlePlaces = res.google_places || [];
      const webMatches = res.web_matches || [];
      const suggestions = res.suggested_destinations || [];
      const topLabel = vs.identified_place
        ? [vs.identified_place, vs.region, vs.country].filter(Boolean).join(", ")
        : (scene.label || "Visual Match");
      const topPlanQuery = suggestions[0]?.plan_query || topLabel;

      box.hidden = false;
      box.innerHTML = `
        <div class="lens-hero-card">
          ${previewUrl ? `<img class="lens-thumb" src="${escapeHtml(previewUrl)}" alt="Uploaded travel photo" />` : ""}
          <div class="lens-hero-body">
            <span class="intel-status-badge ${vs.identified_place || googlePlaces.length ? "is-live" : "is-down"}">${escapeHtml(ver.confidence_label || "Visual Match")}</span>
            <h3>${escapeHtml(topLabel)}</h3>
            <p style="margin:4px 0 0;">${escapeHtml(vs.visual_description || ver.explanation || "")}</p>
            <p class="muted-dark" style="margin:6px 0 0;font-size:0.84rem;"><strong>Theme:</strong> ${escapeHtml(scene.label || "")}${scene.recommended_travel_periods ? ` · <strong>Best Period:</strong> ${escapeHtml(scene.recommended_travel_periods)}` : ""}</p>
            <div class="lens-hero-actions">
              <button class="btn-orange-sm js-explore-photo-dest" type="button" data-loc="${escapeHtml(topLabel)}">Explore on Map →</button>
              <button class="btn-outline-sm js-plan-photo-dest" type="button" data-place="${escapeHtml(topPlanQuery)}">✨ Plan Trip Here →</button>
              ${vs.google_search_url ? `<a class="btn-outline-sm" href="${escapeHtml(vs.google_search_url)}" target="_blank" rel="noopener">Search on Google ↗</a>` : ""}
              ${vs.google_maps_url ? `<a class="btn-outline-sm" href="${escapeHtml(vs.google_maps_url)}" target="_blank" rel="noopener">Google Maps ↗</a>` : ""}
            </div>
          </div>
        </div>
        ${
          googlePlaces.length
            ? `<h4 style="margin:10px 0 8px;">Matching Places Worldwide</h4>
               <div class="gems-grid">
                 ${googlePlaces
                   .map(
                     (gp) => `
                   <article class="gem-card" style="padding:12px;">
                     <h4>${escapeHtml(gp.name)}</h4>
                     <p class="muted-dark" style="font-size:0.82rem;">${escapeHtml(gp.address || gp.category || "")}${gp.rating ? ` · ★ ${escapeHtml(String(gp.rating))}${gp.reviews ? ` (${escapeHtml(String(gp.reviews))})` : ""}` : ""}</p>
                     <div class="lens-hero-actions">
                       <button class="btn-orange-sm js-explore-photo-dest" type="button" data-loc="${escapeHtml(gp.plan_query || gp.name)}">Explore →</button>
                       <button class="btn-outline-sm js-plan-photo-dest" type="button" data-place="${escapeHtml(gp.plan_query || gp.name)}">✨ Plan Trip</button>
                       ${gp.maps_url ? `<a class="btn-outline-sm" href="${escapeHtml(gp.maps_url)}" target="_blank" rel="noopener">Maps ↗</a>` : ""}
                     </div>
                   </article>`
                   )
                   .join("")}
               </div>`
            : ""
        }
        ${
          suggestions.length
            ? `<h4 style="margin:12px 0 8px;">Destinations &amp; Similar Places</h4>
               <div class="gems-grid">
                 ${suggestions
                   .map(
                     (d) => `
                   <article class="gem-card" style="padding:12px;">
                     <h4>${escapeHtml(d.name)}${d.country ? `, ${escapeHtml(d.country)}` : ""}</h4>
                     <p class="muted-dark" style="font-size:0.82rem;">${escapeHtml(d.why_it_matches || (scene.related_experiences || []).join(" · "))}</p>
                     <div class="lens-hero-actions">
                       <button class="btn-orange-sm js-plan-photo-dest" type="button" data-place="${escapeHtml(d.plan_query)}">✨ Plan Trip Here →</button>
                       <button class="btn-outline-sm js-explore-photo-dest" type="button" data-loc="${escapeHtml(`${d.name}${d.country ? `, ${d.country}` : ""}`)}">Explore →</button>
                     </div>
                   </article>`
                   )
                   .join("")}
               </div>`
            : ""
        }
        ${
          webMatches.length
            ? `<h4 style="margin:12px 0 8px;">Google Web Matches</h4>
               <div class="lens-web-list">
                 ${webMatches
                   .map(
                     (w) => `
                   <a class="lens-web-item" href="${escapeHtml(w.link)}" target="_blank" rel="noopener">
                     <strong>${escapeHtml(w.title)} ↗</strong>
                     ${w.source ? `<small>${escapeHtml(w.source)}</small>` : ""}
                     ${w.snippet ? `<small>${escapeHtml(w.snippet)}</small>` : ""}
                   </a>`
                   )
                   .join("")}
               </div>`
            : ""
        }
      `;
    };

    const preparePhotoDataUrl = (file) =>
      new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error("Could not read selected image."));
        reader.onload = () => {
          const rawUrl = String(reader.result || "");
          if (file.size <= 650000) {
            resolve(rawUrl);
            return;
          }
          const img = new Image();
          img.onload = () => {
            const maxDim = 1024;
            const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
            if (scale >= 1 && file.size <= 1400000) {
              resolve(rawUrl);
              return;
            }
            const canvas = document.createElement("canvas");
            canvas.width = Math.max(64, Math.round(img.width * scale));
            canvas.height = Math.max(64, Math.round(img.height * scale));
            const ctx = canvas.getContext("2d");
            if (!ctx) {
              resolve(rawUrl);
              return;
            }
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL("image/jpeg", 0.86));
          };
          img.onerror = () => resolve(rawUrl);
          img.src = rawUrl;
        };
        reader.readAsDataURL(file);
      });

    const runPhotoLensSearch = async (file, box, notes = "") => {
      if (!file || !box) return;
      box.hidden = false;
      box.innerHTML = `<div class="loading-card">Searching places worldwide from your photo (Visual Lens + Google Search)...</div>`;
      try {
        const dataUrl = await preparePhotoDataUrl(file);
        const res = await API.analyzePhoto({
          image_base64: dataUrl,
          filename: file.name,
          user_notes: notes || null,
        });
        renderPhotoLensResults(box, res, dataUrl);
      } catch (err) {
        box.innerHTML = `<div class="empty-card">${escapeHtml(err.message)}</div>`;
      }
    };

    const handlePhotoResultClick = (e) => {
      const planBtn = e.target.closest(".js-plan-photo-dest[data-place]");
      if (planBtn && placeInput) {
        state.selectedGeo = null;
        placeInput.value = planBtn.dataset.place || "";
        state.placeQuery = placeInput.value.trim();
        setPage("guide");
        setGuideStep("details");
        return;
      }
      const exploreBtn = e.target.closest(".js-explore-photo-dest[data-loc]");
      if (exploreBtn) {
        const loc = exploreBtn.dataset.loc || "";
        const discInput = $("discover-location");
        if (discInput && loc) {
          discInput.value = loc;
          setPage("discover");
          $("discover-search-form")?.requestSubmit();
        }
      }
    };

    $("photo-discover-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const file = $("photo-discover-file")?.files?.[0];
      const box = $("photo-discover-results");
      const notes = $("photo-discover-notes")?.value?.trim() || "";
      runPhotoLensSearch(file, box, notes);
    });

    $("photo-discover-file")?.addEventListener("change", () => {
      const file = $("photo-discover-file")?.files?.[0];
      const box = $("photo-discover-results");
      const notes = $("photo-discover-notes")?.value?.trim() || "";
      if (file) runPhotoLensSearch(file, box, notes);
    });

    $("step1-lens-btn")?.addEventListener("click", () => $("step1-lens-file")?.click());
    $("step1-lens-file")?.addEventListener("change", () => {
      const file = $("step1-lens-file")?.files?.[0];
      const notes = $("place-blank-input")?.value?.trim() || "";
      if (file) runPhotoLensSearch(file, $("step1-photo-results"), notes);
    });

    $("discover-lens-btn")?.addEventListener("click", () => $("discover-lens-file")?.click());
    $("discover-lens-file")?.addEventListener("change", () => {
      const file = $("discover-lens-file")?.files?.[0];
      const notes = $("discover-ai-question")?.value?.trim() || $("discover-location")?.value?.trim() || "";
      if (file) runPhotoLensSearch(file, $("discover-photo-results"), notes);
    });

    $("photo-discover-results")?.addEventListener("click", handlePhotoResultClick);
    $("step1-photo-results")?.addEventListener("click", handlePhotoResultClick);
    $("discover-photo-results")?.addEventListener("click", handlePhotoResultClick);

    $("guide-budget-optimizer")?.addEventListener("submit", async (e) => {
      if (e.target.id !== "budget-expense-form") return;
      e.preventDefault();
      const tripId = state.activeGuide?.trip?.trip_id;
      if (!tripId) return;
      try {
        const res = await API.addTripExpense(
          tripId,
          {
            category: $("exp-category").value,
            title: $("exp-title").value.trim(),
            amount: Number($("exp-amount").value),
            day_number: Number($("exp-day").value || 1),
            paid_by: $("exp-payer").value.trim() || "Organizer",
          },
          state.user?.user_id
        );
        state.activeGuide.budget_breakdown = res.budget;
        renderBudgetStrip(res.budget);
        renderBudgetOptimizer(res.budget);
        showToast("Expense logged & budget updated.");
      } catch (err) {
        showToast(err.message, true);
      }
    });

    $("guide-budget-optimizer")?.addEventListener("click", async (e) => {
      const delBtn = e.target.closest(".js-del-expense[data-expense-id]");
      if (delBtn) {
        const tripId = state.activeGuide?.trip?.trip_id;
        if (!tripId) return;
        try {
          const res = await API.deleteTripExpense(tripId, delBtn.dataset.expenseId, state.user?.user_id);
          state.activeGuide.budget_breakdown = res.budget;
          renderBudgetStrip(res.budget);
          renderBudgetOptimizer(res.budget);
          showToast("Expense removed.");
        } catch (err) {
          showToast(err.message, true);
        }
        return;
      }
      if (e.target.id === "budget-reduce-20-btn") {
        sendChatMessage("Can you reduce my trip budget by 20%?");
      }
    });

    $("guide-days-container")?.addEventListener("click", async (e) => {
      const regenBtn = e.target.closest(".js-regen-day-btn[data-day]");
      if (!regenBtn) return;
      const tripId = state.activeGuide?.trip?.trip_id;
      if (!tripId) return;
      const dayNum = Number(regenBtn.dataset.day);
      const focusInput = document.querySelector(`.day-regen-input[data-day="${dayNum}"]`);
      const focusVal = focusInput?.value?.trim() || "";
      regenBtn.disabled = true;
      regenBtn.textContent = `Regenerating Day ${dayNum}...`;
      try {
        const res = await API.regenerateDay(tripId, dayNum, {
          focus: focusVal || null,
          user_id: state.user?.user_id || null,
        });
        if (res.days_guide) {
          state.activeGuide.days_guide = res.days_guide;
          renderDaysGuide(res.days_guide, state.activeGuide.short_destination || "");
        }
        if (res.budget_breakdown) {
          state.activeGuide.budget_breakdown = res.budget_breakdown;
          renderBudgetStrip(res.budget_breakdown);
          renderBudgetOptimizer(res.budget_breakdown);
        }
        if (res.map_waypoints) {
          state.activeGuide.map_waypoints = res.map_waypoints;
          window.LayaTravelMap3D?.render(
            $("guide-3d-map-panel"),
            res.map_waypoints,
            state.activeHiddenGems || [],
            state.activeGuide.short_destination || "",
            state.activeGuide
          );
        }
        showToast(`Day ${dayNum} regenerated!`);
      } catch (err) {
        showToast(err.message, true);
      } finally {
        regenBtn.disabled = false;
        regenBtn.textContent = `↻ Regenerate Day ${dayNum}`;
      }
    });
    $("app-menu-toggle")?.addEventListener("click", (event) => {
      const menu = $("app-menu");
      const expanded = event.currentTarget.getAttribute("aria-expanded") === "true";
      event.currentTarget.setAttribute("aria-expanded", String(!expanded));
      menu.hidden = expanded;
    });
    document.addEventListener("click", (event) => {
      const wrap = document.querySelector(".app-menu-wrap");
      if (wrap && !wrap.contains(event.target)) {
        $("app-menu").hidden = true;
        $("app-menu-toggle")?.setAttribute("aria-expanded", "false");
      }
    });
    $("active-trip-edit-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const trip = state.activeGuide?.trip;
      if (!trip?.trip_id) return;
      const start = $("edit-trip-start").value;
      const end = $("edit-trip-end").value;
      if (!start || !end || end < start) {
        showToast("Choose valid trip dates; the end date must be on or after the start date.", true);
        return;
      }
      const button = event.currentTarget.querySelector("button[type=submit]");
      button.disabled = true;
      startAiGenAnimation();
      try {
        const updatedBudget = Number($("edit-trip-budget").value);
        const updatedTravellers = Number($("edit-trip-travellers").value);
        const updatedCompanions = $("edit-trip-companions").value;
        const updatedCurrency = $("edit-trip-currency").value;
        await API.updateTrip(trip.trip_id, {
          start_date: start,
          end_date: end,
          number_of_travellers: updatedTravellers,
          travelling_with: updatedCompanions,
          total_budget: updatedBudget,
          currency: updatedCurrency,
        });
        const refreshed = await API.planGuidedTrip({
          place_query: state.activeGuide?.resolved_destination || trip.destination,
          start_date: start,
          end_date: end,
          total_budget: updatedBudget,
          currency: updatedCurrency,
          travellers: updatedTravellers,
          travelling_with: updatedCompanions,
          origin: trip.origin || $("plan-origin")?.value?.trim() || "Bengaluru",
          travel_category: state.activeGuide?.feasibility?.travel_category || state.travelCategory || "domestic",
          travel_style: $("plan-style")?.value || "standard",
          preferences: trip.preferences || [],
          preferred_transport: $("plan-transport")?.value || null,
          accommodation_preference: $("plan-accommodation")?.value || null,
          dietary_preferences: $("plan-dietary")?.value ? [$("plan-dietary").value] : [],
          optimization_priority: $("plan-priority")?.value || "auto",
          user_id: state.user?.user_id || null,
          user_name: state.user?.name || null,
          gender: state.gender,
        });
        await completeAiGenAnimation();
        applyGuidePayload(refreshed, true);
        if (refreshed.itinerary_generated !== false) {
          showToast("Trip budget & dates re-optimized autonomously!");
        }
      } catch (error) {
        stopAiGenAnimation();
        showToast(error.message, true);
      } finally {
        button.disabled = false;
      }
    });

    const formatFareTime = (iso) => {
      if (!iso) return "--:--";
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return String(iso);
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    };

    const formatFareDateShort = (iso) => {
      if (!iso) return "";
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return "";
      return d.toLocaleDateString([], { month: "short", day: "numeric" });
    };

    const renderAirportPicker = (containerId, resolved, which) => {
      const box = $(containerId);
      if (!box) return;
      const airports = resolved?.airports || [];
      if (!airports.length) {
        box.hidden = true;
        box.innerHTML = "";
        return;
      }
      const selectedKey = which === "origin" ? "selectedOriginAirport" : "selectedDestAirport";
      if (!state[selectedKey] || !airports.some((a) => a.iata === state[selectedKey])) {
        state[selectedKey] = airports[0].iata;
      }
      box.hidden = false;
      box.innerHTML = `
        <p class="fare-airport-note">${escapeHtml(resolved.note || "Select airport:")}</p>
        <div class="fare-airport-chips">
          ${airports
            .map((a) => {
              const active = a.iata === state[selectedKey];
              const sub = a.note || (a.distance_km ? `~${a.distance_km} km away` : a.city);
              return `<button class="airport-chip ${active ? "is-selected" : ""}" type="button" data-which="${which}" data-iata="${escapeHtml(a.iata)}" title="${escapeHtml(sub)}"><strong>${escapeHtml(a.iata)}</strong> · ${escapeHtml(a.name)}${a.distance_km ? ` (~${a.distance_km} km)` : ""}</button>`;
            })
            .join("")}
        </div>
      `;
    };

    const FARE_MODE_UI = {
      all: {
        needsOrigin: true,
        showAirports: true,
        originLabel: "From (Origin)",
        originPlaceholder: "e.g., Bengaluru or Chennai",
        destLabel: "To (Destination)",
        destPlaceholder: "e.g., Goa, Mumbai, Delhi",
        dateLabel: "Travel Date",
        cta: "SEARCH FARES →",
      },
      flights: {
        needsOrigin: true,
        showAirports: true,
        originLabel: "From (City or Airport)",
        originPlaceholder: "e.g., Kochi or COK",
        destLabel: "To (City or Airport)",
        destPlaceholder: "e.g., Mumbai or BOM",
        dateLabel: "Departure Date",
        cta: "SEARCH FLIGHTS →",
      },
      trains: {
        needsOrigin: true,
        showAirports: false,
        originLabel: "From (Station or City)",
        originPlaceholder: "e.g., Chennai or MAS",
        destLabel: "To (Station or City)",
        destPlaceholder: "e.g., Delhi, Goa, Kochi",
        dateLabel: "Journey Date",
        cta: "SEARCH TRAINS →",
      },
      buses: {
        needsOrigin: true,
        showAirports: false,
        originLabel: "From (City)",
        originPlaceholder: "e.g., Bengaluru",
        destLabel: "To (City)",
        destPlaceholder: "e.g., Goa, Mysore, Pondicherry",
        dateLabel: "Journey Date",
        cta: "SEARCH BUSES →",
      },
      hotels: {
        needsOrigin: false,
        showAirports: false,
        destLabel: "Destination (City or Area)",
        destPlaceholder: "e.g., Goa, Munnar, Jaipur, Paris",
        dateLabel: "Check-in Date",
        cta: "SEARCH HOTELS →",
      },
      car_rentals: {
        needsOrigin: false,
        showAirports: false,
        destLabel: "Pickup City or Airport",
        destPlaceholder: "e.g., Bengaluru, Goa, COK",
        dateLabel: "Pickup Date",
        cta: "FIND CAR RENTALS →",
      },
    };

    const syncFareFormFields = () => {
      const mode = $("fare-mode")?.value || "all";
      const cfg = FARE_MODE_UI[mode] || FARE_MODE_UI.all;
      const originGroup = $("fare-origin-group");
      const originInput = $("fare-origin");
      const originLabel = $("fare-origin-label");
      const destInput = $("fare-destination");
      const destLabel = $("fare-dest-label");
      const dateLabel = $("fare-date-label");
      const locBtn = $("fare-current-location");
      const searchBtn = $("fare-search-button");

      if (originGroup) originGroup.hidden = !cfg.needsOrigin;
      if (originInput) {
        originInput.required = cfg.needsOrigin;
        if (cfg.originPlaceholder) originInput.placeholder = cfg.originPlaceholder;
      }
      if (originLabel && cfg.originLabel) originLabel.textContent = cfg.originLabel;
      if (destLabel && cfg.destLabel) destLabel.textContent = cfg.destLabel;
      if (destInput && cfg.destPlaceholder) destInput.placeholder = cfg.destPlaceholder;
      if (dateLabel && cfg.dateLabel) dateLabel.textContent = cfg.dateLabel;
      if (locBtn) locBtn.hidden = !cfg.needsOrigin;
      if (searchBtn && !searchBtn.disabled) searchBtn.textContent = cfg.cta;

      if (!cfg.showAirports) {
        const origBox = $("fare-origin-airports");
        const destBox = $("fare-dest-airports");
        if (origBox) { origBox.hidden = true; origBox.innerHTML = ""; }
        if (destBox) { destBox.hidden = true; destBox.innerHTML = ""; }
      }
    };

    const refreshAirportChoices = async (which, query) => {
      const mode = $("fare-mode")?.value || "all";
      if (!FARE_MODE_UI[mode]?.showAirports) return;
      const q = (query || "").trim();
      const targetId = which === "origin" ? "fare-origin-airports" : "fare-dest-airports";
      const selectedKey = which === "origin" ? "selectedOriginAirport" : "selectedDestAirport";
      if (q.length < 2) {
        state[selectedKey] = null;
        const box = $(targetId);
        if (box) { box.hidden = true; box.innerHTML = ""; }
        return;
      }
      try {
        const res = await API.resolveAirports(q);
        renderAirportPicker(targetId, res, which);
      } catch (_err) {
        // Silent during typing; full error shown on submit
      }
    };

    $("fare-mode")?.addEventListener("change", () => {
      syncFareFormFields();
      const mode = $("fare-mode")?.value || "all";
      if (FARE_MODE_UI[mode]?.showAirports) {
        refreshAirportChoices("origin", $("fare-origin")?.value);
        refreshAirportChoices("destination", $("fare-destination")?.value);
      }
    });
    syncFareFormFields();

    $("fare-origin")?.addEventListener("change", () => {
      state.selectedOriginAirport = null;
      refreshAirportChoices("origin", $("fare-origin").value);
    });
    $("fare-destination")?.addEventListener("change", () => {
      state.selectedDestAirport = null;
      refreshAirportChoices("destination", $("fare-destination").value);
    });

    const handleAirportChipClick = (e) => {
      const chip = e.target.closest(".airport-chip[data-iata]");
      if (!chip) return;
      const which = chip.dataset.which;
      const iata = chip.dataset.iata;
      if (which === "origin") state.selectedOriginAirport = iata;
      else state.selectedDestAirport = iata;
      chip.parentElement?.querySelectorAll(".airport-chip").forEach((b) => {
        b.classList.toggle("is-selected", b === chip);
      });
      if ($("fare-origin")?.value.trim() && $("fare-destination")?.value.trim() && $("fare-date")?.value) {
        $("fare-search-form")?.requestSubmit();
      }
    };
    $("fare-origin-airports")?.addEventListener("click", handleAirportChipClick);
    $("fare-dest-airports")?.addEventListener("click", handleAirportChipClick);

    $("fare-current-location")?.addEventListener("click", () => {
      const help = $("fare-location-help");
      if (!navigator.geolocation) { help.textContent = "Location is unavailable in this browser. Enter your origin manually."; return; }
      help.textContent = "Requesting your location once…";
      navigator.geolocation.getCurrentPosition(async (position) => {
        try {
          const resolved = await API.resolveFareOrigin(position.coords.latitude, position.coords.longitude);
          $("fare-origin").value = resolved.origin;
          state.selectedOriginAirport = null;
          refreshAirportChoices("origin", resolved.origin);
          help.textContent = `Resolved nearby origin: ${resolved.display_name}. Edit it before searching if needed.`;
        } catch (err) { help.textContent = `${err.message} Enter your origin manually.`; }
      }, (err) => {
        help.textContent = err.code === 1 ? "Location permission was denied. Enter your origin manually or allow access and try again." : "Could not obtain your location. Enter your origin manually or try again.";
      }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 0 });
    });

    $("fare-search-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const mode = $("fare-mode").value;
      const modeCfg = FARE_MODE_UI[mode] || FARE_MODE_UI.all;
      const origin = modeCfg.needsOrigin ? $("fare-origin").value.trim() : "";
      const destination = $("fare-destination").value.trim();
      const travelDate = $("fare-date").value;
      const currency = ($("fare-currency")?.value || "INR").toUpperCase();

      if (modeCfg.needsOrigin && !origin) { $("fare-origin").focus(); return; }
      if (!destination) { $("fare-destination").focus(); return; }
      if (!travelDate) { $("fare-date").focus(); return; }

      const results = $("fare-results");
      const button = $("fare-search-button");
      button.disabled = true;
      button.textContent = "SEARCHING...";
      results.innerHTML = `<div class="loading-card">${modeCfg.needsOrigin ? "Checking live transport options..." : "Searching available options at your destination..."}</div>`;
      try {
        const data = await API.searchFares({
          origin,
          destination,
          travel_date: travelDate,
          mode,
          origin_airport: modeCfg.showAirports ? (state.selectedOriginAirport || null) : null,
          destination_airport: modeCfg.showAirports ? (state.selectedDestAirport || null) : null,
          currency,
        });

        if (modeCfg.showAirports && data.resolved_airports?.origin) renderAirportPicker("fare-origin-airports", data.resolved_airports.origin, "origin");
        if (modeCfg.showAirports && data.resolved_airports?.destination) renderAirportPicker("fare-dest-airports", data.resolved_airports.destination, "destination");

        const cards = (data.results || []).map((fare) => {
          const journey = fare.journey || {};
          if (fare.mode === "flights") {
            const origAp = journey.origin_airport || {};
            const destAp = journey.destination_airport || {};
            const stopsLabel = Number(journey.stops || 0) === 0
              ? "Non-stop"
              : `${journey.stops} stop(s)${journey.stop_airports?.length ? ` via ${journey.stop_airports.join(", ")}` : ""}`;
            const durationText = journey.duration_label || (journey.duration_minutes ? `${Math.floor(journey.duration_minutes / 60)}h ${journey.duration_minutes % 60}m` : "Duration N/A");
            const depTime = formatFareTime(journey.departure);
            const arrTime = formatFareTime(journey.arrival);
            const depDate = formatFareDateShort(journey.departure);
            const arrDate = formatFareDateShort(journey.arrival);
            return `
            <article class="fare-offer-card">
              <div class="fare-offer-head">
                <div class="fare-airline-meta">
                  <span class="fare-airline-name">${escapeHtml(journey.airline_name || fare.provider)}</span>
                  ${journey.flight_number ? `<span class="fare-flight-no">${escapeHtml(journey.flight_number)}</span>` : ""}
                  <span class="trip-status-pill status-active">${escapeHtml(fare.status)}</span>
                </div>
                <div class="fare-price-block">
                  <span class="fare-price-amount">${escapeHtml(formatMoney(fare.fare, fare.currency))}</span>
                  <small class="muted-dark">${escapeHtml(fare.provider)}</small>
                </div>
              </div>
              <div class="fare-route-grid">
                <div class="fare-leg">
                  <strong>${escapeHtml(depTime)} · ${escapeHtml(journey.origin || "")}</strong>
                  <span>${escapeHtml(origAp.name || journey.origin || "")}${origAp.terminal ? ` · Terminal ${escapeHtml(origAp.terminal)}` : ""}${depDate ? ` · ${escapeHtml(depDate)}` : ""}</span>
                </div>
                <div class="fare-duration-mid">
                  <span>${escapeHtml(durationText)}</span>
                  <span class="fare-duration-bar" aria-hidden="true"></span>
                  <span>${escapeHtml(stopsLabel)}</span>
                </div>
                <div class="fare-leg is-end">
                  <strong>${escapeHtml(arrTime)} · ${escapeHtml(journey.destination || "")}</strong>
                  <span>${escapeHtml(destAp.name || journey.destination || "")}${destAp.terminal ? ` · Terminal ${escapeHtml(destAp.terminal)}` : ""}${arrDate ? ` · ${escapeHtml(arrDate)}` : ""}</span>
                </div>
              </div>
              <div class="fare-offer-foot">
                <small class="muted-dark">Retrieved ${escapeHtml(formatFareTime(fare.retrieved_at))}</small>
                ${journey.booking_url ? `<a class="btn-orange-sm" href="${escapeHtml(journey.booking_url)}" target="_blank" rel="noopener">View &amp; Book ↗</a>` : ""}
              </div>
            </article>`;
          }
          if (fare.mode === "hotels") {
            const priceLabel = journey.price_available && fare.fare
              ? formatMoney(fare.fare, fare.currency)
              : "Check live rates";
            const amenities = (journey.amenities || []).slice(0, 4).map((a) => `<span class="amenity-chip">${escapeHtml(a)}</span>`).join("");
            return `
            <article class="fare-offer-card">
              <div class="fare-offer-head">
                <div class="fare-airline-meta">
                  <span class="fare-airline-name">${escapeHtml(journey.name || "Hotel")}</span>
                  <span class="fare-flight-no">${escapeHtml((journey.hotel_type || "stay").toUpperCase())}</span>
                  <span class="trip-status-pill status-active">${escapeHtml(fare.status)}</span>
                </div>
                <div class="fare-price-block">
                  <span class="fare-price-amount">${escapeHtml(priceLabel)}</span>
                  <small class="muted-dark">${escapeHtml(fare.provider)}</small>
                </div>
              </div>
              <p class="card-address">${escapeHtml(journey.address || destination)}${journey.rating ? ` · ★ ${Number(journey.rating).toFixed(1)}` : ""}</p>
              ${amenities ? `<div class="chip-row">${amenities}</div>` : ""}
              <div class="fare-offer-foot">
                <small class="muted-dark">${journey.price_available ? "Provider-supplied rate" : "Venue verified (no live nightly rate API)"}</small>
                ${journey.booking_url ? `<a class="btn-orange-sm" href="${escapeHtml(journey.booking_url)}" target="_blank" rel="noopener">View &amp; Book ↗</a>` : ""}
              </div>
            </article>`;
          }
          if (fare.mode === "trains") {
            const origSt = journey.origin_station || {};
            const destSt = journey.destination_station || {};
            const depT = journey.departure_time || journey.departure || "Check IRCTC";
            const arrT = journey.arrival_time || journey.arrival || "Schedule";
            const durText = journey.duration_label || (journey.duration_minutes ? `${Math.floor(journey.duration_minutes / 60)}h ${journey.duration_minutes % 60}m` : "");
            const stopsNote = journey.stops != null ? `${journey.stops} halt(s)` : (journey.train_type || "Express");
            const classLabel = journey.class_name || journey.class_code || "3A";
            return `
            <article class="fare-offer-card">
              <div class="fare-offer-head">
                <div class="fare-airline-meta">
                  <span class="fare-airline-name">${escapeHtml(journey.train_name || "Express Train")}</span>
                  ${journey.train_number ? `<span class="fare-flight-no">#${escapeHtml(journey.train_number)}</span>` : ""}
                  <span class="trip-status-pill status-active">${escapeHtml(classLabel)}</span>
                </div>
                <div class="fare-price-block">
                  <span class="fare-price-amount">${escapeHtml(formatMoney(fare.fare, fare.currency))}</span>
                  <small class="muted-dark">${escapeHtml(fare.provider || "RailRadar")}</small>
                </div>
              </div>
              <div class="fare-route-grid">
                <div class="fare-leg">
                  <strong>${escapeHtml(depT)} · ${escapeHtml(origSt.code || journey.origin || "")}</strong>
                  <span>${escapeHtml(origSt.name || journey.origin || "")}</span>
                </div>
                <div class="fare-duration-mid">
                  <span>${escapeHtml(durText)}</span>
                  <span class="fare-duration-bar" aria-hidden="true"></span>
                  <span>${escapeHtml(stopsNote)}</span>
                </div>
                <div class="fare-leg is-end">
                  <strong>${escapeHtml(arrT)} · ${escapeHtml(destSt.code || journey.destination || "")}</strong>
                  <span>${escapeHtml(destSt.name || journey.destination || "")}</span>
                </div>
              </div>
              <div class="fare-offer-foot">
                <small class="muted-dark">${escapeHtml(fare.fare_note || "Live Indian Railways schedule")}</small>
                ${journey.booking_url ? `<a class="btn-orange-sm" href="${escapeHtml(journey.booking_url)}" target="_blank" rel="noopener">Book on IRCTC ↗</a>` : ""}
              </div>
            </article>`;
          }
          const title = `${journey.origin || ""} → ${journey.destination || ""}`;
          const details = `${journey.origin || ""} → ${journey.destination || ""} · ${journey.stops ?? 0} stop(s)`;
          return `<article class="trip-card"><h3>${escapeHtml(title)} · ${escapeHtml(fare.status)}</h3><p><strong>${escapeHtml(fare.currency)} ${Number(fare.fare).toLocaleString()}</strong> · ${escapeHtml(fare.provider)}</p><p>${escapeHtml(details)}</p></article>`;
        }).join("");

        const best = data.comparison?.winner;
        const statusCode = data.comparison?.status;
        let statusBanner = "";
        if (best) {
          statusBanner = `
          <div class="panel-card">
            <h3>${statusCode === "compared" ? "Best balanced option" : "Best available option"}: ${escapeHtml(best.mode)}</h3>
            <p><strong>${escapeHtml(formatMoney(best.fare, best.currency))}</strong> · ${escapeHtml(best.provider)}</p>
            <p class="muted-dark">${escapeHtml(data.comparison.explanation)}</p>
          </div>`;
        } else if (statusCode === "provider_unconfigured") {
          const origCode = data.selected_airports?.origin || origin;
          const destCode = data.selected_airports?.destination || destination;
          const isCarMode = data.mode === "car_rentals";
          statusBanner = `
          <div class="fare-status-banner">
            <h3>${isCarMode ? "Car Rental Pricing API Not Configured" : "Live Flight Provider Not Configured"}</h3>
            <p>${escapeHtml(data.comparison?.explanation || "")}</p>
            <p><strong>Resolved Hub Route:</strong> ${escapeHtml(origCode)} → ${escapeHtml(destCode)} on ${escapeHtml(data.travel_date)}</p>
            ${
              isCarMode && data.car_rental_info?.lookup_url
                ? `<div class="fare-status-actions">
                    <button id="fare-retry-btn" class="btn-outline-sm" type="button">↻ Retry Search</button>
                    <a class="btn-orange-sm" href="${escapeHtml(data.car_rental_info.lookup_url)}" target="_blank" rel="noopener">Find Rental Agencies at ${escapeHtml(data.car_rental_info.pickup_hub)} ↗</a>
                  </div>`
                : `<p><strong>Recommended Setup:</strong> Add <code>SERPAPI_KEY</code> or <code>DUFFEL_API_KEY</code> in your environment variables (or Render Dashboard → Environment).</p>
                  <div class="fare-status-actions">
                    <button id="fare-retry-btn" class="btn-outline-sm" type="button">↻ Retry Search</button>
                    ${data.external_flight_lookup_url ? `<a class="btn-orange-sm" href="${escapeHtml(data.external_flight_lookup_url)}" target="_blank" rel="noopener">Check Live Flights on Google Flights ↗</a>` : ""}
                  </div>`
            }
          </div>`;
        } else {
          const externalBtn =
            data.mode === "trains"
              ? `<a class="btn-orange-sm" href="https://www.irctc.co.in/nget/train-search" target="_blank" rel="noopener">Search Trains on IRCTC ↗</a>`
              : data.external_flight_lookup_url
                ? `<a class="btn-orange-sm" href="${escapeHtml(data.external_flight_lookup_url)}" target="_blank" rel="noopener">Search on Google Flights ↗</a>`
                : "";
          statusBanner = `
          <div class="fare-status-banner">
            <h3>No Live Fares Returned</h3>
            <p>${escapeHtml(data.comparison?.explanation || "No fares were found for this route and date.")}</p>
            <div class="fare-status-actions">
              <button id="fare-retry-btn" class="btn-outline-sm" type="button">↻ Retry Search</button>
              ${externalBtn}
            </div>
          </div>`;
        }

        const notes = Object.entries(data.messages || {})
          .map(([m, message]) => `<p class="muted-dark"><strong>${escapeHtml(m.toUpperCase())}:</strong> ${escapeHtml(message)}</p>`)
          .join("");

        results.innerHTML = `<h2>Fare results</h2>${statusBanner}${cards}${notes}<p class="wizard-hint">Laya shows provider-backed estimates/live fares only and never invents ticket prices or books tickets directly.</p>`;
        $("fare-retry-btn")?.addEventListener("click", () => $("fare-search-form")?.requestSubmit());
        if (state.voiceSessionActive) speakGuideReply(best ? `The best available option is ${best.mode}, for ${best.currency} ${Number(best.fare).toLocaleString()}. ${data.comparison.explanation || ""}` : data.comparison?.explanation || "I could not find fare offers for that route.");
      } catch (err) {
        results.innerHTML = `
        <div class="fare-status-banner is-error">
          <h3>Fare Search Error</h3>
          <p>${escapeHtml(err.message || "Unable to fetch fares right now.")}</p>
          <div class="fare-status-actions">
            <button id="fare-retry-btn" class="btn-outline-sm" type="button">↻ Retry Search</button>
          </div>
        </div>`;
        $("fare-retry-btn")?.addEventListener("click", () => $("fare-search-form")?.requestSubmit());
        if (state.voiceSessionActive) speakGuideReply(err.message);
      }
      finally {
        button.disabled = false;
        syncFareFormFields();
      }
    });
    const fareDate = $("fare-date");
    if (fareDate) { fareDate.min = new Date().toISOString().slice(0, 10); fareDate.value = fareDate.min; }
    // Auth Tabs & Forms
    $("tab-signin")?.addEventListener("click", () => setAuthMode("signin"));
    $("tab-signup")?.addEventListener("click", () => setAuthMode("signup"));

    $("signin-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      setAuthError("");
      const btn = $("signin-submit-btn");
      btn.disabled = true;
      btn.textContent = "SIGNING IN...";
      try {
        const res = await API.login({
          email: $("signin-email").value.trim(),
          password: $("signin-password").value,
        });
        API.setToken(res.token);
        showToast(`Welcome back, ${res.user.name || res.user.user_id}!`);
        if (window.LayaCinematicAuth?.playLoginSuccessTransition) {
          window.LayaCinematicAuth.playLoginSuccessTransition(() => enterAuthenticatedApp(res.user));
        } else {
          enterAuthenticatedApp(res.user);
        }
      } catch (err) {
        setAuthError(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "SIGN IN TO LAYA →";
      }
    });

    $("signup-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      setAuthError("");
      const btn = $("signup-submit-btn");
      btn.disabled = true;
      btn.textContent = "CREATING ACCOUNT...";
      try {
        const res = await API.register({
          name: $("signup-name").value.trim(),
          email: $("signup-email").value.trim(),
          password: $("signup-password").value,
        });
        API.setToken(res.token);
        showToast(`Account created! Welcome, ${res.user.name}!`);
        if (window.LayaCinematicAuth?.playLoginSuccessTransition) {
          window.LayaCinematicAuth.playLoginSuccessTransition(() => enterAuthenticatedApp(res.user));
        } else {
          enterAuthenticatedApp(res.user);
        }
      } catch (err) {
        setAuthError(err.message);
      } finally {
        btn.disabled = false;
        btn.textContent = "CREATE ACCOUNT & CONTINUE →";
      }
    });

    // Laya Recommendations Controls
    $("laya-rec-city-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      state._customRecCityEdited = true;
      const city = $("laya-rec-city-input")?.value.trim() || "Chennai";
      loadLayaRecommendations({ city });
    });

    $("laya-rec-detect-btn")?.addEventListener("click", () => {
      if (!navigator.geolocation) {
        showToast("Browser location is unavailable. Type your city manually.", true);
        return;
      }
      const btn = $("laya-rec-detect-btn");
      btn.disabled = true;
      btn.textContent = "Locating…";
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          try {
            const loc = await API.resolveFareOrigin(pos.coords.latitude, pos.coords.longitude);
            const city = loc.origin || "Chennai";
            state._customRecCityEdited = false;
            state.currentLocation = city;
            if ($("laya-rec-city-input")) $("laya-rec-city-input").value = city;
            await loadLayaRecommendations({ city, lat: pos.coords.latitude, lon: pos.coords.longitude });
            showToast(`Updated recommendations for ${city}!`);
          } catch (err) {
            showToast(err.message || "Could not detect your city.", true);
          } finally {
            btn.disabled = false;
            btn.textContent = "📍 My Location";
          }
        },
        () => {
          btn.disabled = false;
          btn.textContent = "📍 My Location";
          showToast("Location permission denied. Type your city above instead.", true);
        },
        { enableHighAccuracy: false, timeout: 10000 }
      );
    });

    const handleRecSectionClick = (e) => {
      const planBtn = e.target.closest(".js-rec-plan[data-place]");
      if (planBtn) {
        const placeText = planBtn.dataset.place || "";
        const originCity = planBtn.dataset.origin || "";
        const startD = planBtn.dataset.start || "";
        const endD = planBtn.dataset.end || "";
        state.selectedGeo = null;
        state.placeQuery = placeText;
        if ($("place-blank-input")) {
          $("place-blank-input").value = placeText;
          autoResizeTextarea($("place-blank-input"));
        }
        if ($("plan-origin") && originCity) $("plan-origin").value = originCity;
        if ($("plan-start-date") && startD) $("plan-start-date").value = startD;
        if ($("plan-end-date") && endD) $("plan-end-date").value = endD;
        setPage("guide");
        setGuideStep("details");
        return;
      }
      const exploreBtn = e.target.closest(".js-rec-explore[data-place]");
      if (exploreBtn) {
        const placeText = exploreBtn.dataset.place || "";
        if ($("discover-location")) $("discover-location").value = placeText;
        setPage("discover");
        runGlobalPlacesDiscovery({ location: placeText, page: 1, clearCoords: true, clearBbox: true });
      }
    };
    $("laya-recommendations-section")?.addEventListener("click", handleRecSectionClick);

    $("signout-btn")?.addEventListener("click", async () => {
      stopVoiceSession();
      try {
        await API.logout();
      } catch (_err) {
        // Ignore
      }
      API.setToken("");
      state.activeGuide = null;
      state.chatHistory = [];
      showAuthScreen({ skipIntro: true });
      showToast("Signed out safely.");
    });

    // 3D Intro Controls
    $("preview-intro-btn")?.addEventListener("click", () => window.LayaCinematicAuth?.mount({ startAtAuth: false }));
    $("replay-intro-btn")?.addEventListener("click", () => window.LayaIntro?.start());
    $("skip-intro-btn")?.addEventListener("click", () => window.LayaIntro?.skip());

    // Browser Back / Hash Navigation so planned trips act like real multi-page routes
    window.addEventListener("hashchange", () => {
      const h = window.location.hash || "#/home";
      if (h === "#/trip" && state.activeGuide) {
        setPage("guide");
        setGuideStep("workspace", { fromHistory: true });
      } else if (h === "#/home" || h === "" || h === "#") {
        setPage("guide");
        setGuideStep("place", { fromHistory: true });
      } else if (h.startsWith("#/")) {
        const target = h.slice(2);
        if (["discover", "fares", "trips", "dashboard", "history"].includes(target)) {
          setPage(target);
        }
      }
    });

    // Segmented Navbar Toggles
    document.querySelectorAll(".seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = btn.dataset.page;
        if (p === "guide" && state.guideStep === "workspace") {
          setGuideStep("place");
        }
        setPage(p);
        $("app-menu").hidden = true;
        $("app-menu-toggle")?.setAttribute("aria-expanded", "false");
      });
    });

    // Step 1: "Plan your trip to _____" + Live Place Disambiguation
    const placeInput = $("place-blank-input");
    const suggestBox = $("place-suggestions-box");
    let suggestTimer = null;
    let lastSuggestSeq = 0;

    function hidePlaceSuggestions() {
      if (suggestBox) {
        suggestBox.innerHTML = "";
        suggestBox.classList.remove("is-open");
      }
    }

    function quickPlaceMatches(query) {
      const normalized = query.trim().toLocaleLowerCase();
      return QUICK_PLACE_SUGGESTIONS.filter((place) =>
        place.aliases.some((alias) => alias.startsWith(normalized))
      );
    }

    function renderPlaceSuggestions(items, heading) {
      if (!suggestBox) return;
      suggestBox._items = items;
      suggestBox.innerHTML = `
        <div class="suggest-head">${escapeHtml(heading)}</div>
        ${items.map((place, idx) => `
          <button class="suggest-item" type="button" data-idx="${idx}">
            <div>
              <strong>${escapeHtml(place.short_name)}</strong>
              <span>${escapeHtml(place.subtitle || place.display_name)}</span>
            </div>
            <span class="suggest-type">${escapeHtml(place.place_type || "Place")}</span>
          </button>`).join("")}
      `;
      suggestBox.classList.add("is-open");
    }

    async function fetchPlaceSuggestions(rawVal) {
      const q = (rawVal || "").trim();
      const seq = ++lastSuggestSeq;
      if (q.length < 2 || q.length > 90) {
        hidePlaceSuggestions();
        return;
      }
      const quickMatches = quickPlaceMatches(q);
      if (quickMatches.length) renderPlaceSuggestions(quickMatches, "Quick matches · India");
      else if (suggestBox) {
        suggestBox._items = [];
        suggestBox.innerHTML = `<div class="suggest-head">Searching city and region matches…</div>`;
        suggestBox.classList.add("is-open");
      }
      try {
        const res = await API.suggestPlaces(q, 6);
        if (seq !== lastSuggestSeq) return;
        const liveMatches = res.suggestions || [];
        const seen = new Set(quickMatches.map((place) => place.display_name.toLocaleLowerCase()));
        const merged = [...quickMatches];
        for (const place of liveMatches) {
          const key = String(place.display_name || "").toLocaleLowerCase();
          if (key && !seen.has(key)) {
            seen.add(key);
            merged.push(place);
          }
        }
        if (merged.length) renderPlaceSuggestions(merged.slice(0, 8), "Choose the city or region you mean");
        else if (suggestBox) {
          suggestBox._items = [];
          suggestBox.innerHTML = `<div class="suggest-head">No matches yet. Try a longer city or region name.</div>`;
          suggestBox.classList.add("is-open");
        }
      } catch (_err) {
        if (seq !== lastSuggestSeq) return;
        if (!quickMatches.length && suggestBox) {
          suggestBox._items = [];
          suggestBox.innerHTML = `<div class="suggest-head">Live place search is unavailable. Keep typing the full destination.</div>`;
          suggestBox.classList.add("is-open");
        }
      }
    }

    suggestBox?.addEventListener("click", (e) => {
      const itemBtn = e.target.closest(".suggest-item");
      if (!itemBtn || !suggestBox._items) return;
      const picked = suggestBox._items[Number(itemBtn.dataset.idx)];
      if (!picked) return;
      lastSuggestSeq += 1;
      state.selectedGeo = picked;
      state.placeQuery = picked.display_name;
      if (placeInput) {
        placeInput.value = picked.display_name;
        autoResizeTextarea(placeInput);
        $("place-char-count").textContent = `${placeInput.value.length} / 4000 chars`;
      }
      hidePlaceSuggestions();
      setGuideStep("details");
    });

    placeInput?.addEventListener("input", () => {
      state.selectedGeo = null;
      autoResizeTextarea(placeInput);
      $("place-char-count").textContent = `${placeInput.value.length} / 4000 chars`;
      window.clearTimeout(suggestTimer);
      suggestTimer = window.setTimeout(() => fetchPlaceSuggestions(placeInput.value), 260);
    });
    placeInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        hidePlaceSuggestions();
        $("step-place-form")?.requestSubmit();
      }
    });

    // Delegated Heart Favorite + Curated Destination Cards + Day Expand/Collapse
    document.addEventListener("click", (e) => {
      const heartBtn = e.target.closest(".heart-fav-btn");
      if (heartBtn) {
        e.stopPropagation();
        toggleFavorite(heartBtn.dataset.favId, heartBtn);
        return;
      }
      const destBtn = e.target.closest(".dest-card-trigger[data-place]");
      if (destBtn && placeInput) {
        state.selectedGeo = null;
        placeInput.value = destBtn.dataset.place || "";
        autoResizeTextarea(placeInput);
        $("place-char-count").textContent = `${placeInput.value.length} / 4000 chars`;
        state.placeQuery = placeInput.value.trim();
        hidePlaceSuggestions();
        setGuideStep("details");
        return;
      }
      const collapseBtn = e.target.closest(".day-collapse-btn");
      if (collapseBtn) {
        const targetId = collapseBtn.getAttribute("aria-controls");
        const panel = targetId ? $(targetId) : null;
        if (!panel) return;
        const expanded = collapseBtn.getAttribute("aria-expanded") === "true";
        collapseBtn.setAttribute("aria-expanded", String(!expanded));
        panel.classList.toggle("is-collapsed", expanded);
      }
    });

    document.querySelectorAll(".vibe-chip[data-place]").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (!placeInput) return;
        state.selectedGeo = null;
        placeInput.value = btn.dataset.place || "";
        autoResizeTextarea(placeInput);
        $("place-char-count").textContent = `${placeInput.value.length} / 4000 chars`;
        state.placeQuery = placeInput.value.trim();
        hidePlaceSuggestions();
        setGuideStep("details");
      });
    });

    $("step-place-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const val = (placeInput?.value || "").trim();
      if (!val) {
        showToast("Please fill in where you want to plan your trip.", true);
        return;
      }
      state.placeQuery = val;
      setTravelCategory(inferTravelCategory(val, state.selectedGeo));
      hidePlaceSuggestions();
      setGuideStep("details");
    });

    $("plan-budget")?.addEventListener("input", () => {
      if ($("plan-budget")) $("plan-budget").dataset.userTouched = "1";
      updateFxPreview();
    });
    $("plan-currency")?.addEventListener("change", () => {
      if ($("plan-currency")) $("plan-currency").dataset.userTouched = "1";
      updateFxPreview();
    });

    $("check-feasibility-btn")?.addEventListener("click", async () => {
      const start = $("plan-start-date").value;
      const end = $("plan-end-date").value;
      const budget = Number($("plan-budget").value);
      const travellers = Number($("plan-travellers").value || 1);
      const destText = state.placeQuery || ($("place-blank-input")?.value || "").trim();
      if (!destText) {
        showToast("Please specify your destination first.", true);
        return;
      }
      const effCategory = inferTravelCategory(destText, state.selectedGeo);
      state.travelCategory = effCategory;
      const btn = $("check-feasibility-btn");
      btn.disabled = true;
      btn.textContent = "Checking Feasibility...";
      try {
        const res = await API.checkFeasibility({
          travel_category: effCategory,
          origin: $("plan-origin")?.value?.trim() || "Bengaluru",
          destination: destText,
          destination_country: state.selectedGeo?.country || null,
          destination_city: state.selectedGeo?.city || null,
          start_date: start,
          end_date: end,
          travellers,
          travel_style: $("plan-style")?.value || "standard",
          total_budget: budget,
          currency: ($("plan-currency")?.value || "INR").toUpperCase(),
          preferred_transport: $("plan-transport")?.value || "flexible",
          latitude: state.selectedGeo?.latitude ?? null,
          longitude: state.selectedGeo?.longitude ?? null,
          resolved_label: state.selectedGeo?.display_name ?? null,
        });
        state.lastFeasibility = res.feasibility;
        renderFeasibilityPanel("step2-feasibility-panel", res.feasibility);
        $("step2-feasibility-panel")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
      } catch (err) {
        showToast(err.message, true);
      } finally {
        btn.disabled = false;
        btn.textContent = "🔍 Check Budget Feasibility";
      }
    });

    $("workspace-currency-select")?.addEventListener("change", (e) => {
      state.displayCurrency = (e.target.value || "USD").toUpperCase();
      if (state.activeGuide) {
        const g = state.activeGuide;
        const trip = g.trip || {};
        const baseCurr = (g.budget_breakdown?.currency || trip.currency || "USD").toUpperCase();
        const convTotal = convertCurrency(trip.total_budget || 0, baseCurr, state.displayCurrency);
        $("guide-meta-line").textContent = `${trip.start_date || ""} to ${trip.end_date || ""} | ${trip.number_of_travellers || 2} travelers${trip.travelling_with ? ` | ${trip.travelling_with}` : ""} | Total Budget: ${formatMoney(convTotal, state.displayCurrency)}`;
        renderBudgetStrip(g.budget_breakdown);
        renderBudgetOptimizer(g.budget_breakdown);
        renderDaysGuide(g.days_guide, g.short_destination || trip.destination || "");
        renderGuideHotels(g.hotels, g.short_destination || trip.destination || "");
      }
    });

    $("change-place-btn")?.addEventListener("click", startNewTrip);
    $("new-trip-plan-btn")?.addEventListener("click", startNewTrip);
    $("trips-new-btn")?.addEventListener("click", startNewTrip);

    const syncDurationFromDates = () => {
      const s = $("plan-start-date")?.value;
      const e = $("plan-end-date")?.value;
      const durEl = $("plan-duration-days");
      if (!s || !e || !durEl) return;
      const sd = new Date(s + "T00:00:00");
      const ed = new Date(e + "T00:00:00");
      if (!Number.isNaN(sd.getTime()) && !Number.isNaN(ed.getTime()) && ed >= sd) {
        durEl.value = String(Math.round((ed - sd) / 86400000) + 1);
      }
    };
    const syncEndFromDuration = () => {
      const s = $("plan-start-date")?.value;
      const dur = Number($("plan-duration-days")?.value || 0);
      const endEl = $("plan-end-date");
      if (!s || !endEl || dur < 1) return;
      const sd = new Date(s + "T00:00:00");
      if (!Number.isNaN(sd.getTime())) {
        sd.setDate(sd.getDate() + Math.min(30, dur) - 1);
        endEl.value = sd.toISOString().slice(0, 10);
      }
    };
    $("plan-start-date")?.addEventListener("change", syncDurationFromDates);
    $("plan-end-date")?.addEventListener("change", syncDurationFromDates);
    $("plan-duration-days")?.addEventListener("change", syncEndFromDuration);
    syncDurationFromDates();

    // Step 2: Dates & Budget -> Launch AI Tourist Guide
    $("step-details-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const start = $("plan-start-date").value;
      let end = $("plan-end-date").value;
      const durationVal = Number($("plan-duration-days")?.value || 0);
      if (!end && start && durationVal >= 1) {
        syncEndFromDuration();
        end = $("plan-end-date").value;
      }
      const budget = Number($("plan-budget").value);
      const travellers = Number($("plan-travellers").value || 2);
      const travellingWith = $("plan-companions")?.value || (travellers <= 1 ? "solo" : "friends");

      if (!start || !end) {
        showToast("Please select your travel start and end dates or duration.", true);
        return;
      }
      if (end < start) {
        showToast("End date must be on or after start date.", true);
        return;
      }
      if (!budget || budget <= 0) {
        showToast("Please enter a valid trip budget.", true);
        return;
      }

      const btn = $("plan-submit-btn");
      setGenerateButtonLoading(btn, true);
      startAiGenAnimation();
      try {
        const chosenCurrency = ($("plan-currency")?.value || "INR").toUpperCase();
        const selectedPrefs = Array.from(document.querySelectorAll("#plan-preferences-pills .pref-pill.is-active")).map((p) => p.dataset.pref).filter(Boolean);
        const dietaryVal = ($("plan-dietary")?.value || "").trim();
        const rawPriority = ($("plan-priority")?.value || "").trim();
        const priorityVal = ["cheapest", "best_value", "most_comfortable"].includes(rawPriority) ? rawPriority : null;
        const effQuery = state.placeQuery;
        const effCategory = inferTravelCategory(effQuery, state.selectedGeo);
        state.travelCategory = effCategory;
        const res = await API.planGuidedTrip({
          place_query: effQuery,
          start_date: start,
          end_date: end,
          duration_days: durationVal >= 1 ? durationVal : null,
          total_budget: budget,
          currency: chosenCurrency,
          travellers,
          travelling_with: travellingWith,
          latitude: state.selectedGeo?.latitude ?? null,
          longitude: state.selectedGeo?.longitude ?? null,
          bounding_box: state.selectedGeo?.bounding_box ?? null,
          resolved_label: state.selectedGeo?.display_name ?? null,
          origin: $("plan-origin")?.value?.trim() || "Bengaluru",
          travel_category: effCategory,
          destination_country: state.selectedGeo?.country || null,
          destination_city: state.selectedGeo?.city || null,
          travel_style: $("plan-style")?.value || "standard",
          preferences: selectedPrefs,
          preferred_transport: $("plan-transport")?.value || null,
          accommodation_preference: $("plan-accommodation")?.value || null,
          experience_type: $("plan-experience")?.value || null,
          dietary_preferences: dietaryVal ? [dietaryVal] : [],
          optimization_priority: priorityVal,
          user_id: state.user?.user_id || null,
          user_name: state.user?.name || null,
          gender: state.gender,
        });
        await completeAiGenAnimation();
        applyGuidePayload(res, true);
        if (res.itinerary_generated !== false) {
          showToast("Your budget was validated and your AI Tourist Guide is saved!");
        }
      } catch (err) {
        stopAiGenAnimation();
        showToast(err.message, true);
      } finally {
        setGenerateButtonLoading(btn, false);
      }
    });

    // Step 3: AI Guide Chat
    const chatInput = $("chat-input");
    chatInput?.addEventListener("input", () => {
      autoResizeTextarea(chatInput);
      $("chat-char-count").textContent = `${chatInput.value.length} / 8000`;
    });
    chatInput?.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        $("chat-form")?.requestSubmit();
      }
    });

    $("chat-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      sendChatMessage($("chat-input")?.value);
    });

    $("chat-suggestions")?.addEventListener("click", (e) => {
      const chip = e.target.closest(".suggestion-chip");
      if (chip) {
        sendChatMessage(chip.dataset.prompt);
      }
    });

    // Delegated Saved Trips Events
    $("trips-list")?.addEventListener("change", async (e) => {
      const sel = e.target.closest(".trip-status-select");
      if (!sel) return;
      try {
        await API.updateTrip(sel.dataset.tripId, { status: sel.value });
        showToast(`Trip status updated to ${sel.value}`);
        loadTrips();
      } catch (err) {
        showToast(err.message, true);
      }
    });

    $("trips-list")?.addEventListener("click", async (e) => {
      const btn = e.target.closest(".js-open-trip-guide");
      if (!btn) return;
      btn.disabled = true;
      btn.textContent = "Opening...";
      try {
        const res = await API.loadTripGuide(btn.dataset.tripId, state.user?.user_id);
        applyGuidePayload(res, true);
      } catch (err) {
        showToast(err.message, true);
      } finally {
        btn.disabled = false;
        btn.textContent = "Open in AI Guide";
      }
    });

    // Preferences & History
    document.querySelectorAll(".history-tab").forEach((btn) => {
      btn.addEventListener("click", () => loadHistory(btn.dataset.kind));
    });

    $("history-list")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".js-plan-from-history");
      if (!btn) return;
      const loc = btn.dataset.location || "";
      if ($("place-blank-input")) {
        $("place-blank-input").value = loc;
        autoResizeTextarea($("place-blank-input"));
      }
      state.placeQuery = loc;
      setPage("guide");
      setGuideStep("details");
    });

    $("prefs-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!state.user) return;
      try {
        await API.savePreferences({
          user_id: state.user.user_id,
          preferred_location: $("pref-location").value.trim(),
          preferred_hotel_rating: Number($("pref-rating").value),
          budget_per_night: Number($("pref-budget").value),
          preferred_hotel_type: $("pref-type").value,
        });
        showToast("Travel preferences saved to MongoDB Atlas!");
      } catch (err) {
        showToast(err.message, true);
      }
    });

    // Global Places Discovery Events
    let discoverSuggestTimer = null;
    $("discover-location")?.addEventListener("input", () => {
      state.discoverLat = null;
      state.discoverLon = null;
      const q = $("discover-location")?.value?.trim() || "";
      window.clearTimeout(discoverSuggestTimer);
      const box = $("discover-suggestions-box");
      if (q.length < 2) {
        if (box) { box.innerHTML = ""; box.classList.remove("is-open"); }
        return;
      }
      discoverSuggestTimer = window.setTimeout(async () => {
        try {
          const res = await API.suggestPlaces(q, 6);
          const list = res.suggestions || [];
          if (!box) return;
          if (!list.length) {
            box.innerHTML = "";
            box.classList.remove("is-open");
            return;
          }
          box.classList.add("is-open");
          box.innerHTML = list
            .map(
              (item) => `
              <button class="suggest-item js-discover-suggest" type="button" data-label="${escapeHtml(item.display_name)}" data-lat="${item.latitude}" data-lon="${item.longitude}">
                <strong>${escapeHtml(item.short_name)}</strong>
                <span>${escapeHtml(item.subtitle || item.display_name)}</span>
              </button>`
            )
            .join("");
        } catch (_err) {
          // Optional autocomplete
        }
      }, 280);
    });

    $("discover-suggestions-box")?.addEventListener("click", (e) => {
      const btn = e.target.closest(".js-discover-suggest");
      if (!btn) return;
      if ($("discover-location")) $("discover-location").value = btn.dataset.label || "";
      $("discover-suggestions-box")?.classList.remove("is-open");
      runGlobalPlacesDiscovery({
        location: btn.dataset.label,
        lat: Number(btn.dataset.lat),
        lon: Number(btn.dataset.lon),
        page: 1,
      });
    });

    $("discover-search-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      $("discover-suggestions-box")?.classList.remove("is-open");
      runGlobalPlacesDiscovery({ page: 1, clearCoords: false, clearBbox: true });
    });

    $("discover-ask-form")?.addEventListener("submit", (e) => {
      e.preventDefault();
      const q = $("discover-ai-question")?.value?.trim() || "";
      if (!q) {
        showToast("Enter a question like 'Find every waterfall around this location'.", true);
        return;
      }
      runGlobalPlacesDiscovery({ page: 1, ai_query: q, recommend: true, clearCoords: false, clearBbox: false });
    });

    document.querySelectorAll(".js-discover-ask-chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        const q = btn.dataset.q || "";
        if ($("discover-ai-question")) $("discover-ai-question").value = q;
        runGlobalPlacesDiscovery({ page: 1, ai_query: q, recommend: true, clearCoords: false, clearBbox: false });
      });
    });

    $("discover-radius")?.addEventListener("change", () => {
      runGlobalPlacesDiscovery({ page: 1, clearCoords: false, clearBbox: true });
    });

    $("discover-ai-btn")?.addEventListener("click", () => {
      runGlobalPlacesDiscovery({ page: 1, recommend: true, clearCoords: false, clearBbox: false });
    });

    $("discover-sort")?.addEventListener("change", () => {
      runGlobalPlacesDiscovery({ page: 1, clearCoords: false });
    });

    $("discover-current-loc-btn")?.addEventListener("click", () => {
      if (!navigator.geolocation) {
        showToast("Geolocation is unavailable in this browser. Enter coordinates or city manually.", true);
        return;
      }
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          runGlobalPlacesDiscovery({
            location: `${pos.coords.latitude.toFixed(4)}, ${pos.coords.longitude.toFixed(4)}`,
            lat: pos.coords.latitude,
            lon: pos.coords.longitude,
            page: 1,
          });
        },
        () => showToast("Location permission denied. Enter city or coordinates manually.", true),
        { timeout: 8000 }
      );
    });

    $("discover-view-toggle")?.addEventListener("click", (e) => {
      const stage = $("discover-stage");
      if (!stage) return;
      const modes = ["split", "map", "list"];
      const labels = { split: "View: Map + List", map: "View: Map Only", list: "View: List Only" };
      const cur = stage.dataset.view || "split";
      const next = modes[(modes.indexOf(cur) + 1) % modes.length];
      stage.dataset.view = next;
      e.currentTarget.textContent = labels[next];
      if (next !== "list" && state.discoverLastPayload) {
        renderDiscoverPayload(state.discoverLastPayload);
      }
    });

    document.querySelectorAll(".js-discover-city").forEach((btn) => {
      btn.addEventListener("click", () => {
        if ($("discover-location")) $("discover-location").value = btn.dataset.loc || "";
        runGlobalPlacesDiscovery({ location: btn.dataset.loc, page: 1 });
      });
    });

    $("discover-category-pills")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-cat]");
      if (!btn) return;
      document.querySelectorAll("#discover-category-pills [data-cat]").forEach((b) => {
        b.classList.toggle("is-active", b === btn);
      });
      runGlobalPlacesDiscovery({ category: btn.dataset.cat || "all", page: 1, clearCoords: false });
    });

    $("discover-results-grid")?.addEventListener("click", (e) => {
      const focusBtn = e.target.closest(".js-discover-focus[data-pid]");
      if (focusBtn) {
        state.discoverMapInstance?.focusPlace(focusBtn.dataset.pid);
        $("discover-map-wrap")?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        return;
      }
      const planBtn = e.target.closest(".js-discover-plan[data-place]");
      if (planBtn) {
        const placeText = planBtn.dataset.place || "";
        state.placeQuery = placeText;
        if ($("place-blank-input")) $("place-blank-input").value = placeText;
        setPage("guide");
        setGuideStep("details");
      }
    });

    $("discover-pagination")?.addEventListener("click", (e) => {
      if (e.target.closest("#discover-prev-page")) {
        runGlobalPlacesDiscovery({ page: Math.max(1, (state.discoverPage || 1) - 1), clearCoords: false });
      } else if (e.target.closest("#discover-next-page")) {
        runGlobalPlacesDiscovery({ page: (state.discoverPage || 1) + 1, clearCoords: false });
      }
    });
  }

  window.LayaSelectDestinationFromIntro = function (placeQuery) {
    if (!placeQuery) return;
    const placeInput = $("place-blank-input");
    state.selectedGeo = null;
    state.placeQuery = placeQuery;
    if (placeInput) {
      placeInput.value = placeQuery;
      autoResizeTextarea(placeInput);
      if ($("place-char-count")) {
        $("place-char-count").textContent = `${placeInput.value.length} / 4000 chars`;
      }
    }
    if (state.user) {
      setPage("guide");
      setGuideStep("details");
      showToast("Destination selected from 3D Universe!");
    } else {
      showToast("Sign in to continue planning your selected destination!");
    }
  };

  document.addEventListener("DOMContentLoaded", () => {
    const start = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const end = new Date(Date.now() + 10 * 86400000).toISOString().slice(0, 10);
    if ($("plan-start-date")) $("plan-start-date").value = start;
    if ($("plan-end-date")) $("plan-end-date").value = end;

    loadVoicePrefs();
    bindEvents();
    populateVoiceLanguageCatalog();
    syncFavoriteButtons();
    initScrollAndParallaxAnimations();
    bootstrapAuth();
  });
})();
