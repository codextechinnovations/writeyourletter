import { useState, useEffect, useRef } from 'react';
import './App.css';
import api, { tokenManager, authService, aiService } from './services/api';

const delay = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const OCR_API_KEY = 'helloworld';
async function extractTextFromImage(imageBase64) {
  try {
    const formData = new FormData();
    formData.append('base64Image', imageBase64);
    formData.append('language', 'eng');
    const response = await fetch(`https://api.ocr.space/parse/image`, {
      method: 'POST',
      headers: { 'apikey': OCR_API_KEY },
      body: formData,
    });
    const data = await response.json();
    if (data.IsError) throw new Error(data.ErrorMessage[0]);
    return data.ParsedResults[0]?.ParsedText || '';
  } catch (error) { console.error('OCR Error:', error); throw error; }
}

async function extractTextFromFile(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const base64 = e.target.result.split(',')[1];
        const text = await extractTextFromImage(`data:image/png;base64,${base64}`);
        resolve(text);
      } catch (err) { reject(err); }
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

const INDIAN_LANGUAGES = [
  { code: 'en', name: 'English', native: 'English' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी' },
  { code: 'bn', name: 'Bengali', native: 'বাংলা' },
  { code: 'te', name: 'Telugu', native: 'తెలుగు' },
  { code: 'mr', name: 'Marathi', native: 'मराठी' },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்' },
  { code: 'ur', name: 'Urdu', native: 'اردو' },
  { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી' },
  { code: 'kn', name: 'Kannada', native: 'ಕನ್ನಡ' },
  { code: 'ml', name: 'Malayalam', native: 'മലയാളം' },
  { code: 'pa', name: 'Punjabi', native: 'ਪੰਜਾਬੀ' },
  { code: 'as', name: 'Assamese', native: 'অসমীয়া' },
  { code: 'or', name: 'Odia', native: 'ଓଡ଼ିଆ' },
  { code: 'ne', name: 'Nepali', native: 'नेपाली' },
  { code: 'kok', name: 'Konkani', native: 'कोंकणी' },
  { code: 'doi', name: 'Dogri', native: 'डोगरी' },
  { code: 'sa', name: 'Santali', native: 'संताली' },
  { code: 'ks', name: 'Kashmiri', native: 'کٲشُر' },
  { code: 'mni', name: 'Manipuri', native: 'মণিপুরী' },
  { code: 'sa_lit', name: 'Sanskrit', native: 'संस्कृत' },
];

const LETTER_TYPES = [
  'Formal Letter', 'Business Letter', 'Application/Request',
  'Complaint Letter', 'Personal Letter', 'Letter to Editor',
  'Cover Letter', 'Order Letter',
];

async function generateLetter(prompt, targetLanguage, letterType) {
  try {
    const result = await aiService.generateLetter(prompt, targetLanguage, letterType);
    return result.content;
  } catch (error) {
    console.error('Generate letter error:', error);
    throw error;
  }
}

async function analyzeLetter(letterText) {
  try {
    const result = await aiService.analyzeLetter(letterText);
    return result.analysis;
  } catch (error) {
    console.error('Analyze letter error:', error);
    return {
      letterType: 'Unknown', sender: 'Not detected', senderAddress: 'Not detected',
      receiver: 'Not detected', receiverAddress: 'Not detected', subject: 'Not detected',
      purpose: 'Not detected', keyDetails: 'Not detected', actionRequired: 'Not detected',
      tone: 'Unknown', detectedLanguage: 'Unknown'
    };
  }
}

async function clarifyDoubt(letterText, question) {
  try {
    const result = await aiService.askDoubt(letterText, question);
    return result.answer;
  } catch (error) {
    return 'Error: ' + error.message;
  }
}

async function generateReply(analyzedLetter, targetLanguage, replyType, customReplyType = '') {
  try {
    const result = await aiService.generateReply(analyzedLetter, targetLanguage, replyType, customReplyType);
    return result.content;
  } catch (error) {
    console.error('Generate reply error:', error);
    throw error;
  }
}

async function extractTextFromPDF(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async function(e) {
      try {
        if (!window.pdfjsLib) {
          const script = document.createElement('script');
          script.src = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';
          document.head.appendChild(script);
          await new Promise(r => script.onload = r);
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
        }
        const typedarray = new Uint8Array(e.target.result);
        const pdf = await window.pdfjsLib.getDocument(typedarray).promise;
        let fullText = '';
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const textContent = await page.getTextContent();
          fullText += textContent.items.map(item => item.str).join(' ') + '\n\n';
        }
        resolve(fullText);
      } catch (err) { reject(err); }
    };
    reader.onerror = reject;
    reader.readAsArrayBuffer(file);
  });
}

async function extractTextFromWord(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async function(e) {
      try {
        if (!window.mammoth) {
          const script = document.createElement('script');
          script.src = 'https://cdnjs.cloudflare.com/ajax/libs/mammoth/1.6.0/mammoth.browser.min.js';
          document.head.appendChild(script);
          await new Promise(r => script.onload = r);
        }
        const result = await window.mammoth.extractRawText({ arrayBuffer: e.target.result });
        resolve(result.value);
      } catch (err) { reject(err); }
    };
    reader.onerror = reject;
    reader.readAsArrayBuffer(file);
  });
}

