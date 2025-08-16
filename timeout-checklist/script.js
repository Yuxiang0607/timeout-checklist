// ======= 你原本的資料 =======
const checklist = [
  { title: "Timeout Initiation", items: [
    "Is everyone ready to begin the timeout?",
    "Do we have the consent for in front of us?"
  ]},
  { title: "Team Introduction", items: [
    "Please introduce yourselves.",
    "Is the attending physician present?",
    "Who is the anesthesia attending?",
    "What are the names and roles of the other team members?"
  ]},
  { title: "Patient Identification", items: [
    "What is your full name?",
    "What is your date of birth?",
    "What is your Medical Record Number?"
  ]},
  { title: "Surgical Consent Verification", items: [
    "Is the consent form signed?",
    "What surgery and/or block is being performed?",
    "Which side?",
    "Is it marked?"
  ]},
  { title: "Local Anesthetic Plan", items: [
    "Which local anesthetic will be used?",
    "What is the intended concentration?",
    "What is the intended volume?"
  ]},
  { title: "Patient Medical Considerations", items: [
    "Are you currently taking any anticoagulants?",
    "Do you have any clotting disorders?",
    "Do you have any known drug allergies?",
    "Do you have a history of systemic neuropathy and/or neuropathy at the surgical site?"
  ]},
  { title: "Monitoring System Check", items: [
    "Is NIBP monitoring ready?",
    "Is ECG monitoring ready?",
    "Is SpO₂ ready?",
    "Is EtCO₂ monitoring ready?"
  ]},
  { title: "Additional Concerns", items: [
    "Does anyone have any other question or concern?"
  ]},
  { title: "Timeout Completion", items: [
    "Timeout completed."
  ]}
];
const aliasMap = {
  "Is NIBP monitoring ready?": ["nibp", "n i b p", "an ibp", "nbp", "n-i-b-p"],
  "Is ECG monitoring ready?": ["ecg", "e c g", "easy g", "e-c-g"],
  "Is SpO₂ ready?": ["spo2", "s p o 2", "sp o2", "s-p-o-2", "spo₂", "s p o two"],
  "Is EtCO₂ monitoring ready?": ["etco2", "e t c o 2", "e-t-c-o-2", "et co2", "etco₂", "e t c o two"],
  "Timeout completed.": [
    "timeout completed", "time out completed", "timeout is completed", "time out is completed",
    "timeout complete", "time out complete", "timeout has completed", "time out has completed",
    "completed"
  ]
};
const timeoutLine = "Timeout completed.";

// ======= 畫面渲染 =======
const checklistDiv = document.getElementById('checklist');
checklist.forEach((group, gIdx) => {
  const groupDiv = document.createElement('div');
  groupDiv.className = 'group';

  const titleDiv = document.createElement('div');
  titleDiv.className = 'group-title';
  titleDiv.textContent = group.title;
  groupDiv.appendChild(titleDiv);

  const ul = document.createElement('div');
  ul.className = 'item-list';
  group.items.forEach((text, iIdx) => {
    const row = document.createElement('div');
    row.className = 'item-row';
    row.setAttribute('data-group', gIdx);
    row.setAttribute('data-item', iIdx);

    const span = document.createElement('span');
    span.className = 'item-text';
    span.textContent = text;

    const dot = document.createElement('span');
    dot.className = 'red-dot';

    row.appendChild(span);
    row.appendChild(dot);

    ul.appendChild(row);
  });
  groupDiv.appendChild(ul);
  checklistDiv.appendChild(groupDiv);
});

// ======= 元件 =======
const startBtn = document.getElementById('startBtn');
const stopBtn = document.getElementById('stopBtn');
const downloadLink = document.getElementById('downloadLink');
const itemRows = document.querySelectorAll('.item-row');
const allSentences = checklist.flatMap(g => g.items);

// ======= 錄音與上傳（改用 OpenAI 後端） =======
const BACKEND_URL = 'http://localhost:3001/transcribe'; // 依你的後端位置調整

let mediaRecorder;
let recStream;
let isListening = false;
let fullSessionChunks = []; // 保存整段音檔（給醫院存檔）

