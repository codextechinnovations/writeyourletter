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

async function refineLetter(existingLetter, changeRequest, targetLanguage, letterType) {
  try {
    const result = await aiService.refineLetter(existingLetter, changeRequest, targetLanguage, letterType);
    return result.content;
  } catch (error) {
    console.error('Refine letter error:', error);
    throw error;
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

async function extractTextFromDoc(file) {
  // Try multiple encodings for old .doc files (Nudi/Kannada government docs)
  const encodings = ['UTF-8', 'UTF-16LE', 'ISO-8859-1', 'windows-1252'];
  for (const enc of encodings) {
    try {
      const text = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = reject;
        reader.readAsText(file, enc);
      });
      const cleaned = text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, ' ').replace(/\s+/g, ' ').trim();
      if (cleaned.length > 10) return cleaned;
    } catch (_) { /* try next */ }
  }
  // Final fallback: read as binary string
  const text = await new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => resolve('');
    reader.readAsBinaryString(file);
  });
  return text.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, ' ').replace(/\s+/g, ' ').trim();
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
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  useEffect(() => {
    const savedUser = localStorage.getItem('wyl_current_user');
    if (savedUser) { setIsLoggedIn(true); setUser(JSON.parse(savedUser)); }
  }, []);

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
          
          <button className="mobile-menu-toggle" onClick={() => setIsMenuOpen(!isMenuOpen)}>
            {isMenuOpen ? '✕' : '☰'}
          </button>

          <div className={`nav-links ${isMenuOpen ? 'open' : ''}`}>
            <button onClick={() => { handleNavigate('home'); setIsMenuOpen(false); }}>Home</button>
            <button onClick={() => { handleNavigate('generate'); setIsMenuOpen(false); }}>Generate</button>
            <button onClick={() => { handleNavigate('import'); setIsMenuOpen(false); }}>Import</button>
            <button onClick={() => { handleNavigate('history'); setIsMenuOpen(false); }}>History</button>
            {isLoggedIn ? (
              <>
                <button className="user-name-btn">✦ {user?.name}</button>
                <button onClick={() => { handleLogout(); setIsMenuOpen(false); }} className="logout-btn">Logout</button>
              </>
            ) : (
              <button onClick={() => { navigateTo('login'); setIsMenuOpen(false); }} className="login-btn">Sign in</button>
            )}
          </div>
        </div>
      </nav>

      <main className="main-content">
        {currentPage === 'home'    && <HomePage navigateTo={handleNavigate} />}
        {currentPage === 'feature-multilang' && <FeaturePage featureId={currentPage} navigateTo={navigateTo} />}
        {currentPage === 'feature-import' && <FeaturePage featureId={currentPage} navigateTo={navigateTo} />}
        {currentPage === 'feature-reply' && <FeaturePage featureId={currentPage} navigateTo={navigateTo} />}
        {currentPage === 'feature-refine' && <FeaturePage featureId={currentPage} navigateTo={navigateTo} />}
        {currentPage === 'feature-export' && <FeaturePage featureId={currentPage} navigateTo={navigateTo} />}
        {currentPage === 'feature-history' && <FeaturePage featureId={currentPage} navigateTo={navigateTo} />}
        {currentPage === 'feature-reply-page' && <ReplyFeaturePage navigateTo={navigateTo} />}
        {currentPage === 'feature-refine-page' && <RefineFeaturePage navigateTo={navigateTo} />}
        {currentPage === 'feature-export-page' && <ExportFeaturePage navigateTo={navigateTo} />}
        {currentPage === 'feature-upload-analyze' && <UploadAnalyzePage navigateTo={navigateTo} />}
        {currentPage === 'feature-extract-text' && <ExtractTextPage navigateTo={navigateTo} />}
        {currentPage === 'feature-letter-chat' && <LetterChatPage navigateTo={navigateTo} />}
        {currentPage === 'generate' && <GeneratePage />}
        {currentPage === 'import'  && <ImportPage navigateTo={navigateTo} />}
        {currentPage === 'analyze' && <AnalyzePage navigateTo={navigateTo} />}
        {currentPage === 'reply'   && <ReplyPage navigateTo={navigateTo} />}
        {currentPage === 'history' && <HistoryPage />}
        {currentPage === 'login'   && <LoginPage onLogin={handleLogin} navigateTo={navigateTo} />}
        {currentPage === 'signup'  && <SignupPage onSignup={handleLogin} navigateTo={navigateTo} />}
      </main>

      <footer className="footer">
        <div className="footer-content">
          <div className="footer-brand">
            <h3>✦ WriteYourLetter</h3>
            <p>Generate professional letters in 22 Indian languages using AI. Bridging India's language gap, one letter at a time.</p>
          </div>
          <div className="footer-links">
            <div className="footer-col">
              <h4>Product</h4>
              <button onClick={() => { handleNavigate('generate'); setIsMenuOpen(false); }}>Generate</button>
              <button onClick={() => { handleNavigate('import'); setIsMenuOpen(false); }}>Import & Analyze</button>
              <button onClick={() => { handleNavigate('home'); setIsMenuOpen(false); }}>Services</button>
            </div>
            <div className="footer-col">
              <h4>Company</h4>
              <span>About</span>
              <span>Privacy Policy</span>
              <span>Terms of Service</span>
            </div>
            <div className="footer-col">
              <h4>Contact</h4>
              <span>support@writeyourletter.app</span>
              <span>Made with ✦ in India</span>
            </div>
          </div>
        </div>
        <div className="footer-bottom">
          <p>&copy; 2026 WriteYourLetter. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}