// ─── Simple auth helpers ─────────────────────────────
const getStoredUsers = () => {
  const users = localStorage.getItem('wyl_users');
  return users ? JSON.parse(users) : [];
};

// ─── App Component ────────────────────────────────────
function App() {
  const [currentPage, setCurrentPage] = useState('home');
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [user, setUser] = useState(null);

  useEffect(() => {
    const savedUser = localStorage.getItem('wyl_current_user');
    if (savedUser) { setIsLoggedIn(true); setUser(JSON.parse(savedUser)); }
  }, []);

  const navigateTo = (page) => { setCurrentPage(page); window.scrollTo(0, 0); };
  const handleLogin = (userData) => {
    setIsLoggedIn(true);
    setUser(userData);
    localStorage.setItem('wyl_current_user', JSON.stringify(userData));
    navigateTo('home');
  };
  const handleLogout = () => {
    setIsLoggedIn(false);
    setUser(null);
    localStorage.removeItem('wyl_current_user');
    navigateTo('home');
  };

  const protectedPages = ['generate', 'import', 'analyze', 'reply', 'history'];
  const handleNavigate = (page) => {
    if (protectedPages.includes(page) && !isLoggedIn) { navigateTo('login'); return; }
    navigateTo(page);
  };

  return (
    <div className="app">
      <nav className="navbar">
        <div className="nav-container">
          <h1 className="nav-logo" onClick={() => navigateTo('home')}>WriteYourLetter</h1>
          <div className="nav-links">
            <button onClick={() => handleNavigate('home')}>Home</button>
            <button onClick={() => handleNavigate('generate')}>Generate</button>
            <button onClick={() => handleNavigate('import')}>Import</button>
            <button onClick={() => handleNavigate('history')}>History</button>
            {isLoggedIn ? (
              <>
                <button className="user-name-btn">✦ {user?.name}</button>
                <button onClick={handleLogout} className="logout-btn">Logout</button>
              </>
            ) : (
              <button onClick={() => navigateTo('login')} className="login-btn">Sign in</button>
            )}
          </div>
        </div>
      </nav>

      <main className="main-content">
        {currentPage === 'home'    && <HomePage navigateTo={handleNavigate} />}
        {currentPage === 'generate' && <GeneratePage />}
        {currentPage === 'import'  && <ImportPage navigateTo={navigateTo} />}
        {currentPage === 'analyze' && <AnalyzePage navigateTo={navigateTo} />}
        {currentPage === 'reply'   && <ReplyPage navigateTo={navigateTo} />}
        {currentPage === 'history' && <HistoryPage />}
        {currentPage === 'login'   && <LoginPage onLogin={handleLogin} navigateTo={navigateTo} />}
        {currentPage === 'signup'  && <SignupPage onSignup={handleLogin} navigateTo={navigateTo} />}
      </main>

      <footer className="footer">
        <p>✦ WriteYourLetter &nbsp;·&nbsp; Generate professional letters in 22 Indian languages</p>
      </footer>
    </div>
  );
}

// ─── Home Page ─────────────────────────────────────────
function HomePage({ navigateTo }) {
  return (
    <div className="home-page">
      <section className="hero">
        <div className="hero-pattern" />
        <div className="hero-badge">✦ &nbsp;22 Indian Languages Supported</div>
        <h1>Write Letters<br /><em>Beautifully.</em></h1>
        <p>Describe your need in plain English — get professional letters in Hindi, Tamil, Kannada, Bengali & more, instantly.</p>
        <div className="hero-actions">
          <button className="hero-cta" onClick={() => navigateTo('generate')}>Start Writing →</button>
          <button className="hero-secondary" onClick={() => navigateTo('import')}>Analyze a Letter</button>
        </div>
      </section>

      <section className="features-section">
        <h2>Everything you need</h2>
        <div className="features">
          <div className="feature-card" onClick={() => navigateTo('generate')}>
            <div className="feature-icon">📝</div>
            <h3>Generate Letter</h3>
            <p>Describe your need in English and receive a perfectly formatted letter in any Indian language.</p>
            <div className="feature-arrow">Get started →</div>
          </div>
          <div className="feature-card" onClick={() => navigateTo('import')}>
            <div className="feature-icon">📋</div>
            <h3>Import & Analyze</h3>
            <p>Upload or paste any letter. Instantly understand its contents and generate a smart reply.</p>
            <div className="feature-arrow">Try it →</div>
          </div>
          <div className="feature-card" onClick={() => navigateTo('history')}>
            <div className="feature-icon">📜</div>
            <h3>Letter History</h3>
            <p>All your generated letters saved securely. Access, copy, or share them anytime.</p>
            <div className="feature-arrow">View history →</div>
          </div>
        </div>
      </section>

      <section className="languages-section">
        <h2>22 Languages, One Platform</h2>
        <p>Every official Indian language, ready for professional correspondence</p>
        <div className="language-grid">
          {INDIAN_LANGUAGES.map(lang => (
            <span key={lang.code} className="lang-tag">{lang.name}</span>
          ))}
        </div>
      </section>
    </div>
  );
}

