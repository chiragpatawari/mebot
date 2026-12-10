const leftEye = document.getElementById('leftEye');
const rightEye = document.getElementById('rightEye');
const statusEl = document.getElementById('status');
const subtitleEl = document.getElementById('subtitle');
const talkBtn = document.getElementById('talkBtn');
const textInput = document.getElementById('textInput');
const incompleteBtn = document.getElementById('incompleteBtn');
const muteBtn = document.getElementById('muteBtn');

let chatHistory = [], isBusy = false, preferredVoice = null;
let currentAbortController = null, currentRecognition = null;
let lastSpokenChunk = "", wasInterruptedForMore = false;
let isMuted = localStorage.getItem('manik_muted') === 'true';

function updateMuteUI() {
  muteBtn.textContent = isMuted ? '🔇' : '🔊';
  muteBtn.classList.toggle('muted', isMuted);
}
updateMuteUI();

function toggleMute() {
  isMuted = !isMuted;
  localStorage.setItem('manik_muted', isMuted);
  updateMuteUI();
  if (isMuted) {
    window.speechSynthesis.cancel();
    if (leftEye.classList.contains('speaking')) {
      setMood('', 'Muted — Tap Mic or Type to chat');
      showIncompleteButton(false);
    }
  }
}

function loadVoices() {
  const voices = window.speechSynthesis.getVoices();
  preferredVoice = voices.find(v => v.lang === 'en-IN') || voices.find(v => v.lang.startsWith('en-')) || null;
}
window.speechSynthesis.onvoiceschanged = loadVoices;
loadVoices();

function setMood(mood, text) {
  leftEye.className = 'eye ' + mood;
  rightEye.className = 'eye ' + mood;
  statusEl.textContent = text;
}

function showIncompleteButton(show) {
  incompleteBtn.style.display = show ? 'block' : 'none';
}

function speak(text) {
  return new Promise((resolve) => {
    window.speechSynthesis.cancel();
    if (wasInterruptedForMore) return resolve();
    subtitleEl.textContent = text;
    if (isMuted) {
      showIncompleteButton(false);
      setMood('', 'Muted — Tap Mic or Type to chat');
      return resolve();
    }
    setMood('speaking', 'Manik is speaking...');
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-IN';
    if (preferredVoice) u.voice = preferredVoice;
    u.onend = () => {
      showIncompleteButton(false);
      if (!wasInterruptedForMore) setMood('', 'Tap Mic or Type to chat again');
      resolve();
    };
    u.onerror = () => { showIncompleteButton(false); resolve(); };
    window.speechSynthesis.speak(u);
  });
}

async function askManik(msg) {
  setMood('thinking', 'Manik is thinking...');
  showIncompleteButton(true);
  chatHistory.push({ role: "user", parts: [{ text: msg }] });
  currentAbortController = new AbortController();
  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ contents: chatHistory }),
      signal: currentAbortController.signal
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Server Error");
    const reply = data.candidates?.[0]?.content?.parts?.[0]?.text || data.reply;
    chatHistory.push({ role: "model", parts: [{ text: reply }] });
    return reply;
  } catch (err) {
    chatHistory.pop();
    if (err.name === "AbortError") return null;
    return "Error: " + err.message;
  } finally {
    currentAbortController = null;
  }
}

function continueIncompleteSentence() {
  wasInterruptedForMore = true;
  if (currentAbortController) currentAbortController.abort();
  window.speechSynthesis.cancel();
  if (currentRecognition) { try { currentRecognition.abort(); } catch (e) {} }
  isBusy = false;
  showIncompleteButton(false);
  startListening(lastSpokenChunk);
}

async function processUserMessage(msg) {
  isBusy = true;
  wasInterruptedForMore = false;
  lastSpokenChunk = msg;
  subtitleEl.textContent = `You: "${msg}"`;
  const reply = await askManik(msg);
  if (reply && !wasInterruptedForMore) {
    await speak(reply);
    lastSpokenChunk = "";
  }
  showIncompleteButton(false);
  isBusy = false;
}

async function sendTypedMessage() {
  if (isBusy) return;
  const msg = textInput.value.trim();
  if (!msg) return;
  textInput.value = "";
  await processUserMessage(msg);
}

function startListening(previousPrefix = "") {
  if (isBusy) return;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return alert("Please open this page in Google Chrome.");
  const rec = new SR();
  currentRecognition = rec;
  rec.lang = 'en-IN';
  rec.continuous = false;
  rec.interimResults = true;
  rec.maxAlternatives = 3;
  let finalTranscript = "", silenceTimer = null, manualInterrupt = false;

  rec.onstart = () => {
    isBusy = true;
    wasInterruptedForMore = false;
    talkBtn.classList.add('listening');
    talkBtn.textContent = "Listening...";
    setMood('listening', previousPrefix ? 'Listening for rest of sentence...' : 'Manik is listening...');
    subtitleEl.textContent = previousPrefix ? `You: "${previousPrefix} ..."` : "";
  };

  rec.onresult = (e) => {
    clearTimeout(silenceTimer);
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      if (e.results[i].isFinal) finalTranscript += e.results[i][0].transcript + " ";
      else interim += e.results[i][0].transcript;
    }
    const newPart = (finalTranscript + interim).trim();
    const combined = previousPrefix ? `${previousPrefix} ${newPart}`.trim() : newPart;
    lastSpokenChunk = combined;
    subtitleEl.textContent = `You: "${combined}"`;
    silenceTimer = setTimeout(() => rec.stop(), 1800);
  };

  rec.onerror = (e) => {
    clearTimeout(silenceTimer);
    if (wasInterruptedForMore || e.error === 'aborted') { manualInterrupt = true; return; }
    isBusy = false;
    talkBtn.classList.remove('listening');
    talkBtn.textContent = "🎤 Talk to Manik";
    setMood('', 'Tap Mic or Type to try again');
    if (e.error === 'not-allowed') alert("Please allow Microphone permission in Chrome.");
    else if (e.error === 'no-speech') {
      if (previousPrefix) processUserMessage(previousPrefix);
      else subtitleEl.textContent = "I didn't hear anything, buddy. Try again or type below.";
    } else subtitleEl.textContent = "Mic error: " + e.error;
  };

  rec.onend = async () => {
    clearTimeout(silenceTimer);
    currentRecognition = null;
    talkBtn.classList.remove('listening');
    talkBtn.textContent = "🎤 Talk to Manik";
    if (manualInterrupt || wasInterruptedForMore) return;
    const newPart = finalTranscript.trim();
    const full = previousPrefix ? `${previousPrefix} ${newPart}`.trim() : (newPart || subtitleEl.textContent.replace(/^You:\s*"|"$/g, "").trim());
    if (full && !full.startsWith("I didn't hear") && !full.startsWith("Mic error")) await processUserMessage(full);
    else { isBusy = false; setMood('', 'Tap Mic or Type to chat'); }
  };

  rec.start();
}