// ─── Home Page (SaaS Landing) ──────────────────────────
function HomePage({ navigateTo }) {
  const [faqOpen, setFaqOpen] = useState(null);

  return (
    <div className="landing-page">

      {/* ── Hero ── */}
      <section className="lp-hero">
        <div className="lp-hero-pattern" />
        <div className="lp-hero-badge">✦ &nbsp;India's #1 Multi-Language Letter Platform</div>
        <h1>Professional Letters<br />in <em>22 Indian Languages</em></h1>
        <p>Describe your need in plain English and get perfectly formatted, formal letters in Hindi, Tamil, Kannada, Bengali, Telugu, Marathi & more — instantly.</p>
        <div className="lp-hero-actions">
          <button className="lp-hero-cta" onClick={() => navigateTo('signup')}>Get Started Free →</button>
          <button className="lp-hero-secondary" onClick={() => navigateTo('generate')}>Try It Now</button>
        </div>
        <div className="lp-hero-stats">
          <span><strong>22</strong> Languages</span>
          <span><strong>8</strong> Letter Types</span>
          <span><strong>AI</strong> Powered</span>
          <span><strong>Free</strong> to Start</span>
        </div>
      </section>

      {/* ── Trusted / Social Proof ── */}
      <section className="lp-trusted">
        <p>Trusted by professionals across India</p>
        <div className="lp-trusted-logos">
          {['Lawyers', 'Bankers', 'Educators', 'Government', 'Businesses', 'Students'].map((item, i) => (
            <span key={i} className="lp-trusted-item">{item}</span>
          ))}
        </div>
      </section>

      {/* ── How It Works ── */}
      <section className="lp-section">
        <div className="lp-section-label">How It Works</div>
        <h2>Three simple steps.<br />Zero complexity.</h2>
        <div className="lp-steps">
          <div className="lp-step">
            <div className="lp-step-num">01</div>
            <h3>Describe Your Letter</h3>
            <p>Tell us what you need in plain English — a complaint, application, cover letter, or business correspondence.</p>
          </div>
          <div className="lp-step-arrow">→</div>
          <div className="lp-step">
            <div className="lp-step-num">02</div>
            <h3>Choose Your Language</h3>
            <p>Select from 22 Indian languages. Write all at once or pick specific ones — the choice is yours.</p>
          </div>
          <div className="lp-step-arrow">→</div>
          <div className="lp-step">
            <div className="lp-step-num">03</div>
            <h3>Download & Use</h3>
            <p>Get perfectly formatted letters ready to send. Copy, download as TXT, Word, or PDF in seconds.</p>
          </div>
        </div>
      </section>

      {/* ── Services ── */}
      <section className="lp-section lp-features-alt">
        <div className="lp-section-label">Services</div>
        <h2>Everything you need for<br />professional correspondence</h2>
        <div className="lp-features-grid">
          <div className="lp-feature-card" onClick={() => navigateTo('generate')}>
            <div className="lp-feature-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg></div>
            <h3>Multi-Language Generation</h3>
            <p>Generate letters simultaneously in all 22 scheduled Indian languages while maintaining formal tone and proper script.</p>
          </div>
          <div className="lp-feature-card" onClick={() => navigateTo('import')}>
            <div className="lp-feature-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg></div>
            <h3>Import & Analyze</h3>
            <p>Upload or paste any letter — our AI extracts sender, recipient, purpose, tone, and key details instantly.</p>
          </div>
          <div className="lp-feature-card" onClick={() => navigateTo('feature-extract-text')}>
            <div className="lp-feature-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M5 5h14M5 12h14M5 19h10"/><line x1="21" y1="15" x2="18" y2="12"/><line x1="21" y1="9" x2="18" y2="12"/><line x1="18" y1="12" x2="15" y2="9"/></svg></div>
            <h3>Letter to Text</h3>
            <p>Extract text from any letter — supports Nudi Kannada, PDF, Word, images, text files. Copy or export to TXT/Word/PDF.</p>
          </div>
          <div className="lp-feature-card" onClick={() => navigateTo('feature-upload-analyze')}>
            <div className="lp-feature-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg></div>
            <h3>Upload & Batch Analyze</h3>
            <p>Upload multiple letters at once — AI analyzes them all, ready to reply or draft similar ones.</p>
          </div>
          <div className="lp-feature-card" onClick={() => navigateTo('feature-letter-chat')}>
            <div className="lp-feature-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg></div>
            <h3>AI Letter Assistant</h3>
            <p>Chat with AI just like ChatGPT — give prompts, paste letters, and get instant letter drafts, analysis, or refinements.</p>
          </div>
          <div className="lp-feature-card" onClick={() => navigateTo('feature-reply-page')}>
            <div className="lp-feature-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg></div>
            <h3>Smart Reply Generation</h3>
            <p>Got a letter? Generate contextual replies in any language — formal, acknowledgment, positive, or negative tones.</p>
          </div>
          <div className="lp-feature-card" onClick={() => navigateTo('feature-refine-page')}>
            <div className="lp-feature-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></div>
            <h3>Letter Refinement</h3>
            <p>Not quite right? Request changes and regenerate while keeping the exact same format and structure.</p>
          </div>
          <div className="lp-feature-card" onClick={() => navigateTo('feature-export-page')}>
            <div className="lp-feature-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></div>
            <h3>Export Anywhere</h3>
            <p>Download letters as TXT, Word documents, or PDF. Copy to clipboard for instant sharing or printing.</p>
          </div>
          <div className="lp-feature-card" onClick={() => navigateTo('history')}>
            <div className="lp-feature-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg></div>
            <h3>History & Saved Letters</h3>
            <p>All your generated letters are saved automatically. Access, review, or reuse them anytime.</p>
          </div>
        </div>
      </section>

      {/* ── Languages ── */}
      <section className="lp-section lp-languages">
        <div className="lp-section-label">Languages</div>
        <h2>22 Indian Languages.<br />One seamless experience.</h2>
        <div className="lp-lang-grid">
          {INDIAN_LANGUAGES.map(lang => (
            <div key={lang.code} className="lp-lang-card">
              <span className="lp-lang-name">{lang.name}</span>
              <span className="lp-lang-native">{lang.native}</span>
            </div>
          ))}
        </div>
      </section>

      {/* ── Letter Types ── */}
      <section className="lp-section">
        <div className="lp-section-label">Letter Types</div>
        <h2>From formal notices<br />to personal letters.</h2>
        <div className="lp-type-grid">
          {LETTER_TYPES.map(type => {
            const icons = {
              'Formal Letter': '📄',
              'Business Letter': '💼',
              'Application/Request': '📋',
              'Complaint Letter': '⚠️',
              'Personal Letter': '💌',
              'Letter to Editor': '📰',
              'Cover Letter': '📑',
              'Order Letter': '📦',
            };
            return (
              <div key={type} className="lp-type-card">
                <span className="lp-type-icon">{icons[type] || '📄'}</span>
                <h3>{type}</h3>
              </div>
            );
          })}
        </div>
      </section>

      {/* ── Use Cases ── */}
      <section className="lp-section lp-use-cases">
        <div className="lp-section-label">Use Cases</div>
        <h2>Who is it for?</h2>
        <div className="lp-use-grid">
          <div className="lp-use-card">
            <h3>🏛️ Government & Public Sector</h3>
            <p>Draft official correspondence in regional languages for citizens, departments, and stakeholders.</p>
          </div>
          <div className="lp-use-card">
            <h3>🏢 Businesses & Corporates</h3>
            <p>Communicate with clients, partners, and employees in their preferred language professionally.</p>
          </div>
          <div className="lp-use-card">
            <h3>🎓 Educational Institutions</h3>
            <p>Generate notices, parent communications, and official letters in multiple regional languages.</p>
          </div>
          <div className="lp-use-card">
            <h3>⚖️ Legal Professionals</h3>
            <p>Draft formal notices, legal correspondence, and client communications with proper format.</p>
          </div>
          <div className="lp-use-card">
            <h3>🏦 Banking & Finance</h3>
            <p>Create customer communications, loan letters, and official notices in the customer's language.</p>
          </div>
          <div className="lp-use-card">
            <h3>👤 Individuals</h3>
            <p>Personal letters, applications, complaints, or any correspondence in your mother tongue.</p>
          </div>
        </div>
      </section>

      {/* ── Pricing ── */}
      <section className="lp-section lp-pricing">
        <div className="lp-section-label">Pricing</div>
        <h2>Simple, transparent pricing.<br />Start free, upgrade when you need.</h2>
        <div className="lp-pricing-grid">
          <div className="lp-pricing-card lp-pricing-free">
            <h3>Free</h3>
            <div className="lp-price">₹0</div>
            <p className="lp-price-period">forever</p>
            <ul>
              <li>✓ 10 letters per month</li>
              <li>✓ All 22 languages</li>
              <li>✓ All letter types</li>
              <li>✓ TXT download</li>
              <li>✓ Letter analysis</li>
            </ul>
            <button className="lp-pricing-cta" onClick={() => navigateTo('signup')}>Get Started</button>
          </div>
          <div className="lp-pricing-card lp-pricing-pro">
            <div className="lp-pricing-popular">Most Popular</div>
            <h3>Pro</h3>
            <div className="lp-price">₹199</div>
            <p className="lp-price-period">per month</p>
            <ul>
              <li>✓ Unlimited letters</li>
              <li>✓ All 22 languages</li>
              <li>✓ All letter types</li>
              <li>✓ Word & PDF download</li>
              <li>✓ Letter analysis & reply</li>
              <li>✓ Letter refinement</li>
              <li>✓ Priority generation</li>
            </ul>
            <button className="lp-pricing-cta" onClick={() => navigateTo('signup')}>Choose Pro</button>
          </div>
          <div className="lp-pricing-card lp-pricing-enterprise">
            <h3>Enterprise</h3>
            <div className="lp-price">Custom</div>
            <p className="lp-price-period">tailored for you</p>
            <ul>
              <li>✓ Everything in Pro</li>
              <li>✓ Custom integrations</li>
              <li>✓ Team accounts</li>
              <li>✓ API access</li>
              <li>✓ Dedicated support</li>
              <li>✓ Custom letter templates</li>
            </ul>
            <button className="lp-pricing-cta" onClick={() => navigateTo('signup')}>Contact Us</button>
          </div>
        </div>
      </section>

      {/* ── FAQ ── */}
      <section className="lp-section lp-faq">
        <div className="lp-section-label">FAQ</div>
        <h2>Frequently asked questions</h2>
        <div className="lp-faq-list">
          {[
            { q: 'Is it really free?', a: 'Yes! You can generate up to 10 letters per month for free with full access to all 22 languages and letter types.' },
            { q: 'Which languages are supported?', a: 'All 22 scheduled Indian languages including Hindi, Bengali, Telugu, Marathi, Tamil, Urdu, Gujarati, Kannada, Malayalam, Punjabi, and more.' },
            { q: 'Can I download letters as PDF?', a: 'Yes, Pro users can download as PDF, Word, or plain text. Free users can copy or download as TXT.' },
            { q: 'How accurate are the translations?', a: 'Our AI generates letters natively in each language — it\'s not translation. Each letter is written from scratch with proper grammar, script, and formal tone.' },
            { q: 'Can I make changes to a generated letter?', a: 'Absolutely. Pro users can request specific changes and regenerate the letter while keeping the exact format and structure.' },
            { q: 'Is my data secure?', a: 'Your letters and data are encrypted and stored securely. We never share your content with third parties.' },
          ].map((item, i) => (
            <div key={i} className={`lp-faq-item ${faqOpen === i ? 'open' : ''}`} onClick={() => setFaqOpen(faqOpen === i ? null : i)}>
              <div className="lp-faq-q">
                <span>{item.q}</span>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><polyline points="6 9 12 15 18 9"/></svg>
              </div>
              <div className="lp-faq-a">{item.a}</div>
            </div>
          ))}
        </div>
      </section>

      {/* ── Final CTA ── */}
      <section className="lp-cta-section">
        <div className="lp-cta-pattern" />
        <h2>Ready to write better<br />letters in any language?</h2>
        <p>Join thousands of professionals across India. Start writing today — no credit card required.</p>
        <div className="lp-cta-actions">
          <button className="lp-hero-cta" onClick={() => navigateTo('signup')}>Create Free Account →</button>
          <button className="lp-hero-secondary" onClick={() => navigateTo('generate')}>Try Without Signing Up</button>
        </div>
      </section>

    </div>
  );
}

