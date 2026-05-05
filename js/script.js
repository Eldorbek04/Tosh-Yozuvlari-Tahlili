
// ══════════════════════════════════════════
//  SOZLAMALAR — faqat shu yerni o'zgartiring
// ══════════════════════════════════════════
const GROQ_API_KEY = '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'; // <-- o'z kalitingizni kiriting

// ══════════════════════════════════════════
pdfjsLib.GlobalWorkerOptions.workerSrc =
    'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

let imgFile = null;
let pdfText = '';   // extracted PDF text
let fullResult = '';  // full AI result for TTS

// ── PDF ──
document.getElementById('pdfFileInput').addEventListener('change', async e => {
    const f = e.target.files[0];
    if (!f) return;
    document.getElementById('pdfName').textContent = f.name;
    document.getElementById('pdfStatus').textContent = '— o\'qilmoqda...';
    document.getElementById('pdfStatus').className = 'pdf-none';
    try {
        pdfText = await extractPDF(f);
        document.getElementById('pdfStatus').textContent = '✓ tayyor';
        document.getElementById('pdfStatus').className = 'pdf-loaded';
    } catch {
        document.getElementById('pdfStatus').textContent = '✗ xato';
        pdfText = '';
    }
});

async function extractPDF(file) {
    const buf = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: buf }).promise;
    const pages = Math.min(pdf.numPages, 40);
    let out = '';
    for (let i = 1; i <= pages; i++) {
        const pg = await pdf.getPage(i);
        const ct = await pg.getTextContent();
        out += ct.items.map(s => s.str).join(' ') + '\n';
    }
    return out.slice(0, 12000);
}

// ── IMAGE ──
const dropZone = document.getElementById('dropZone');
const imgInput = document.getElementById('imgInput');