// ─── Generate Page ──────────────────────────────────────
function GeneratePage() {
  const [prompt, setPrompt] = useState('');
  const [letterType, setLetterType] = useState('Formal Letter');
  const [generateAll, setGenerateAll] = useState(false);
  const [selectedLanguages, setSelectedLanguages] = useState(['en']);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState('');
  const [results, setResults] = useState({});
  const [showLangModal, setShowLangModal] = useState(false);
  const [activeTab, setActiveTab] = useState('en');
  const [copied, setCopied] = useState(false);

  const generateAllLetters = async () => {
    if (!prompt.trim()) { alert('Please enter a prompt'); return; }
    setLoading(true);
    setResults({});
    setProgress('');

    try {
      const langs = generateAll ? INDIAN_LANGUAGES.map(l => l.code) : selectedLanguages;
      if (!langs.length) { alert('Please select at least one language'); setLoading(false); return; }

      const newResults = {};
      for (let i = 0; i < langs.length; i++) {
        const langCode = langs[i];
        const langName = INDIAN_LANGUAGES.find(l => l.code === langCode)?.name || langCode;
        setProgress(`Generating ${langName}… (${i + 1}/${langs.length})`);
        try {
          newResults[langCode] = await generateLetter(prompt, langCode, letterType);
          setResults({ ...newResults });
          if (!activeTab || i === 0) setActiveTab(langCode);
          if (i < langs.length - 1) await delay(2000);
        } catch (e) {
          newResults[langCode] = 'Error: ' + e.message;
          setResults({ ...newResults });
        }
      }
    } catch (e) { alert('Error: ' + e.message); }
    setLoading(false);
    setProgress('');
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const formatLetterForDownload = (text) => {
    const cleaned = text.replace(/\r/g, '').trim();
    const paragraphs = cleaned.split(/\n\n+/).filter(p => p.trim().length > 0);
    
    return paragraphs.map((p, idx) => {
      const trimmed = p.trim();
      const lines = trimmed.split('\n').map(l => l.trim()).filter(l => l.length > 0);
      const content = lines.join('<br>');
      
      if (trimmed.toLowerCase().startsWith('subject:')) {
        return `<p style="font-weight:bold; margin:15px 0; font-size:12pt;">${content}</p>`;
      }
      if (trimmed.toLowerCase().startsWith('date:')) {
        return `<p style="margin:10px 0; font-size:11pt;">${content}</p>`;
      }
      if (trimmed.toLowerCase().startsWith('dear') || trimmed.toLowerCase().startsWith('respected')) {
        return `<p style="margin:15px 0; font-style:italic;">${content}</p>`;
      }
      if (trimmed.toLowerCase().includes('thanking') || trimmed.toLowerCase().includes('yours sincerely') || trimmed.toLowerCase().includes('sincerely')) {
        return `<p style="margin:25px 0 10px;">${content}</p>`;
      }
      if (idx === 0 && trimmed.includes('@')) {
        return `<p style="margin:8px 0; font-size:10pt;">${content}</p>`;
      }
      return `<p style="margin:10px 0; text-align:justify; line-height:1.8;">${content}</p>`;
    }).join('\n');
  };

  const downloadLetter = (text, langCode) => {
    const langName = INDIAN_LANGUAGES.find(l => l.code === langCode)?.name || langCode;
    const formattedText = text.replace(/\r/g, '').split('\n').map(line => line.trim()).filter(l => l).join('\n\n');
    const blob = new Blob([formattedText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `letter-${langName.toLowerCase()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadWord = (text, langCode) => {
    const langName = INDIAN_LANGUAGES.find(l => l.code === langCode)?.name || langCode;
    const formattedText = formatLetterForDownload(text);
    const htmlContent = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head>
<meta charset="utf-8">
<title>Letter - ${langName}</title>
<style>
@page { margin: 1in; }
body { font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 1.8; margin: 1in; color: #000; }
p { margin: 8px 0; text-align: justify; }
</style>
</head>
<body>
${formattedText}
</body>
</html>`;
    const blob = new Blob([htmlContent], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `letter-${langName.toLowerCase()}.doc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadPDF = (text, langCode) => {
    const langName = INDIAN_LANGUAGES.find(l => l.code === langCode)?.name || langCode;
    const formattedText = formatLetterForDownload(text);
    const printWindow = window.open('', '_blank');
    printWindow.document.write(`<!DOCTYPE html>
<html>
<head>
<title>Letter - ${langName}</title>
<style>
@page { size: A4; margin: 1in; }
body { font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 1.8; margin: 1in; color: #000; }
p { margin: 8px 0; text-align: justify; }
@media print { body { margin: 0; padding: 0; } }
</style>
</head>
<body>
${formattedText}
</body>
</html>`);
    printWindow.document.close();
    setTimeout(() => printWindow.print(), 500);
  };

  return (
    <div className="generate-page">
      <div className="page-header">
        <h2>Generate a Letter</h2>
        <p>Describe what you need — we'll craft the perfect letter in your chosen language</p>
      </div>

      <div className="section-card">
        <div className="section-card-label">Letter Type</div>
        <div className="type-chips">
          {LETTER_TYPES.map(type => (
            <button key={type} className={`chip ${letterType === type ? 'active' : ''}`}
              onClick={() => setLetterType(type)}>{type}</button>
          ))}
        </div>
      </div>

      <div className="section-card">
        <div className="section-card-label">Your Prompt</div>
        <div className="form-group" style={{ marginBottom: 0 }}>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g., Write a complaint letter to the electricity board about frequent power cuts in our area for the past 3 months…"
            rows={5}
          />
        </div>
      </div>

      <div className="section-card">
        <div className="section-card-label">Language</div>
        <div className="radio-group">
          <label className="radio-label">
            <input type="radio" checked={generateAll}
              onChange={() => { setGenerateAll(true); setSelectedLanguages([]); }} />
            Generate in all 22 languages
          </label>
          <label className="radio-label">
            <input type="radio" checked={!generateAll} onChange={() => setGenerateAll(false)} />
            Select specific languages
          </label>
          {!generateAll && (
            <button className="select-lang-btn" onClick={() => setShowLangModal(true)}>
              {selectedLanguages.length > 0
                ? `✓ ${selectedLanguages.length} language${selectedLanguages.length > 1 ? 's' : ''} selected — click to change`
                : '+ Choose languages'}
            </button>
          )}
        </div>
      </div>

      {loading && progress && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.875rem 1.125rem',
          background: 'var(--gold-pale)', borderRadius: 'var(--r-md)', border: '1px solid rgba(196,136,42,0.2)',
          marginBottom: '1rem', fontSize: '0.9rem', color: 'var(--gold)', fontWeight: 500 }}>
          <div className="spinner" style={{ width: 20, height: 20, borderWidth: 2, margin: 0, flexShrink: 0 }}></div>
          {progress}
        </div>
      )}

      <button className="btn-primary generate-btn" onClick={generateAllLetters} disabled={loading}>
        {loading ? 'Generating…' : '✦ Generate Letter'}
      </button>

      {Object.keys(results).length > 0 && (
        <div className="results-section" style={{ marginTop: '2rem' }}>
          <h3>Your Letters</h3>
          <div className="tabs">
            {Object.keys(results).map(langCode => {
              const lang = INDIAN_LANGUAGES.find(l => l.code === langCode);
              return (
                <button key={langCode}
                  className={`tab ${activeTab === langCode ? 'active' : ''}`}
                  onClick={() => setActiveTab(langCode)}>
                  {lang?.name || langCode}
                </button>
              );
            })}
          </div>
          <div className="letter-content">
            <pre>{results[activeTab]}</pre>
          </div>
          <div className="action-buttons">
              <button className="btn-secondary" onClick={() => copyToClipboard(results[activeTab])}>
                {copied ? '✓ Copied!' : '📋 Copy'}
              </button>
              <button className="btn-secondary" onClick={() => downloadLetter(results[activeTab], activeTab)}>
                📄 TXT
              </button>
              <button className="btn-secondary" onClick={() => downloadWord(results[activeTab], activeTab)}>
                📝 Word
              </button>
              <button className="btn-secondary" onClick={() => downloadPDF(results[activeTab], activeTab)}>
                📑 PDF
              </button>
            </div>
        </div>
      )}

      {showLangModal && (
        <div className="modal-overlay" onClick={() => setShowLangModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Select Languages</h3>
            <div className="lang-list">
              {INDIAN_LANGUAGES.map(lang => (
                <label key={lang.code} className="lang-item">
                  <input type="checkbox" checked={selectedLanguages.includes(lang.code)}
                    onChange={() => {
                      setSelectedLanguages(prev =>
                        prev.includes(lang.code)
                          ? prev.filter(c => c !== lang.code)
                          : [...prev, lang.code]
                      );
                    }} />
                  <span>{lang.name}</span>
                  <span className="lang-native">{lang.native}</span>
                </label>
              ))}
            </div>
            <div className="modal-buttons">
              <button onClick={() => setShowLangModal(false)}>Cancel</button>
              <button className="btn-primary" onClick={() => setShowLangModal(false)}>
                Apply ({selectedLanguages.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Import Page ────────────────────────────────────────
function ImportPage({ navigateTo }) {
  const [letterText, setLetterText] = useState('');
  const [loading, setLoading] = useState(false);
  const [fileName, setFileName] = useState('');
  const [ocrProgress, setOcrProgress] = useState('');

  const pasteFromClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) { setLetterText(text); setFileName('Clipboard text'); }
      else alert('No text found in clipboard');
    } catch { alert('Could not access clipboard'); }
  };

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setFileName(file.name);
    setLoading(true);
    setOcrProgress('Reading file…');
    try {
      let extractedText = '';
      const fn = file.name.toLowerCase();
      if (file.type.startsWith('image/') || /\.(png|jpg|jpeg|gif|bmp|webp)$/.test(fn)) {
        setOcrProgress('Extracting text from image (OCR)…');
        extractedText = await extractTextFromFile(file);
      } else if (fn.endsWith('.pdf')) {
        setOcrProgress('Processing PDF…');
        extractedText = await extractTextFromPDF(file);
      } else if (/\.(doc|docx)$/.test(fn)) {
        setOcrProgress('Processing Word document…');
        extractedText = await extractTextFromWord(file);
      } else if (file.type === 'text/plain' || fn.endsWith('.txt')) {
        extractedText = await file.text();
      } else {
        alert('Unsupported file type');
        setLoading(false);
        return;
      }
      if (extractedText?.trim()) {
        setLetterText(extractedText);
        setOcrProgress('✓ Text extracted successfully!');
      } else {
        setOcrProgress('Could not extract text. Please type or paste manually.');
      }
    } catch (err) {
      setOcrProgress('Error: ' + err.message);
    }
    setLoading(false);
  };

  const analyzeText = () => {
    if (!letterText.trim()) { alert('Please enter letter text first'); return; }
    sessionStorage.setItem('letterText', letterText);
    navigateTo('analyze');
  };

  return (
    <div className="import-page">
      <div className="page-header">
        <h2>Import a Letter</h2>
        <p>Upload a file, paste from clipboard, or type directly — then analyze & reply</p>
      </div>

      <div className="file-upload-section">
        <h3>📁 Upload File</h3>
        <div className="file-upload-area">
          <input type="file" id="fileInput"
            accept=".png,.jpg,.jpeg,.gif,.bmp,.webp,.pdf,.doc,.docx,.txt"
            onChange={handleFileUpload} style={{ display: 'none' }} />
          <label htmlFor="fileInput" className="file-upload-label">
            <span className="upload-icon">📄</span>
            <span>Click to upload</span>
            <span className="upload-hint">PDF, Word (doc/docx), Images, Text files</span>
          </label>
        </div>
        {fileName && <p className="file-name">📎 {fileName}</p>}
        {loading && <p className="ocr-progress">⏳ {ocrProgress}</p>}
        {!loading && ocrProgress && <p className="ocr-progress">{ocrProgress}</p>}
      </div>

      <div className="divider"><span>OR</span></div>

      <button className="btn-secondary paste-btn" onClick={pasteFromClipboard}>
        📋 &nbsp;Paste from Clipboard
      </button>

      <div className="form-group">
        <label>Letter Content</label>
        <textarea value={letterText} onChange={(e) => setLetterText(e.target.value)}
          placeholder="Or type / paste the letter here…" rows={10} />
      </div>

      <button className="btn-primary analyze-btn" onClick={analyzeText} disabled={loading}>
        {loading ? 'Processing…' : '🔍 Analyze Letter'}
      </button>
    </div>
  );
}

// ─── Analyze Page ───────────────────────────────────────
function AnalyzePage({ navigateTo }) {
  const [loading, setLoading] = useState(true);
  const [analysis, setAnalysis] = useState(null);
  const [doubt, setDoubt] = useState('');
  const [doubtAnswer, setDoubtAnswer] = useState('');
  const [askingDoubt, setAskingDoubt] = useState(false);
  const letterText = sessionStorage.getItem('letterText') || '';

  useEffect(() => {
    if (letterText) {
      analyzeLetter(letterText).then(setAnalysis).finally(() => setLoading(false));
    } else setLoading(false);
  }, []);

  const askDoubt = async () => {
    if (!doubt.trim()) { alert('Please enter your question'); return; }
    setAskingDoubt(true);
    try { setDoubtAnswer(await clarifyDoubt(letterText, doubt)); }
    catch (e) { alert('Error: ' + e.message); }
    setAskingDoubt(false);
  };

  if (loading) return (
    <div className="loading-container">
      <div className="spinner"></div>
      <p>Analysing letter — detecting language & extracting details…</p>
    </div>
  );

  const fields = [
    { label: 'Detected Language', value: typeof analysis?.detectedLanguage === 'object' ? JSON.stringify(analysis.detectedLanguage) : analysis?.detectedLanguage },
    { label: 'Letter Type', value: typeof analysis?.letterType === 'object' ? JSON.stringify(analysis.letterType) : analysis?.letterType },
    { label: 'Sender', value: typeof analysis?.sender === 'object' ? JSON.stringify(analysis.sender) : analysis?.sender },
    { label: 'Sender Address', value: typeof analysis?.senderAddress === 'object' ? JSON.stringify(analysis.senderAddress) : analysis?.senderAddress },
    { label: 'Receiver', value: typeof analysis?.receiver === 'object' ? JSON.stringify(analysis.receiver) : analysis?.receiver },
    { label: 'Receiver Address', value: typeof analysis?.receiverAddress === 'object' ? JSON.stringify(analysis.receiverAddress) : analysis?.receiverAddress },
    { label: 'Subject', value: typeof analysis?.subject === 'object' ? JSON.stringify(analysis.subject) : analysis?.subject },
    { label: 'Main Purpose', value: typeof analysis?.purpose === 'object' ? JSON.stringify(analysis.purpose) : analysis?.purpose },
    { label: 'Key Details', value: typeof analysis?.keyDetails === 'object' ? JSON.stringify(analysis.keyDetails) : analysis?.keyDetails },
    { label: 'Action Required', value: typeof analysis?.actionRequired === 'object' ? JSON.stringify(analysis.actionRequired) : analysis?.actionRequired },
    { label: 'Tone', value: typeof analysis?.tone === 'object' ? JSON.stringify(analysis.tone) : analysis?.tone },
  ];

  return (
    <div className="analyze-page">
      <div className="page-header">
        <h2>Letter Analysis</h2>
        <p>Extracted details from your letter</p>
      </div>

      <div className="original-letter">
        <h3>Original Letter</h3>
        <pre>{letterText}</pre>
      </div>

      <div className="analysis-result">
        <h3>Extracted Information</h3>
        <div className="analysis-grid">
          {fields.map(f => (
            <div key={f.label} className="analysis-item">
              <span className="analysis-label">{f.label}</span>
              <span className="analysis-value">{f.value || 'Not detected'}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="doubt-section">
        <h3>❓ Have a question about this letter?</h3>
        <p>Ask anything — who wrote it, what they want, what action is needed…</p>
        <div className="doubt-form">
          <textarea value={doubt} onChange={(e) => setDoubt(e.target.value)}
            placeholder="e.g., What is the sender asking for? Who should respond to this?" rows={3} />
          <button className="btn-primary" onClick={askDoubt} disabled={askingDoubt}>
            {askingDoubt ? 'Getting answer…' : 'Ask Question'}
          </button>
        </div>
        {doubtAnswer && (
          <div className="doubt-answer">
            <h4>Answer</h4>
            <pre>{doubtAnswer}</pre>
            <button className="btn-secondary" onClick={() => { setDoubtAnswer(''); setDoubt(''); }}>
              Ask another question
            </button>
          </div>
        )}
      </div>

      <div className="action-buttons">
        <button className="btn-primary" onClick={() => {
          sessionStorage.setItem('analyzedLetter', JSON.stringify(analysis));
          navigateTo('reply');
        }}>
          ✉️ &nbsp;Generate Reply
        </button>
        <button className="btn-secondary" onClick={() => navigateTo('generate')}>
          📝 &nbsp;Write New Letter
        </button>
      </div>
    </div>
  );
}

// ─── Reply Page ─────────────────────────────────────────
function ReplyPage({ navigateTo }) {
  const analyzedLetter = JSON.parse(sessionStorage.getItem('analyzedLetter') || '{}');
  const [replyType, setReplyType] = useState('Formal');
  const [customReplyType, setCustomReplyType] = useState('');
  const [generateAll, setGenerateAll] = useState(false);
  const [selectedLanguages, setSelectedLanguages] = useState(['en']);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState('');
  const [results, setResults] = useState({});
  const [showLangModal, setShowLangModal] = useState(false);
  const [activeTab, setActiveTab] = useState('en');
  const [copied, setCopied] = useState(false);

  const formatLetterForDownload = (text) => {
    const cleaned = text.replace(/\r/g, '').trim();
    const paragraphs = cleaned.split(/\n\n+/).filter(p => p.trim().length > 0);
    
    return paragraphs.map((p, idx) => {
      const trimmed = p.trim();
      const lines = trimmed.split('\n').map(l => l.trim()).filter(l => l.length > 0);
      const content = lines.join('<br>');
      
      if (trimmed.toLowerCase().startsWith('subject:')) {
        return `<p style="font-weight:bold; margin:15px 0; font-size:12pt;">${content}</p>`;
      }
      if (trimmed.toLowerCase().startsWith('date:')) {
        return `<p style="margin:10px 0; font-size:11pt;">${content}</p>`;
      }
      if (trimmed.toLowerCase().startsWith('dear') || trimmed.toLowerCase().startsWith('respected')) {
        return `<p style="margin:15px 0; font-style:italic;">${content}</p>`;
      }
      if (trimmed.toLowerCase().includes('thanking') || trimmed.toLowerCase().includes('yours sincerely') || trimmed.toLowerCase().includes('sincerely')) {
        return `<p style="margin:25px 0 10px;">${content}</p>`;
      }
      if (idx === 0 && trimmed.includes('@')) {
        return `<p style="margin:8px 0; font-size:10pt;">${content}</p>`;
      }
      return `<p style="margin:10px 0; text-align:justify; line-height:1.8;">${content}</p>`;
    }).join('\n');
  };

  const downloadLetter = (text, langCode) => {
    const langName = INDIAN_LANGUAGES.find(l => l.code === langCode)?.name || langCode;
    const formattedText = text.replace(/\r/g, '').split('\n').map(line => line.trim()).filter(l => l).join('\n\n');
    const blob = new Blob([formattedText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reply-${langName.toLowerCase()}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadWord = (text, langCode) => {
    const langName = INDIAN_LANGUAGES.find(l => l.code === langCode)?.name || langCode;
    const formattedText = formatLetterForDownload(text);
    const htmlContent = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:w="urn:schemas-microsoft-com:office:word">
<head>
<meta charset="utf-8">
<title>Reply - ${langName}</title>
<style>
@page { margin: 1in; }
body { font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 1.8; margin: 1in; color: #000; }
p { margin: 8px 0; text-align: justify; }
</style>
</head>
<body>
${formattedText}
</body>
</html>`;
    const blob = new Blob([htmlContent], { type: 'application/msword' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `reply-${langName.toLowerCase()}.doc`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const downloadPDF = (text, langCode) => {
    const langName = INDIAN_LANGUAGES.find(l => l.code === langCode)?.name || langCode;
    const formattedText = formatLetterForDownload(text);
    const printWindow = window.open('', '_blank');
    printWindow.document.write(`<!DOCTYPE html>
<html>
<head>
<title>Reply - ${langName}</title>
<style>
@page { size: A4; margin: 1in; }
body { font-family: 'Times New Roman', Times, serif; font-size: 12pt; line-height: 1.8; margin: 1in; color: #000; }
p { margin: 8px 0; text-align: justify; }
@media print { body { margin: 0; padding: 0; } }
</style>
</head>
<body>
${formattedText}
</body>
</html>`);
    printWindow.document.close();
    setTimeout(() => printWindow.print(), 500);
  };

  const generateAllReplies = async () => {
    if (replyType === 'Other' && !customReplyType.trim()) {
      alert('Please specify the reply type');
      return;
    }
    setLoading(true);
    setResults({});
    const langs = generateAll ? INDIAN_LANGUAGES.map(l => l.code) : selectedLanguages;
    if (!langs.length) { alert('Please select at least one language'); setLoading(false); return; }

    const newResults = {};
    for (let i = 0; i < langs.length; i++) {
      const langCode = langs[i];
      const langName = INDIAN_LANGUAGES.find(l => l.code === langCode)?.name || langCode;
      setProgress(`Generating ${langName}… (${i + 1}/${langs.length})`);
      try {
        newResults[langCode] = await generateReply(analyzedLetter, langCode, replyType, customReplyType);
        setResults({ ...newResults });
        if (!activeTab || i === 0) setActiveTab(langCode);
        if (i < langs.length - 1) await delay(2000);
      } catch (e) {
        newResults[langCode] = 'Error: ' + e.message;
        setResults({ ...newResults });
      }
    }
    setLoading(false);
    setProgress('');
  };

  const copyToClipboard = (text) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="reply-page">
      <div className="page-header">
        <h2>Generate Reply</h2>
        <p>Compose a professional reply in your chosen language</p>
      </div>

      <div className="reply-context">
        <h3>Replying to</h3>
        <div className="context-card">
          <p><strong>Type:</strong> {typeof analyzedLetter.letterType === 'object' ? JSON.stringify(analyzedLetter.letterType) : analyzedLetter.letterType || 'Unknown'}</p>
          <p><strong>From:</strong> {typeof analyzedLetter.sender === 'object' ? JSON.stringify(analyzedLetter.sender) : analyzedLetter.sender || 'Unknown'}</p>
          <p><strong>Subject:</strong> {typeof analyzedLetter.subject === 'object' ? JSON.stringify(analyzedLetter.subject) : analyzedLetter.subject || 'Unknown'}</p>
        </div>
      </div>

      <div className="section-card">
        <div className="section-card-label">Reply Tone</div>
        <div className="type-chips">
          {['Formal', 'Acknowledgment', 'Positive', 'Negative', 'Other'].map(type => (
            <button key={type} className={`chip ${replyType === type ? 'active' : ''}`}
              onClick={() => setReplyType(type)}>{type}</button>
          ))}
        </div>
        {replyType === 'Other' && (
          <div style={{ marginTop: '10px' }}>
            <input 
              type="text" 
              placeholder="Specify reply type (e.g., Apology, Condolence, Invitation)"
              value={customReplyType}
              onChange={(e) => setCustomReplyType(e.target.value)}
              style={{
                width: '100%',
                padding: '10px',
                border: '1px solid #ddd',
                borderRadius: '4px',
                fontSize: '14px'
              }}
            />
          </div>
        )}
      </div>

      <div className="section-card">
        <div className="section-card-label">Language</div>
        <div className="radio-group">
          <label className="radio-label">
            <input type="radio" checked={generateAll}
              onChange={() => { setGenerateAll(true); setSelectedLanguages([]); }} />
            Generate in all 22 languages
          </label>
          <label className="radio-label">
            <input type="radio" checked={!generateAll} onChange={() => setGenerateAll(false)} />
            Select specific languages
          </label>
          {!generateAll && (
            <button className="select-lang-btn" onClick={() => setShowLangModal(true)}>
              {selectedLanguages.length > 0
                ? `✓ ${selectedLanguages.length} language${selectedLanguages.length > 1 ? 's' : ''} selected`
                : '+ Choose languages'}
            </button>
          )}
        </div>
      </div>

      {loading && progress && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.875rem 1.125rem',
          background: 'var(--gold-pale)', borderRadius: 'var(--r-md)', border: '1px solid rgba(196,136,42,0.2)',
          marginBottom: '1rem', fontSize: '0.9rem', color: 'var(--gold)', fontWeight: 500 }}>
          <div className="spinner" style={{ width: 20, height: 20, borderWidth: 2, margin: 0, flexShrink: 0 }}></div>
          {progress}
        </div>
      )}

      <button className="btn-primary generate-btn" onClick={generateAllReplies} disabled={loading}>
        {loading ? 'Generating…' : '✉️ Generate Reply'}
      </button>

      {Object.keys(results).length > 0 && (
        <div className="results-section" style={{ marginTop: '2rem' }}>
          <h3>Your Replies</h3>
          <div className="tabs">
            {Object.keys(results).map(langCode => {
              const lang = INDIAN_LANGUAGES.find(l => l.code === langCode);
              return (
                <button key={langCode}
                  className={`tab ${activeTab === langCode ? 'active' : ''}`}
                  onClick={() => setActiveTab(langCode)}>
                  {lang?.name || langCode}
                </button>
              );
            })}
          </div>
          <div className="letter-content"><pre>{results[activeTab]}</pre></div>
          <div className="action-buttons">
            <button className="btn-secondary" onClick={() => copyToClipboard(results[activeTab])}>
              {copied ? '✓ Copied!' : '📋 Copy'}
            </button>
            <button className="btn-secondary" onClick={() => downloadLetter(results[activeTab], activeTab)}>
              📄 TXT
            </button>
            <button className="btn-secondary" onClick={() => downloadWord(results[activeTab], activeTab)}>
              📝 Word
            </button>
            <button className="btn-secondary" onClick={() => downloadPDF(results[activeTab], activeTab)}>
              📑 PDF
            </button>
          </div>
        </div>
      )}

      {showLangModal && (
        <div className="modal-overlay" onClick={() => setShowLangModal(false)}>
          <div className="modal" onClick={(e) => e.stopPropagation()}>
            <h3>Select Languages</h3>
            <div className="lang-list">
              {INDIAN_LANGUAGES.map(lang => (
                <label key={lang.code} className="lang-item">
                  <input type="checkbox" checked={selectedLanguages.includes(lang.code)}
                    onChange={() => {
                      setSelectedLanguages(prev =>
                        prev.includes(lang.code)
                          ? prev.filter(c => c !== lang.code)
                          : [...prev, lang.code]
                      );
                    }} />
                  <span>{lang.name}</span>
                  <span className="lang-native">{lang.native}</span>
                </label>
              ))}
            </div>
            <div className="modal-buttons">
              <button onClick={() => setShowLangModal(false)}>Cancel</button>
              <button className="btn-primary" onClick={() => setShowLangModal(false)}>
                Apply ({selectedLanguages.length})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Login Page ─────────────────────────────────────────
function LoginPage({ onLogin, navigateTo }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await authService.login({ email, password });
      tokenManager.setToken(data.token);
      tokenManager.setUser(data.user);
      onLogin(data.user);
    } catch (err) { setError(err.message); }
    setLoading(false);
  };

  return (
    <div className="auth-page">
      <div className="auth-container">
        <div className="auth-card">
          <div className="auth-logo">WriteYourLetter</div>
          <h2>Welcome back</h2>
          <p className="auth-subtitle">Sign in to continue</p>
          {error && <div className="auth-error">{error}</div>}
          <form onSubmit={handleSubmit} className="auth-form">
            <div className="form-group">
              <label>Email</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com" required />
            </div>
            <div className="form-group">
              <label>Password</label>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                placeholder="Your password" required />
            </div>
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? 'Signing in…' : 'Sign In →'}
            </button>
          </form>
          <p className="auth-switch">
            Don't have an account?{' '}
            <button onClick={() => navigateTo('signup')}>Create one</button>
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── Signup Page ────────────────────────────────────────
function SignupPage({ onSignup, navigateTo }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    if (password !== confirmPassword) { setError('Passwords do not match'); return; }
    if (password.length < 6) { setError('Password must be at least 6 characters'); return; }
    setLoading(true);
    try {
      const data = await authService.signup({ name, email, password });
      tokenManager.setToken(data.token);
      tokenManager.setUser(data.user);
      onSignup(data.user);
    } catch (err) { setError(err.message); }
    setLoading(false);
  };

  return (
    <div className="auth-page">
      <div className="auth-container">
        <div className="auth-card">
          <div className="auth-logo">WriteYourLetter</div>
          <h2>Create account</h2>
          <p className="auth-subtitle">Start writing beautiful letters</p>
          {error && <div className="auth-error">{error}</div>}
          <form onSubmit={handleSubmit} className="auth-form">
            <div className="form-group">
              <label>Full Name</label>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)}
                placeholder="Your name" required />
            </div>
            <div className="form-group">
              <label>Email</label>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com" required />
            </div>
            <div className="form-group">
              <label>Password</label>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
                placeholder="Min. 6 characters" required />
            </div>
            <div className="form-group">
              <label>Confirm Password</label>
              <input type="password" value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Repeat password" required />
            </div>
            <button type="submit" className="btn-primary" disabled={loading}>
              {loading ? 'Creating account…' : 'Create Account →'}
            </button>
          </form>
          <p className="auth-switch">
            Already have an account?{' '}
            <button onClick={() => navigateTo('login')}>Sign in</button>
          </p>
        </div>
      </div>
    </div>
  );
}

// ─── History Page ───────────────────────────────────────
function HistoryPage() {
  const [letters] = useState([
    { id: 1, date: 'Today', type: 'Complaint Letter', languages: 'Hindi, Tamil, Bengali', icon: '📝' },
    { id: 2, date: 'Yesterday', type: 'Application', languages: 'All 22 languages', icon: '📋' },
    { id: 3, date: 'May 15', type: 'Letter to Editor', languages: 'Hindi', icon: '✉️' },
  ]);

  return (
    <div className="history-page">
      <div className="page-header">
        <h2>My Letters</h2>
        <p>Your generated letters, ready to copy or download</p>
      </div>

      {letters.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">📭</div>
          <h3>No letters yet</h3>
          <p>Generate your first letter to get started</p>
        </div>
      ) : (
        <div className="letters-list">
          {letters.map(letter => (
            <div key={letter.id} className="letter-card">
              <div className="letter-card-icon">{letter.icon}</div>
              <div className="letter-card-body">
                <div className="letter-header">
                  <span className="letter-type">{letter.type}</span>
                  <span className="letter-date">{letter.date}</span>
                </div>
                <div className="letter-languages">{letter.languages}</div>
              </div>
              <div className="letter-actions">
                <button>👁 View</button>
                <button>📋 Copy</button>
                <button>🗑 Delete</button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default App;