async function startListening() {
  if (!navigator.mediaDevices?.getUserMedia) {
    alert('Your browser does not support audio recording.');
    return;
  }
  recStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  // webm 兼容性最好；若是 Safari 可能需要 audio/mp4
  mediaRecorder = new MediaRecorder(recStream, { mimeType: 'audio/webm' });

  fullSessionChunks = [];
  downloadLink.style.display = 'none';

  mediaRecorder.ondataavailable = async (e) => {
    if (!e.data || e.data.size === 0) return;
    // 1) 保存整段音訊
    fullSessionChunks.push(e.data);
    // 2) 這一段丟到後端做轉寫
    if (isListening) {
      await sendChunkToSTT(e.data);
    }
  };

  mediaRecorder.onstop = () => {
    const blob = new Blob(fullSessionChunks, { type: 'audio/webm' });
    const url = URL.createObjectURL(blob);
    downloadLink.href = url;
    downloadLink.style.display = 'inline-block';
  };

  // 每 2500ms 切一段（會觸發 ondataavailable）
  mediaRecorder.start(2500);
  isListening = true;
}

async function stopListening() {
  isListening = false;
  if (mediaRecorder && mediaRecorder.state !== 'inactive') {
    mediaRecorder.stop();
  }
  if (recStream) {
    recStream.getTracks().forEach(t => t.stop());
  }
}

async function sendChunkToSTT(blob) {
  try {
    const form = new FormData();
    form.append('audio', blob, 'chunk.webm');
    const resp = await fetch(BACKEND_URL, { method: 'POST', body: form });
    const data = await resp.json();
    if (data?.text) {
      handleRecognizedText(data.text);
    }
  } catch (err) {
    console.error('STT error:', err);
  }
}

// ======= 轉寫結果 → 你的比對邏輯（原封保留） =======
function handleRecognizedText(text) {
  const saidRaw = text.trim();
  const said = saidRaw.toLowerCase();
  let matchedIdx = -1;

  // 1) aliasMap
  for (let idx = 0; idx < allSentences.length; idx++) {
    const ref = allSentences[idx];
    if (aliasMap[ref]) {
      for (let alias of aliasMap[ref]) {
        if (said === alias || said.replace(/[.?!]/g, '') === alias) {
          matchedIdx = idx;
          break;
        }
      }
      if (matchedIdx !== -1) break;
    }
  }
  // 2) Timeout completed（關鍵詞）
  if (matchedIdx === -1) {
    const tIdx = allSentences.findIndex(s => s === timeoutLine);
    if (tIdx !== -1 && said.includes("timeout") && said.includes("complete")) {
      matchedIdx = tIdx;
    }
  }
  // 3) 完全相等（去標點）
  if (matchedIdx === -1) {
    for (let idx = 0; idx < allSentences.length; idx++) {
      const ref = allSentences[idx].toLowerCase().replace(/[.?!]/g, '');
      if (said.replace(/[.?!]/g, '') === ref) {
        matchedIdx = idx;
        break;
      }
    }
  }
  // 4) 相似度／編輯距離
  if (matchedIdx === -1) {
    let bestIdx = -1, bestScore = 0;
    allSentences.forEach((s, idx) => {
      let ref = s.toLowerCase().replace(/[.?!]/g, '');
      let sim = stringSimilarity(said.replace(/[.?!]/g, ''), ref);
      let lev = levenshtein(said.replace(/[.?!]/g, ''), ref);
      let ratio = lev / Math.max(ref.length, 1);
      if (sim > bestScore && (sim >= 0.7 || ratio <= 0.2)) {
        bestScore = sim;
        bestIdx = idx;
      }
    });
    if (bestScore >= 0.7) matchedIdx = bestIdx;
  }

  if (matchedIdx !== -1) {
    const matchedRow = itemRows[matchedIdx];
    const dot = matchedRow.querySelector('.red-dot');
    dot.classList.add('green-dot');
    startBtn.textContent = "🎙️ Recognizing... (Click Stop to End)";

    // 若最後一句被說出，檢查是否有未完成
    if (matchedIdx === allSentences.length - 1) {
      let unchecked = [];
      for (let i = 0; i < itemRows.length - 1; i++) {
        if (!itemRows[i].querySelector('.red-dot').classList.contains('green-dot')) {
          unchecked.push(itemRows[i].querySelector('.item-text').textContent);
        }
      }
      if (unchecked.length > 0) {
        speak(unchecked, null, { rate: 0.95, delay: 900 });
      }
    }
    checkAutoTimeoutAnnounce();
  }
}