// ─── Feature Detail Pages ───────────────────────────────
const FEATURES = {
  'feature-multilang': {
    title: 'Multi-Language Generation',
    subtitle: 'Generate professional letters in all 22 Indian languages simultaneously',
    heroGradient: 'linear-gradient(135deg, var(--primary) 0%, var(--teal) 100%)',
    sections: [
      { heading: 'How It Works', content: 'Describe your letter in plain English, select your desired languages, and our AI generates perfectly formatted letters in each language simultaneously. Each letter is written natively — not translated — ensuring proper grammar, script, and formal tone.' },
      { heading: 'All 22 Languages', content: 'From Hindi and Bengali to Sanskrit and Santali, every scheduled Indian language is supported. Write once, communicate with anyone across India in their mother tongue.' },
      { heading: 'Maintains Professional Tone', content: 'Every letter follows formal correspondence conventions — proper salutations, subject lines, structured paragraphs, and formal closings — regardless of the language chosen.' },
    ],
    cta: 'generate',
    ctaLabel: 'Generate a Letter Now',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>,
  },
  'feature-import': {
    title: 'Import & Analyze',
    subtitle: 'Upload, paste, or scan any letter and get instant AI-powered analysis',
    heroGradient: 'linear-gradient(135deg, var(--primary) 0%, var(--primary-light) 100%)',
    sections: [
      { heading: 'Import Any Format', content: 'Upload images, PDFs, or Word documents. Paste text from your clipboard. Our OCR and text extraction handle the heavy lifting so you can focus on the content.' },
      { heading: 'AI-Powered Analysis', content: 'Our AI extracts sender details, recipient information, subject, purpose, key details, action items, tone, and format structure from any letter.' },
      { heading: 'Understand Instantly', content: 'Get a comprehensive breakdown of any letter in seconds. No more reading through dense legal or formal language to find what matters.' },
    ],
    cta: 'import',
    ctaLabel: 'Import a Letter',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>,
  },
  'feature-reply': {
    title: 'Smart Reply Generation',
    subtitle: 'Generate contextual replies in any language with the right tone',
    heroGradient: 'linear-gradient(135deg, var(--primary) 0%, var(--teal) 100%)',
    sections: [
      { heading: 'Context-Aware Replies', content: 'After analyzing a letter, our AI understands its context and generates appropriate replies. Whether formal acknowledgment, detailed response, or action-oriented follow-up.' },
      { heading: 'Multiple Reply Tones', content: 'Choose from Formal, Acknowledgment, Positive, Negative, or Custom reply types. Each tone adjusts vocabulary, formality, and structure appropriately.' },
      { heading: 'Reply in Any Language', content: 'Just like letter generation, replies can be produced in all 22 Indian languages simultaneously. Respond to anyone in their preferred language.' },
    ],
    cta: 'import',
    ctaLabel: 'Import & Reply',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/></svg>,
  },
  'feature-refine': {
    title: 'Letter Refinement',
    subtitle: 'Request changes and regenerate while keeping the exact format',
    heroGradient: 'linear-gradient(135deg, var(--primary) 0%, var(--primary-light) 100%)',
    sections: [
      { heading: 'Iterative Improvement', content: 'Not satisfied with the generated letter? Describe what changes you want — "make it more formal", "add a paragraph about deadlines", "change the recipient name" — and the AI regenerates with all changes applied.' },
      { heading: 'Format Preservation', content: 'Unlike starting from scratch, refinement keeps the original date, addresses, subject line, salutation, body structure, and closing intact. Only your requested changes are applied.' },
      { heading: 'Real-time Updates', content: 'Refinement happens in the same session. Toggle between the original and refined versions, or continue refining until it is perfect.' },
    ],
    cta: 'generate',
    ctaLabel: 'Generate & Refine',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>,
  },
  'feature-export': {
    title: 'Export Anywhere',
    subtitle: 'Download or share your letters in TXT, Word, or PDF format',
    heroGradient: 'linear-gradient(135deg, var(--primary) 0%, var(--teal) 100%)',
    sections: [
      { heading: 'Multiple Formats', content: 'Export your letters as plain text (TXT), professional Word documents (DOC), or print-ready PDFs. Each format is properly formatted with correct fonts, spacing, and layout.' },
      { heading: 'One-Click Copy', content: 'Copy any generated letter to your clipboard instantly. Perfect for pasting into emails, messaging apps, or document editors.' },
      { heading: 'Print Ready', content: 'PDF exports are formatted for A4 paper with proper margins, fonts, and line spacing. Print directly or share the digital file.' },
    ],
    cta: 'generate',
    ctaLabel: 'Generate & Export',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>,
  },
  'feature-history': {
    title: 'History & Saved Letters',
    subtitle: 'All your generated letters saved securely and accessible anytime',
    heroGradient: 'linear-gradient(135deg, var(--primary) 0%, var(--primary-light) 100%)',
    sections: [
      { heading: 'Automatic Saving', content: 'Every letter you generate is automatically saved to your account. No manual saving required — your entire history is always available.' },
      { heading: 'Search & Filter', content: 'Quickly find past letters by language, letter type, date, or keywords. Never lose track of an important correspondence.' },
      { heading: 'Reuse & Repurpose', content: 'Access any previously generated letter to copy, download, share, or use as a starting point for a new letter.' },
    ],
    cta: 'history',
    ctaLabel: 'View My Letters',
    icon: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>,
  },
};