dropZone.addEventListener('dragover', e => { e.preventDefault(); dropZone.classList.add('over'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('over'));
dropZone.addEventListener('drop', e => {
    e.preventDefault(); dropZone.classList.remove('over');
    const f = e.dataTransfer.files[0];
    if (f && f.type.startsWith('image/')) loadImage(f);
});
imgInput.addEventListener('change', e => { if (e.target.files[0]) loadImage(e.target.files[0]); });

function loadImage(f) {
    imgFile = f;
    const reader = new FileReader();
    reader.onload = ev => {
        document.getElementById('previewImg').src = ev.target.result;
        document.getElementById('imgWrap').style.display = 'block';
    };
    reader.readAsDataURL(f);
    document.getElementById('analyzeBtn').disabled = false;
    hideErr();
}

// ── ANALYZE ──
async function analyze() {
    if (!imgFile) return;
    hideErr();
    showSpinner('Rasm tahlil qilinmoqda...');
    document.getElementById('resultCard').style.display = 'none';
    document.getElementById('analyzeBtn').disabled = true;

    try {
        const b64 = await toBase64(imgFile);
        const mime = imgFile.type || 'image/jpeg';

        // ── 1. Vision call: tarix + ma'no ──
        const visionResp = await groq({
            model: 'meta-llama/llama-4-scout-17b-16e-instruct',
            messages: [{
                role: 'user',
                content: [
                    { type: 'image_url', image_url: { url: `data:${mime};base64,${b64}` } },
                    {
                        type: 'text', text: `Siz qadimgi yozuvlar mutaxassisisiz. Ushbu tosh yozuvi rasmini tahlil qiling manosini o'qilishini ko'rsating va O'ZBEKcha javob bering.

            1. TARIX: Bu yozuv qaysi davr va sivilizatsiyaga tegishli? Yozuv turi nima (mixxat, iyeroglif, runa, fors, arab, va h.k.)? Taxminiy yil va joy.
            2. MANO: Yozuvdagi belgilar, so'zlar va ramzlarning ma'nosi. Agar mumkin bo'lsa to'liq tarjima.
            3. AHAMIYAT: Bu yozuvning ilmiy va tarixiy qiymati.

            Batafsil va ilmiy tarzda yozing.` }
                            ]
            }],
            max_tokens: 1800
        });

        fullResult = visionResp;

        // ── 2. PDF excerpt search (agar PDF bo'lsa) ──
        let excerpt = '';
        if (pdfText.trim().length > 100) {
            showSpinner('Kitobdan tegishli qism qidirilmoqda...');
            const searchResp = await groq({
                model: 'llama-3.3-70b-versatile',
                messages: [{
                    role: 'user',
                    content: `Quyida qadimgi tosh yozuvi tahlili berilgan:

                    ${fullResult.slice(0, 800)}

                    Quyida kitob matni:
                    ${pdfText}

                    Vazifa: Kitob matnidan yuqoridagi tosh yozuviga eng oid bo'lgan parchani toping va so'zma-so'z ko'chiring (200-400 so'z). Faqat matni yozing, hech qanday izoh qo'shmang. Agar kitobda oid ma'lumot yo'q bo'lsa "TOPILMADI" deb yozing.`
                                    }],
                max_tokens: 800
            });
            if (!searchResp.includes('TOPILMADI')) excerpt = searchResp;
        }

        // ── RENDER ──
        hideSpinner();
        renderResult(fullResult, excerpt);

    } catch (err) {
        hideSpinner();
        showErr('❌ Xato: ' + err.message);
    }
    document.getElementById('analyzeBtn').disabled = false;
}

function renderResult(text, excerpt) {
    // simple formatting
    const html = text
        .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.+?)\*/g, '<em>$1</em>')
        .replace(/\n/g, '<br>');

    document.getElementById('resultBody').innerHTML = html;

    if (excerpt) {
        document.getElementById('excerptBox').style.display = 'block';
        document.getElementById('excerptText').textContent = excerpt;
    } else {
        document.getElementById('excerptBox').style.display = 'none';
    }

    document.getElementById('resultCard').style.display = 'block';
    document.getElementById('resultCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ── GROQ FETCH ──
async function groq({ model, messages, max_tokens = 1000 }) {
    const resp = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${GROQ_API_KEY}`,
            'Content-Type': 'application/json'
        },
        body: JSON.stringify({ model, messages, max_tokens, temperature: 0.4 })
    });
    if (!resp.ok) {
        const e = await resp.json().catch(() => ({}));
        throw new Error(e.error?.message || `HTTP ${resp.status}`);
    }
    const d = await resp.json();
    return d.choices?.[0]?.message?.content || '';
}

// ── AUDIO TTS ──
let ttsUtter = null;

function speak() {
    stopSpeak();
    const text = (fullResult || '').replace(/<[^>]*>/g, '').trim();
    if (!text) { document.getElementById('audioStatus').textContent = 'O\'qiladigan matn yo\'q'; return; }

    ttsUtter = new SpeechSynthesisUtterance(text);
    ttsUtter.lang = 'ru-RU'; // eng yaqin ishlaydigani — o'zbek TTS ko'p brauzerlarda yo'q
    ttsUtter.rate = 0.88;
    ttsUtter.pitch = 0.95;

    ttsUtter.onstart = () => { document.getElementById('audioStatus').textContent = '🔊 O\'qilmoqda...'; };
    ttsUtter.onend = () => { document.getElementById('audioStatus').textContent = '✓ Tugadi'; };
    ttsUtter.onerror = () => { document.getElementById('audioStatus').textContent = '⚠ Audio xatolik'; };

    speechSynthesis.speak(ttsUtter);
}

function stopSpeak() {
    speechSynthesis.cancel();
    document.getElementById('audioStatus').textContent = '';
}

// ── HELPERS ──
function toBase64(file) {
    return new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = e => res(e.target.result.split(',')[1]);
        r.onerror = rej;
        r.readAsDataURL(file);
    });
}

function showSpinner(msg) {
    document.getElementById('spinMsg').textContent = msg;
    document.getElementById('spinnerCard').style.display = 'block';
}
function hideSpinner() { document.getElementById('spinnerCard').style.display = 'none'; }
function showErr(msg) {
    const el = document.getElementById('mainErr');
    el.textContent = msg; el.style.display = 'block';
}
function hideErr() { document.getElementById('mainErr').style.display = 'none'; }