// ======= Start / Stop 按鈕控制 =======
startBtn.onclick = async () => {
  if (isListening) return;
  startBtn.disabled = true;
  stopBtn.style.display = '';
  startBtn.textContent = "🎙️ Recognizing... (Click Stop to End)";
  // 重置燈號與下載連結
  itemRows.forEach(row => row.querySelector('.red-dot').classList.remove('green-dot'));
  downloadLink.style.display = "none";
  await startListening();
};

stopBtn.onclick = async () => {
  await stopListening();
  startBtn.disabled = false;
  stopBtn.style.display = 'none';
  startBtn.textContent = "🎤 Start Recognition";
  announceUnfinishedItems();
};

// ======= 自動 announce Timeout completed（全部完成時） =======
function checkAutoTimeoutAnnounce() {
  const total = itemRows.length;
  let allChecked = true;
  for (let i = 0; i < total - 1; i++) {
    if (!itemRows[i].querySelector('.red-dot').classList.contains('green-dot')) {
      allChecked = false;
      break;
    }
  }
  const timeoutRow = itemRows[total - 1];
  if (allChecked && !timeoutRow.querySelector('.red-dot').classList.contains('green-dot')) {
    speak("Timeout completed.", () => {
      timeoutRow.querySelector('.red-dot').classList.add('green-dot');
    }, { rate: 0.95 });
    setTimeout(() => {
      timeoutRow.querySelector('.red-dot').classList.add('green-dot');
    }, 1200);
  }
}

// ======= 停止時唸未完成項目 =======
function announceUnfinishedItems() {
  let uncheckList = [];
  for (let i = 0; i < itemRows.length - 1; i++) {
    if (!itemRows[i].querySelector('.red-dot').classList.contains('green-dot')) {
      uncheckList.push(itemRows[i].querySelector('.item-text').textContent);
    }
  }
  if (uncheckList.length > 0) {
    speak(uncheckList, null, { rate: 0.95, delay: 900 });
  }
}

// ======= 工具：Jaccard 與 Levenshtein =======
function stringSimilarity(a, b) {
  a = a.split(/\s+/);
  b = b.split(/\s+/);
  let setA = new Set(a), setB = new Set(b);
  let intersection = new Set([...setA].filter(x => setB.has(x)));
  let union = new Set([...setA, ...setB]);
  return union.size === 0 ? 0 : intersection.size / union.size;
}
function levenshtein(a, b) {
  if (a === b) return 0;
  const matrix = [];
  const lenA = a.length, lenB = b.length;
  for (let i = 0; i <= lenA; i++) matrix[i] = [i];
  for (let j = 0; j <= lenB; j++) matrix[0][j] = j;
  for (let i = 1; i <= lenA; i++) {
    for (let j = 1; j <= lenB; j++) {
      matrix[i][j] = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
    }
  }
  return matrix[lenA][lenB];
}

// ======= 簡單的 TTS（較慢、句與句間有間隔） =======
function speak(text, callback, options = {}) {
  if ('speechSynthesis' in window) {
    const rate = options.rate || 0.95;
    const delay = options.delay || 800; // ms
    let sentences = Array.isArray(text) ? text : text.split(/\. +/).filter(Boolean);
    let idx = 0;
    function speakNext() {
      if (idx >= sentences.length) { if (callback) callback(); return; }
      let s = sentences[idx].trim();
      if (!s) { idx++; speakNext(); return; }
      const utter = new SpeechSynthesisUtterance(s);
      utter.lang = "en-US";
      utter.rate = rate;
      window.speechSynthesis.speak(utter);
      utter.onend = () => { idx++; setTimeout(speakNext, delay); };
    }
    speakNext();
  } else if (callback) {
    callback();
  }
}