function FeaturePage({ featureId, navigateTo }) {
  const feature = FEATURES[featureId];
  if (!feature) return null;

  return (
    <div className="feature-detail-page">
      <section className="fd-hero" style={{ background: feature.heroGradient }}>
        <div className="fd-hero-pattern" />
        <div className="fd-hero-content">
          <button className="fd-back-btn" onClick={() => navigateTo('home')}>← Back to Home</button>
          <div className="fd-hero-icon">{feature.icon}</div>
          <h1>{feature.title}</h1>
          <p>{feature.subtitle}</p>
          <button className="lp-hero-cta" onClick={() => navigateTo(feature.cta)}>{feature.ctaLabel} →</button>
        </div>
      </section>

      {feature.sections.map((section, i) => (
        <section key={i} className={`fd-section ${i % 2 === 1 ? 'fd-alt' : ''}`}>
          <div className="fd-section-content">
            <h2>{section.heading}</h2>
            <p>{section.content}</p>
          </div>
        </section>
      ))}

      <section className="lp-cta-section" style={{ margin: '0 2rem 2rem' }}>
        <div className="lp-cta-pattern" />
        <h2>Ready to try {feature.title.toLowerCase()}?</h2>
        <p>No credit card required. Start writing professional letters in any Indian language today.</p>
        <div className="lp-cta-actions">
          <button className="lp-hero-cta" onClick={() => navigateTo('signup')}>Create Free Account →</button>
          <button className="lp-hero-secondary" onClick={() => navigateTo(feature.cta)}>{feature.ctaLabel}</button>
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
  const [refining, setRefining] = useState(false);
  const [showRefineInput, setShowRefineInput] = useState(false);
  const [refineRequest, setRefineRequest] = useState('');

  const handleRefine = async () => {
    if (!refineRequest.trim()) { alert('Please describe what changes you want'); return; }
    setRefining(true);
    try {
      const updated = await refineLetter(results[activeTab], refineRequest, activeTab, letterType);
      setResults(prev => ({ ...prev, [activeTab]: updated }));
      setShowRefineInput(false);
      setRefineRequest('');
    } catch (e) {
      alert('Error refining letter: ' + e.message);
    }
    setRefining(false);
  };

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
              <button className="btn-secondary refine-btn" onClick={() => setShowRefineInput(!showRefineInput)}>
                ✏️ Refine
              </button>
            </div>
          {showRefineInput && (
            <div className="refine-section" style={{ marginTop: '0.75rem' }}>
              <textarea
                value={refineRequest}
                onChange={(e) => setRefineRequest(e.target.value)}
                placeholder="Describe what changes you want... (e.g., Make it more formal, change the recipient name to Mr. Sharma, add a paragraph about late fees)"
                rows={3}
                style={{ width: '100%', padding: '0.625rem', borderRadius: 'var(--r-sm)', border: '1px solid var(--border)', fontSize: '0.85rem', resize: 'vertical', boxSizing: 'border-box' }}
              />
              <button className="btn-primary" onClick={handleRefine} disabled={refining} style={{ marginTop: '0.5rem', width: '100%' }}>
                {refining ? 'Refining…' : 'Apply Changes'}
              </button>
            </div>
          )}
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

// ─── Smart Reply Feature Page ───────────────────────────
function ReplyFeaturePage({ navigateTo }) {
  const [letterText, setLetterText] = useState('');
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
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzedData, setAnalyzedData] = useState(null);

  const formatLetterForDownload = (text) => {
    const cleaned = text.replace(/\r/g, '').trim();
    const paragraphs = cleaned.split(/\n\n+/).filter(p => p.trim().length > 0);
    return paragraphs.map((p, idx) => {
      const trimmed = p.trim();
      const lines = trimmed.split('\n').map(l => l.trim()).filter(l => l.length > 0);
      const content = lines.join('<br>');
      if (trimmed.toLowerCase().startsWith('subject:')) return `<p style="font-weight:bold;margin:15px 0;font-size:12pt;">${content}</p>`;
      if (trimmed.toLowerCase().startsWith('date:')) return `<p style="margin:10px 0;font-size:11pt;">${content}</p>`;
      if (trimmed.toLowerCase().startsWith('dear') || trimmed.toLowerCase().startsWith('respected')) return `<p style="margin:15px 0;font-style:italic;">${content}</p>`;
      if (trimmed.toLowerCase().includes('thanking') || trimmed.toLowerCase().includes('yours sincerely')) return `<p style="margin:25px 0 10px;">${content}</p>`;
      return `<p style="margin:10px 0;text-align:justify;line-height:1.8;">${content}</p>`;
    }).join('\n');
  };
  const downloadLetter = (text, langCode) => {
    const langName = INDIAN_LANGUAGES.find(l => l.code === langCode)?.name || langCode;
    const formattedText = text.replace(/\r/g, '').split('\n').map(l => l.trim()).filter(l => l).join('\n\n');
    const blob = new Blob([formattedText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = `reply-${langName.toLowerCase()}.txt`; a.click(); URL.revokeObjectURL(url);
  };
  const downloadWord = (text, langCode) => {
    const langName = INDIAN_LANGUAGES.find(l => l.code === langCode)?.name || langCode;
    const htmlContent = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Reply - ${langName}</title><style>@page{margin:1in}body{font-family:'Times New Roman',Times,serif;font-size:12pt;line-height:1.8;margin:1in;color:#000}p{margin:8px 0;text-align:justify}</style></head><body>${formatLetterForDownload(text)}</body></html>`;
    const blob = new Blob([htmlContent], { type: 'application/msword' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = `reply-${langName.toLowerCase()}.doc`; a.click(); URL.revokeObjectURL(url);
  };
  const downloadPDF = (text, langCode) => {
    const langName = INDIAN_LANGUAGES.find(l => l.code === langCode)?.name || langCode;
    const printWindow = window.open('', '_blank');
    printWindow.document.write(`<!DOCTYPE html><html><head><title>Reply - ${langName}</title><style>@page{size:A4;margin:1in}body{font-family:'Times New Roman',Times,serif;font-size:12pt;line-height:1.8;margin:1in;color:#000}p{margin:8px 0;text-align:justify}@media print{body{margin:0;padding:0}}</style></head><body>${formatLetterForDownload(text)}</body></html>`);
    printWindow.document.close();
    setTimeout(() => printWindow.print(), 500);
  };

  const handleAnalyze = async () => {
    if (!letterText.trim()) { alert('Please enter or paste a letter first'); return; }
    setAnalyzing(true);
    try {
      const analysis = await analyzeLetter(letterText);
      setAnalyzedData(analysis);
    } catch (e) { alert('Error analyzing letter: ' + e.message); }
    setAnalyzing(false);
  };

  const generateAllReplies = async () => {
    if (!letterText.trim()) { alert('Please enter a letter first'); return; }
    if (replyType === 'Other' && !customReplyType.trim()) { alert('Please specify the reply type'); return; }
    setLoading(true);
    setResults({});
    const data = analyzedData || { letterType: 'Unknown', sender: 'Unknown', receiver: 'Unknown', subject: 'Unknown', purpose: 'Not analyzed', keyDetails: 'Not analyzed', actionRequired: 'Not analyzed', tone: 'Unknown', formatDescription: 'Standard' };
    const langs = generateAll ? INDIAN_LANGUAGES.map(l => l.code) : selectedLanguages;
    if (!langs.length) { alert('Please select at least one language'); setLoading(false); return; }
    const newResults = {};
    for (let i = 0; i < langs.length; i++) {
      const langCode = langs[i];
      const langName = INDIAN_LANGUAGES.find(l => l.code === langCode)?.name || langCode;
      setProgress(`Generating ${langName}… (${i + 1}/${langs.length})`);
      try {
        newResults[langCode] = await generateReply(data, langCode, replyType, customReplyType);
        setResults({ ...newResults });
        if (!activeTab || i === 0) setActiveTab(langCode);
        if (i < langs.length - 1) await delay(2000);
      } catch (e) { newResults[langCode] = 'Error: ' + e.message; setResults({ ...newResults }); }
    }
    setLoading(false);
    setProgress('');
  };

  return (
    <div className="reply-feature-page">
      <div className="page-header">
        <h2>Smart Reply Generation</h2>
        <p>Paste any letter and generate professional replies in multiple languages</p>
      </div>

      <div className="section-card">
        <div className="section-card-label">Original Letter</div>
        <textarea value={letterText} onChange={(e) => setLetterText(e.target.value)}
          placeholder="Paste the letter you want to reply to here…" rows={8} />
        {letterText.trim() && !analyzedData && (
          <button className="btn-secondary" onClick={handleAnalyze} disabled={analyzing} style={{ marginTop: '0.75rem' }}>
            {analyzing ? 'Analyzing…' : '🔍 Analyze Letter'}
          </button>
        )}
        {analyzedData && (
          <div className="analysis-preview">
            <span>✓ Analyzed — {analyzedData.letterType} from {analyzedData.sender}</span>
            <button className="btn-secondary" onClick={() => setAnalyzedData(null)} style={{ padding: '0.3rem 0.75rem', fontSize: '0.8125rem' }}>Re-analyze</button>
          </div>
        )}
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
          <input type="text" placeholder="Specify reply type (e.g., Apology, Condolence, Invitation)"
            value={customReplyType} onChange={(e) => setCustomReplyType(e.target.value)}
            style={{ width: '100%', marginTop: '0.75rem', padding: '0.75rem', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', fontSize: '0.9rem' }} />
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
              {selectedLanguages.length > 0 ? `✓ ${selectedLanguages.length} language${selectedLanguages.length > 1 ? 's' : ''} selected` : '+ Choose languages'}
            </button>
          )}
        </div>
      </div>

      {loading && progress && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.875rem 1.125rem',
          background: 'var(--gold-pale)', borderRadius: 'var(--r-md)', border: '1px solid rgba(251,139,51,0.2)',
          marginBottom: '1rem', fontSize: '0.9rem', color: 'var(--accent)', fontWeight: 500 }}>
          <div className="spinner" style={{ width: 20, height: 20, borderWidth: 2, margin: 0, flexShrink: 0 }}></div>
          {progress}
        </div>
      )}

      <button className="btn-primary generate-btn" onClick={generateAllReplies} disabled={loading || !letterText.trim()}>
        {loading ? 'Generating…' : '✉️ Generate Reply'}
      </button>

      {Object.keys(results).length > 0 && (
        <div className="results-section" style={{ marginTop: '2rem' }}>
          <h3>Your Replies</h3>
          <div className="tabs">
            {Object.keys(results).map(langCode => {
              const lang = INDIAN_LANGUAGES.find(l => l.code === langCode);
              return (<button key={langCode} className={`tab ${activeTab === langCode ? 'active' : ''}`}
                onClick={() => setActiveTab(langCode)}>{lang?.name || langCode}</button>);
            })}
          </div>
          <div className="letter-content"><pre>{results[activeTab]}</pre></div>
          <div className="action-buttons">
            <button className="btn-secondary" onClick={() => { navigator.clipboard.writeText(results[activeTab]); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>
              {copied ? '✓ Copied!' : '📋 Copy'}
            </button>
            <button className="btn-secondary" onClick={() => downloadLetter(results[activeTab], activeTab)}>📄 TXT</button>
            <button className="btn-secondary" onClick={() => downloadWord(results[activeTab], activeTab)}>📝 Word</button>
            <button className="btn-secondary" onClick={() => downloadPDF(results[activeTab], activeTab)}>📑 PDF</button>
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
                    onChange={() => setSelectedLanguages(prev => prev.includes(lang.code) ? prev.filter(c => c !== lang.code) : [...prev, lang.code])} />
                  <span>{lang.name}</span>
                  <span className="lang-native">{lang.native}</span>
                </label>
              ))}
            </div>
            <div className="modal-buttons">
              <button onClick={() => setShowLangModal(false)}>Cancel</button>
              <button className="btn-primary" onClick={() => setShowLangModal(false)}>Apply ({selectedLanguages.length})</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Letter Refinement Feature Page ──────────────────────
function RefineFeaturePage({ navigateTo }) {
  const [letterText, setLetterText] = useState('');
  const [changeRequest, setChangeRequest] = useState('');
  const [letterType, setLetterType] = useState('Formal Letter');
  const [language, setLanguage] = useState('en');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState('');
  const [showLanguagePicker, setShowLanguagePicker] = useState(false);

  const handleRefine = async () => {
    if (!letterText.trim()) { alert('Please paste the letter you want to refine'); return; }
    if (!changeRequest.trim()) { alert('Please describe what changes you want'); return; }
    setLoading(true);
    setResult('');
    try {
      const updated = await refineLetter(letterText, changeRequest, language, letterType);
      setResult(updated);
    } catch (e) { alert('Error: ' + e.message); }
    setLoading(false);
  };

  const downloadText = (text) => {
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = 'refined-letter.txt'; a.click(); URL.revokeObjectURL(url);
  };

  return (
    <div className="refine-feature-page">
      <div className="page-header">
        <h2>Letter Refinement</h2>
        <p>Paste an existing letter, describe what changes you want, and get an updated version instantly</p>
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
        <div className="section-card-label">Existing Letter</div>
        <textarea value={letterText} onChange={(e) => setLetterText(e.target.value)}
          placeholder="Paste the letter you want to refine here…" rows={8} />
      </div>

      <div className="section-card">
        <div className="section-card-label">Language</div>
        <button className="select-lang-btn" onClick={() => setShowLanguagePicker(!showLanguagePicker)}>
          {INDIAN_LANGUAGES.find(l => l.code === language)?.name || 'English'}
        </button>
        {showLanguagePicker && (
          <div className="lang-quick-picker">
            {INDIAN_LANGUAGES.map(lang => (
              <button key={lang.code} className={`chip ${language === lang.code ? 'active' : ''}`}
                onClick={() => { setLanguage(lang.code); setShowLanguagePicker(false); }}>
                {lang.name}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="section-card">
        <div className="section-card-label">What changes do you want?</div>
        <textarea value={changeRequest} onChange={(e) => setChangeRequest(e.target.value)}
          placeholder="e.g., Make it more formal, change recipient name to Mr. Sharma, add a paragraph about late payment fees, reduce the tone to be less aggressive…"
          rows={4} />
      </div>

      <button className="btn-primary generate-btn" onClick={handleRefine} disabled={loading}>
        {loading ? 'Refining…' : '✏️ Apply Changes'}
      </button>

      {result && (
        <div className="results-section" style={{ marginTop: '2rem' }}>
          <h3>Refined Letter</h3>
          <div className="letter-content"><pre>{result}</pre></div>
          <div className="action-buttons">
            <button className="btn-secondary" onClick={() => { navigator.clipboard.writeText(result); alert('Copied!'); }}>📋 Copy</button>
            <button className="btn-secondary" onClick={() => downloadText(result)}>📄 TXT</button>
            <button className="btn-secondary" onClick={() => setResult('')}>🔄 Start Over</button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Export Feature Page ─────────────────────────────────
function ExportFeaturePage({ navigateTo }) {
  const [content, setContent] = useState('');
  const [fileName, setFileName] = useState('my-letter');
  const [copied, setCopied] = useState(false);

  const formatForDownload = (text) => {
    const cleaned = text.replace(/\r/g, '').trim();
    const paragraphs = cleaned.split(/\n\n+/).filter(p => p.trim().length > 0);
    return paragraphs.map((p, idx) => {
      const trimmed = p.trim();
      const lines = trimmed.split('\n').map(l => l.trim()).filter(l => l.length > 0);
      const content = lines.join('<br>');
      if (trimmed.toLowerCase().startsWith('subject:')) return `<p style="font-weight:bold;margin:15px 0;font-size:12pt;">${content}</p>`;
      if (trimmed.toLowerCase().startsWith('date:')) return `<p style="margin:10px 0;font-size:11pt;">${content}</p>`;
      if (trimmed.toLowerCase().startsWith('dear') || trimmed.toLowerCase().startsWith('respected')) return `<p style="margin:15px 0;font-style:italic;">${content}</p>`;
      if (trimmed.toLowerCase().includes('thanking') || trimmed.toLowerCase().includes('yours sincerely')) return `<p style="margin:25px 0 10px;">${content}</p>`;
      return `<p style="margin:10px 0;text-align:justify;line-height:1.8;">${content}</p>`;
    }).join('\n');
  };

  const handleCopy = () => {
    navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleTxt = () => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = `${fileName || 'letter'}.txt`; a.click(); URL.revokeObjectURL(url);
  };

  const handleWord = () => {
    const htmlContent = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${fileName}</title><style>@page{margin:1in}body{font-family:'Times New Roman',Times,serif;font-size:12pt;line-height:1.8;margin:1in;color:#000}p{margin:8px 0;text-align:justify}</style></head><body>${formatForDownload(content)}</body></html>`;
    const blob = new Blob([htmlContent], { type: 'application/msword' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = `${fileName || 'letter'}.doc`; a.click(); URL.revokeObjectURL(url);
  };

  const handlePdf = () => {
    const printWindow = window.open('', '_blank');
    printWindow.document.write(`<!DOCTYPE html><html><head><title>${fileName}</title><style>@page{size:A4;margin:1in}body{font-family:'Times New Roman',Times,serif;font-size:12pt;line-height:1.8;margin:1in;color:#000}p{margin:8px 0;text-align:justify}@media print{body{margin:0;padding:0}}</style></head><body>${formatForDownload(content)}</body></html>`);
    printWindow.document.close();
    setTimeout(() => printWindow.print(), 500);
  };

  return (
    <div className="export-feature-page">
      <div className="page-header">
        <h2>Export Anywhere</h2>
        <p>Paste your letter content and export as TXT, Word document, or PDF</p>
      </div>

      <div className="section-card">
        <div className="section-card-label">Letter Content</div>
        <textarea value={content} onChange={(e) => setContent(e.target.value)}
          placeholder="Paste your letter content here…" rows={10} />
      </div>

      <div className="section-card">
        <div className="section-card-label">File Name</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <input type="text" value={fileName} onChange={(e) => setFileName(e.target.value)}
            placeholder="my-letter"
            style={{ flex: 1, padding: '0.75rem 1rem', border: '1px solid var(--border)', borderRadius: 'var(--r-md)', fontSize: '0.9rem' }} />
          <span style={{ color: 'var(--ink-light)', fontSize: '0.875rem' }}>.ext</span>
        </div>
      </div>

      {content.trim() ? (
        <div className="export-actions">
          <button className="export-btn export-copy" onClick={handleCopy}>
            <span className="export-icon">📋</span>
            <span className="export-label">{copied ? 'Copied!' : 'Copy to Clipboard'}</span>
          </button>
          <button className="export-btn export-txt" onClick={handleTxt}>
            <span className="export-icon">📄</span>
            <span className="export-label">Download TXT</span>
          </button>
          <button className="export-btn export-word" onClick={handleWord}>
            <span className="export-icon">📝</span>
            <span className="export-label">Download Word</span>
          </button>
          <button className="export-btn export-pdf" onClick={handlePdf}>
            <span className="export-icon">📑</span>
            <span className="export-label">Download PDF</span>
          </button>
        </div>
      ) : (
        <div className="export-placeholder">
          <p>Paste your letter content above to see export options</p>
        </div>
      )}
    </div>
  );
}

// ─── Letter to Text Page ───────────────────────────────────
function ExtractTextPage({ navigateTo }) {
  const [extractedText, setExtractedText] = useState('');
  const [fileName, setFileName] = useState('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [manualText, setManualText] = useState('');

  const handleFile = async (file) => {
    if (!file) return;
    setLoading(true);
    setExtractedText('');
    setFileName(file.name);
    setCopied(false);
    try {
      const fn = file.name.toLowerCase();
      let text = '';
      if (file.type.startsWith('image/') || /\.(png|jpg|jpeg|gif|bmp|webp)$/.test(fn)) {
        text = await extractTextFromFile(file);
      } else if (fn.endsWith('.pdf')) {
        text = await extractTextFromPDF(file);
      } else if (fn.endsWith('.docx')) {
        text = await extractTextFromWord(file);
      } else if (fn.endsWith('.doc')) {
        text = await extractTextFromDoc(file);
      } else if (file.type === 'text/plain' || fn.endsWith('.txt')) {
        text = await file.text();
      } else {
        alert('Unsupported file type. Try PDF, Word, image, or text files.');
        setLoading(false);
        return;
      }
      if (!text || text.trim().length === 0) {
        alert('No text could be extracted from this file. Try uploading a clearer image or a text-based PDF.');
      }
      setExtractedText(text);
    } catch (err) { alert('Extraction failed: ' + err.message); }
    setLoading(false);
  };

  const formatForDownload = (text) => {
    const cleaned = text.replace(/\r/g, '').trim();
    const paragraphs = cleaned.split(/\n\n+/).filter(p => p.trim().length > 0);
    return paragraphs.map((p) => {
      const trimmed = p.trim();
      const lines = trimmed.split('\n').map(l => l.trim()).filter(l => l.length > 0);
      const content = lines.join('<br>');
      if (trimmed.toLowerCase().startsWith('subject:')) return `<p style="font-weight:bold;margin:15px 0;font-size:12pt;">${content}</p>`;
      if (/^(dear|respected)/i.test(trimmed)) return `<p style="margin:15px 0;font-style:italic;">${content}</p>`;
      if (/thanking|yours sincerely|yours faithfully|sincerely/i.test(trimmed)) return `<p style="margin:25px 0 10px;">${content}</p>`;
      return `<p style="margin:10px 0;text-align:justify;line-height:1.8;">${content}</p>`;
    }).join('\n');
  };

  const exportFileName = fileName.replace(/\.[^.]+$/, '') || 'letter';

  const handleCopy = () => {
    navigator.clipboard.writeText(extractedText).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => alert('Copy failed. Select the text manually.'));
  };

  const handleTxt = () => {
    const blob = new Blob([extractedText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = `${exportFileName}.txt`; a.click(); URL.revokeObjectURL(url);
  };

  const handleWord = () => {
    const htmlContent = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${exportFileName}</title><style>@page{margin:1in}body{font-family:'Times New Roman',Times,serif;font-size:12pt;line-height:1.8;margin:1in;color:#000}p{margin:8px 0;text-align:justify}</style></head><body>${formatForDownload(extractedText)}</body></html>`;
    const blob = new Blob([htmlContent], { type: 'application/msword' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = `${exportFileName}.doc`; a.click(); URL.revokeObjectURL(url);
  };

  const handlePdf = () => {
    const printWindow = window.open('', '_blank');
    printWindow.document.write(`<!DOCTYPE html><html><head><title>${exportFileName}</title><style>@page{size:A4;margin:1in}body{font-family:'Times New Roman',Times,serif;font-size:12pt;line-height:1.8;margin:1in;color:#000}p{margin:8px 0;text-align:justify}@media print{body{margin:0;padding:0}}</style></head><body>${formatForDownload(extractedText)}</body></html>`);
    printWindow.document.close();
    setTimeout(() => printWindow.print(), 500);
  };

  const handleManualExtract = () => {
    if (!manualText.trim()) return;
    setExtractedText(manualText);
    setFileName('Pasted text');
    setCopied(false);
  };

  return (
    <div className="extract-text-page">
      <div className="page-header">
        <h2>Letter to Text</h2>
        <p>Upload any letter — PDF, Word, image, or text file — and extract its content instantly, regardless of language</p>
        <p style={{ fontSize: '0.8125rem', color: 'var(--accent)', marginTop: '0.4rem' }}>✓ Supports Nudi-typed Kannada government documents — extracts text from old .doc files with multiple encoding fallbacks</p>
      </div>

      <div className="section-card">
        <div className="section-card-label">Upload a File</div>
        <div className="file-upload-section" style={{ marginBottom: 0 }}>
          <input type="file" id="extractFileInput"
            accept=".png,.jpg,.jpeg,.gif,.bmp,.webp,.pdf,.doc,.docx,.txt"
            onChange={(e) => handleFile(e.target.files[0])} style={{ display: 'none' }} />
          <label htmlFor="extractFileInput" className="file-upload-label"
            onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('drag-over'); }}
            onDragLeave={(e) => { e.currentTarget.classList.remove('drag-over'); }}
            onDrop={(e) => { e.preventDefault(); e.currentTarget.classList.remove('drag-over'); handleFile(e.dataTransfer.files[0]); }}>
            <span className="upload-icon">📄</span>
            <span>{fileName ? 'Upload another file' : 'Click or drag & drop a letter'}</span>
            <span className="upload-hint">PDF · Word · Image · Text — any language</span>
          </label>
        </div>
      </div>

      <div className="section-card">
        <div className="section-card-label">Or paste text directly</div>
        <textarea className="extract-textarea" placeholder="Paste letter content here..." value={manualText} onChange={e => setManualText(e.target.value)} rows={4} />
        <button className="btn-primary generate-btn" onClick={handleManualExtract} disabled={!manualText.trim()} style={{ marginTop: '0.75rem' }}>Use This Text</button>
      </div>

      {loading && <div className="extract-loading">🔍 Extracting text…</div>}

      {extractedText && (
        <>
          <div className="section-card">
            <div className="section-card-label" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>Extracted Text — {fileName}</span>
              <button className="btn-secondary" onClick={handleCopy} style={{ padding: '0.35rem 0.85rem', fontSize: '0.8rem' }}>{copied ? '✓ Copied!' : '📋 Copy'}</button>
            </div>
            <pre className="extract-text-output">{extractedText}</pre>
          </div>
          <div className="export-actions" style={{ marginTop: '-0.5rem' }}>
            <button className="export-btn export-txt" onClick={handleTxt}>
              <span className="export-icon">📄</span>
              <span className="export-label">Download TXT</span>
            </button>
            <button className="export-btn export-word" onClick={handleWord}>
              <span className="export-icon">📝</span>
              <span className="export-label">Download Word</span>
            </button>
            <button className="export-btn export-pdf" onClick={handlePdf}>
              <span className="export-icon">📑</span>
              <span className="export-label">Download PDF</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}

// ─── AI Letter Chat Page ──────────────────────────────────
function LetterChatPage({ navigateTo }) {
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [letterContent, setLetterContent] = useState('');
  const [letterFileName, setLetterFileName] = useState('');
  const chatEndRef = useRef(null);

  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }, [messages]);

  const handleFileUpload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const fn = file.name.toLowerCase();
      let text = '';
      if (file.type.startsWith('image/') || /\.(png|jpg|jpeg|gif|bmp|webp)$/.test(fn)) text = await extractTextFromFile(file);
      else if (fn.endsWith('.pdf')) text = await extractTextFromPDF(file);
      else if (fn.endsWith('.docx')) text = await extractTextFromWord(file);
      else if (fn.endsWith('.doc')) text = await extractTextFromDoc(file);
      else if (file.type === 'text/plain' || fn.endsWith('.txt')) text = await file.text();
      else { alert('Unsupported file type'); return; }
      setLetterContent(text);
      setLetterFileName(file.name);
      setMessages(prev => [...prev, { role: 'user', content: `[Attached letter: ${file.name}]` }, { role: 'assistant', content: `I've read the letter from **${file.name}**. What would you like me to do with it? I can analyze it, draft a reply, refine it, or help with anything else.` }]);
    } catch (err) { alert('Failed to read file: ' + err.message); }
  };

  const sendMessage = async () => {
    const text = input.trim();
    if (!text || loading) return;
    setInput('');
    const newMsg = { role: 'user', content: text };
    const updated = [...messages, newMsg];
    setMessages(updated);
    setLoading(true);
    try {
      const conversation = updated.map(m => `${m.role === 'user' ? 'User' : 'Assistant'}: ${m.content}`).join('\n\n');
      const question = letterContent
        ? `I have this letter:\n---\n${letterContent}\n---\n\n${conversation}\n\nAssistant:`
        : conversation + '\n\nAssistant:';
      const res = await aiService.askDoubt(letterContent, question);
      setMessages(prev => [...prev, { role: 'assistant', content: res.answer }]);
    } catch (err) {
      setMessages(prev => [...prev, { role: 'assistant', content: `⚠️ Error: ${err.message}` }]);
    }
    setLoading(false);
  };

  const handleKeyDown = (e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } };

  const clearChat = () => { setMessages([]); setLetterContent(''); setLetterFileName(''); };

  return (
    <div className="letter-chat-page">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
        <div>
          <h2>AI Letter Assistant</h2>
          <p>Chat with AI like ChatGPT — give prompts, paste letters, get instant drafts, analysis, or refinements</p>
        </div>
        {messages.length > 0 && <button className="btn-secondary" onClick={clearChat} style={{ padding: '0.4rem 0.9rem', fontSize: '0.8rem' }}>New Chat</button>}
      </div>

      <div className="chat-messages">
        {messages.length === 0 && (
          <div className="chat-empty">
            <div className="chat-empty-icon">💬</div>
            <h3>Letter Writing Assistant</h3>
            <p>Describe what letter you need, paste a letter for analysis, or ask for refinements.</p>
            <div className="chat-suggestions">
              <button className="suggestion-chip" onClick={() => setInput('Write a formal complaint letter about delayed delivery of an online order')}>Write complaint letter</button>
              <button className="suggestion-chip" onClick={() => setInput('Write a job application letter for a software developer position')}>Job application letter</button>
              <button className="suggestion-chip" onClick={() => setInput('Analyze this letter and tell me the tone, purpose, and key details')}>Analyze a letter</button>
              <button className="suggestion-chip" onClick={() => setInput('Help me write a formal business letter to propose a partnership')}>Business proposal</button>
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`chat-bubble chat-${m.role}`}>
            <div className="chat-bubble-avatar">{m.role === 'assistant' ? '🤖' : '👤'}</div>
            <div className="chat-bubble-content">{m.content}</div>
          </div>
        ))}
        {loading && (
          <div className="chat-bubble chat-assistant">
            <div className="chat-bubble-avatar">🤖</div>
            <div className="chat-bubble-content"><span className="typing-dots"><span>.</span><span>.</span><span>.</span></span></div>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      <div className="chat-input-area">
        {letterFileName && <div className="chat-attached">📎 {letterFileName} <button onClick={() => { setLetterContent(''); setLetterFileName(''); }}>✕</button></div>}
        <div className="chat-input-row">
          <label className="chat-file-btn" title="Attach a letter">📎<input type="file" accept=".png,.jpg,.jpeg,.gif,.bmp,.webp,.pdf,.doc,.docx,.txt" onChange={handleFileUpload} style={{ display: 'none' }} /></label>
          <textarea className="chat-input" placeholder="Ask me anything about letters..." value={input} onChange={e => setInput(e.target.value)} onKeyDown={handleKeyDown} rows={1} />
          <button className="chat-send-btn" onClick={sendMessage} disabled={!input.trim() || loading}>➤</button>
        </div>
      </div>
    </div>
  );
}

// ─── Upload & Batch Analyze Page ────────────────────────
function UploadAnalyzePage({ navigateTo }) {
  const [files, setFiles] = useState([]);
  const [extracting, setExtracting] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [results, setResults] = useState([]);
  const [expandedIdx, setExpandedIdx] = useState(null);

  const extractText = async (file) => {
    const fn = file.name.toLowerCase();
    if (file.type.startsWith('image/') || /\.(png|jpg|jpeg|gif|bmp|webp)$/.test(fn)) return await extractTextFromFile(file);
    if (fn.endsWith('.pdf')) return await extractTextFromPDF(file);
    if (fn.endsWith('.docx')) return await extractTextFromWord(file);
    if (fn.endsWith('.doc')) return await extractTextFromDoc(file);
    if (file.type === 'text/plain' || fn.endsWith('.txt')) return await file.text();
    throw new Error('Unsupported file type: ' + file.name);
  };

  const handleFiles = async (newFiles) => {
    const fileArray = Array.from(newFiles);
    setFiles(prev => [...prev, ...fileArray.map(f => ({ file: f, text: '', status: 'pending' }))]);
  };

  const processAll = async () => {
    setExtracting(true);
    const updated = [...files];
    for (let i = 0; i < updated.length; i++) {
      if (updated[i].status === 'done') continue;
      updated[i].status = 'extracting';
      setFiles([...updated]);
      try {
        updated[i].text = await extractText(updated[i].file);
        updated[i].status = 'extracted';
      } catch (e) {
        updated[i].status = 'error';
        updated[i].error = e.message;
      }
      setFiles([...updated]);
    }
    setExtracting(false);

    setAnalyzing(true);
    const analysisResults = [];
    for (let i = 0; i < updated.length; i++) {
      if (updated[i].status === 'error') continue;
      const analysis = await analyzeLetter(updated[i].text);
      updated[i].status = 'done';
      analysisResults.push({ fileName: updated[i].file.name, text: updated[i].text, analysis });
    }
    setFiles([...updated]);
    setResults(analysisResults);
    setAnalyzing(false);
  };

  const handleReply = (item) => {
    sessionStorage.setItem('analyzedLetter', JSON.stringify(item.analysis));
    navigateTo('reply');
  };

  const handleDraft = (item) => {
    const prompt = `Write a ${item.analysis.letterType || 'formal letter'} regarding "${item.analysis.subject || ''}". Purpose: ${item.analysis.purpose || ''}. Key details: ${item.analysis.keyDetails || ''}. Tone: ${item.analysis.tone || 'formal'}.`;
    sessionStorage.setItem('draftPrompt', prompt);
    navigateTo('generate');
  };

  return (
    <div className="upload-analyze-page">
      <div className="page-header">
        <h2>Upload & Batch Analyze</h2>
        <p>Upload multiple letters at once — we extract, analyze, and prepare them for reply or drafting</p>
      </div>

      <div className="section-card">
        <div className="section-card-label">Upload Letters</div>
        <div className="file-upload-section" style={{ marginBottom: 0 }}>
          <input type="file" id="batchFileInput" multiple
            accept=".png,.jpg,.jpeg,.gif,.bmp,.webp,.pdf,.doc,.docx,.txt"
            onChange={(e) => handleFiles(e.target.files)} style={{ display: 'none' }} />
          <label htmlFor="batchFileInput" className="file-upload-label"
            onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('drag-over'); }}
            onDragLeave={(e) => { e.currentTarget.classList.remove('drag-over'); }}
            onDrop={(e) => { e.preventDefault(); e.currentTarget.classList.remove('drag-over'); handleFiles(e.dataTransfer.files); }}>
            <span className="upload-icon">📂</span>
            <span>Click to select files (or drag & drop)</span>
            <span className="upload-hint">PDF, Word (doc/docx), Images, Text files — select multiple</span>
          </label>
        </div>
      </div>

      {files.length > 0 && (
        <div className="section-card">
          <div className="section-card-label">Selected Files ({files.length})</div>
          <div className="file-list">
            {files.map((f, i) => (
              <div key={i} className={`file-item file-${f.status}`}>
                <span className="file-item-name">📎 {f.file.name}</span>
                <span className="file-item-status">
                  {f.status === 'pending' && '⏳ Pending'}
                  {f.status === 'extracting' && '🔍 Extracting…'}
                  {f.status === 'extracted' && '✓ Text extracted'}
                  {f.status === 'done' && '✅ Analyzed'}
                  {f.status === 'error' && `❌ ${f.error}`}
                </span>
              </div>
            ))}
          </div>
          <button className="btn-primary generate-btn" onClick={processAll} disabled={extracting || analyzing} style={{ marginTop: '1rem' }}>
            {extracting ? 'Extracting Text…' : analyzing ? 'Analyzing Letters…' : '🚀 Process All Letters'}
          </button>
        </div>
      )}

      {results.length > 0 && (
        <div className="section-card">
          <div className="section-card-label">Analysis Results ({results.length})</div>
          {results.map((item, i) => (
            <div key={i} className={`analysis-accordion ${expandedIdx === i ? 'expanded' : ''}`}>
              <div className="accordion-header" onClick={() => setExpandedIdx(expandedIdx === i ? null : i)}>
                <div className="accordion-title">
                  <span className="accordion-icon">📄</span>
                  <div>
                    <strong>{item.fileName}</strong>
                    <span className="accordion-meta">{item.analysis.letterType} · {item.analysis.sender} → {item.analysis.receiver}</span>
                  </div>
                </div>
                <span className="accordion-arrow">{expandedIdx === i ? '▲' : '▼'}</span>
              </div>
              {expandedIdx === i && (
                <div className="accordion-body">
                  <div className="analysis-preview-text">
                    <h4>Original Text</h4>
                    <pre>{item.text}</pre>
                  </div>
                  <div className="analysis-details">
                    <div className="analysis-detail-item"><span>Type</span><span>{item.analysis.letterType}</span></div>
                    <div className="analysis-detail-item"><span>From</span><span>{item.analysis.sender}</span></div>
                    <div className="analysis-detail-item"><span>To</span><span>{item.analysis.receiver}</span></div>
                    <div className="analysis-detail-item"><span>Subject</span><span>{item.analysis.subject}</span></div>
                    <div className="analysis-detail-item"><span>Purpose</span><span>{item.analysis.purpose}</span></div>
                    <div className="analysis-detail-item"><span>Tone</span><span>{item.analysis.tone}</span></div>
                  </div>
                  <div className="accordion-actions">
                    <button className="btn-primary" onClick={() => handleReply(item)}>✉️ Generate Reply</button>
                    <button className="btn-secondary" onClick={() => handleDraft(item)}>📝 Draft Similar Letter</button>
                  </div>
                </div>
              )}
            </div>
          ))}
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
      } else if (fn.endsWith('.docx')) {
        setOcrProgress('Processing Word document…');
        extractedText = await extractTextFromWord(file);
      } else if (fn.endsWith('.doc')) {
        setOcrProgress('Processing Word document…');
        extractedText = await extractTextFromDoc(file);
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
    { label: 'Format Analysis', value: typeof analysis?.formatDescription === 'object' ? JSON.stringify(analysis.formatDescription) : analysis?.formatDescription },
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
  const [useOriginalFormat, setUseOriginalFormat] = useState(false);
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
          newResults[langCode] = await generateReply(analyzedLetter, langCode, replyType, customReplyType, useOriginalFormat);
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
           <p><strong>Format:</strong> {typeof analyzedLetter.formatDescription === 'object' ? JSON.stringify(analyzedLetter.formatDescription) : analyzedLetter.formatDescription || 'Standard'}</p>
         </div>
       </div>
       
       <div className="section-card">
         <div className="section-card-label">Format Preference</div>
         <label className="radio-label" style={{ cursor: 'pointer' }}>
           <input 
             type="checkbox" 
             checked={useOriginalFormat} 
             onChange={(e) => setUseOriginalFormat(e.target.checked)} 
             style={{ accentColor: 'var(--gold)' }}
           />
           <span>Match Original Letter Format (Mirror structure & alignment)</span>
         </label>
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