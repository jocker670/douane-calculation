
import React, { useState, useEffect, useRef } from 'react';
import { Incoterm, DumRegime, CalculationInputs, CalculationResults, ChatMessage } from './types';
import { calculateDouane } from './utils/calculations';
import { exportToPdf } from './utils/pdfExport';
import { GoogleGenAI } from "@google/genai";

const App: React.FC = () => {
  const [darkMode, setDarkMode] = useState(false);
  const [isAiPanelOpen, setIsAiPanelOpen] = useState(false);
  const [isFetchingRate, setIsFetchingRate] = useState(false);
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([]);
  const [currentChatInput, setCurrentChatInput] = useState('');
  const [isChatLoading, setIsChatLoading] = useState(false);
  
  const chatEndRef = useRef<HTMLDivElement>(null);

  const [inputs, setInputs] = useState<CalculationInputs>({
    incoterm: Incoterm.FOB,
    regime: DumRegime.ONLY_023,
    valeurMerchandiseTotalEur: '',
    tauxChange: '',
    transportTotalMad: '',
    transportTotalEur: '',
    transportEur023: '',
    transportEur312: '',
    royaltiesTotalesMad: '',
    poidsBrutTotal: '',
    poidsNet023: '',
    poidsNet312: '',
    valeurEur023: '',
    valeurEur312: '',
    valeurEur312Caisses: '',
    poidsNet312Caisses: '',
    valeurEur312Palettes: '',
    poidsNet312Palettes: '',
  });
  const [results, setResults] = useState<CalculationResults | null>(null);

  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [darkMode]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [chatMessages]);

  useEffect(() => {
    const rate = parseFloat(inputs.tauxChange);
    if (isNaN(rate)) return;

    if (inputs.incoterm === Incoterm.CFR) {
      const calculatedTransport = (3500 * rate).toFixed(2);
      if (inputs.transportTotalMad !== calculatedTransport) {
        setInputs(prev => ({ ...prev, transportTotalMad: calculatedTransport }));
      }
    } else {
      if (inputs.incoterm === Incoterm.DAP && inputs.regime === DumRegime.BOTH_023_312) {
        const eur023 = parseFloat(inputs.transportEur023) || 0;
        const eur312 = parseFloat(inputs.transportEur312) || 0;
        const totalMad = ((eur023 + eur312) * rate).toFixed(2);
        if (inputs.transportTotalMad !== totalMad) {
          setInputs(prev => ({ ...prev, transportTotalMad: totalMad }));
        }
      } else if (inputs.transportTotalEur) {
        const eurVal = parseFloat(inputs.transportTotalEur);
        if (!isNaN(eurVal)) {
          const calculatedTransport = (eurVal * rate).toFixed(2);
          if (inputs.transportTotalMad !== calculatedTransport) {
            setInputs(prev => ({ ...prev, transportTotalMad: calculatedTransport }));
          }
        }
      }
    }
  }, [inputs.incoterm, inputs.regime, inputs.tauxChange, inputs.transportTotalEur, inputs.transportEur023, inputs.transportEur312]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    const { name, value } = e.target;
    setInputs(prev => ({ ...prev, [name]: value }));
  };

  const handleRegimeChange = (regime: DumRegime) => {
    setInputs(prev => ({ ...prev, regime }));
    setResults(null);
  };

  const handleIncotermChange = (incoterm: Incoterm) => {
    setInputs(prev => ({ ...prev, incoterm }));
    setResults(null);
  };

  const onCalculate = (e: React.FormEvent) => {
    e.preventDefault();
    const res = calculateDouane(inputs);
    setResults(res);
  };

  const fetchExchangeRate = async () => {
    setIsFetchingRate(true);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: "Quelle est la valeur actuelle du taux de change officiel 1 EUR en MAD (Dirham Marocain) ? Donne-moi uniquement le nombre décimal (ex: 10.8542).",
        config: {
          tools: [{ googleSearch: {} }]
        }
      });
      const text = response.text || '';
      const match = text.match(/\d+\.\d+/);
      if (match) {
        setInputs(prev => ({ ...prev, tauxChange: match[0] }));
      }
    } catch (error) {
      console.error("AI Rate Fetch error:", error);
    } finally {
      setIsFetchingRate(false);
    }
  };

  const sendChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentChatInput.trim() || isChatLoading) return;

    const userMsg: ChatMessage = { role: 'user', text: currentChatInput };
    setChatMessages(prev => [...prev, userMsg]);
    setCurrentChatInput('');
    setIsChatLoading(true);

    try {
      const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });
      const context = `L'utilisateur utilise un calculateur de douane marocaine. 
      Incoterm: ${inputs.incoterm}, Régime: ${inputs.regime}, Valeur: ${inputs.valeurMerchandiseTotalEur} EUR.
      Réponds aux questions sur les procédures DUM, les taxes d'importation au Maroc, et les Incoterms.`;

      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: currentChatInput,
        config: {
          systemInstruction: context,
          tools: [{ googleSearch: {} }]
        }
      });

      const sources = response.candidates?.[0]?.groundingMetadata?.groundingChunks?.map((chunk: any) => ({
        title: chunk.web?.title || 'Source',
        uri: chunk.web?.uri || '#'
      })) || [];

      const modelMsg: ChatMessage = { 
        role: 'model', 
        text: response.text || "Je m'excuse, je n'ai pas pu générer de réponse.",
        sources: sources.filter(s => s.uri !== '#')
      };
      setChatMessages(prev => [...prev, modelMsg]);
    } catch (error) {
      console.error("Chat error:", error);
    } finally {
      setIsChatLoading(false);
    }
  };

  const onExport = () => {
    if (results) {
      exportToPdf(inputs, results);
    }
  };

  const formatNum = (num: number, decimals = 0) => {
    const value = decimals === 0 ? Math.round(num) : num;
    return value.toLocaleString('fr-FR', { 
      minimumFractionDigits: decimals, 
      maximumFractionDigits: decimals === 0 ? 0 : 2 
    });
  };

  const isCFR = inputs.incoterm === Incoterm.CFR;
  const isDAP = inputs.incoterm === Incoterm.DAP;
  const isEXW = inputs.incoterm === Incoterm.EXW;
  const isBoth = inputs.regime === DumRegime.BOTH_023_312;
  const otherRegimeCode = (isDAP || isEXW) ? "311" : "312";

  const getIncotermTheme = (term: Incoterm) => {
    switch (term) {
      case Incoterm.FOB: return { base: 'blue', text: 'text-blue-600 dark:text-blue-400', bg: 'bg-blue-600', hover: 'hover:bg-blue-700', ring: 'ring-blue-500', light: 'bg-blue-50 dark:bg-blue-900/20', border: 'border-blue-500' };
      case Incoterm.CIF: return { base: 'emerald', text: 'text-emerald-600 dark:text-emerald-400', bg: 'bg-emerald-600', hover: 'hover:bg-emerald-700', ring: 'ring-emerald-500', light: 'bg-emerald-50 dark:bg-emerald-900/20', border: 'border-emerald-500' };
      case Incoterm.DAP: return { base: 'amber', text: 'text-amber-600 dark:text-amber-400', bg: 'bg-amber-600', hover: 'hover:bg-amber-700', ring: 'ring-amber-500', light: 'bg-amber-50 dark:bg-amber-900/20', border: 'border-amber-500' };
      case Incoterm.CFR: return { base: 'fuchsia', text: 'text-fuchsia-600 dark:text-fuchsia-400', bg: 'bg-fuchsia-600', hover: 'hover:bg-fuchsia-700', ring: 'ring-fuchsia-500', light: 'bg-fuchsia-50 dark:bg-fuchsia-900/20', border: 'border-fuchsia-500' };
      case Incoterm.EXW: return { base: 'slate', text: 'text-slate-600 dark:text-slate-400', bg: 'bg-slate-600', hover: 'hover:bg-slate-700', ring: 'ring-slate-500', light: 'bg-slate-50 dark:bg-slate-900/20', border: 'border-slate-500' };
      default: return { base: 'blue', text: 'text-blue-600 dark:text-blue-400', bg: 'bg-blue-600', hover: 'hover:bg-blue-700', ring: 'ring-blue-500', light: 'bg-blue-50 dark:bg-blue-900/20', border: 'border-blue-500' };
    }
  };

  const theme = getIncotermTheme(inputs.incoterm);
  const showTotalEurTransport = !isCFR && !(isDAP && isBoth);
  const isMadReadOnly = isCFR || (showTotalEurTransport && !!inputs.transportTotalEur) || (isDAP && isBoth);

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 transition-colors duration-500 py-10 px-4 flex flex-col relative overflow-x-hidden">
      {/* AI Sidebar Overlay */}
      <div className={`fixed inset-0 bg-slate-900/20 backdrop-blur-sm z-40 transition-opacity duration-300 ${isAiPanelOpen ? 'opacity-100' : 'opacity-0 pointer-events-none'}`} onClick={() => setIsAiPanelOpen(false)}></div>
      
      {/* AI Sidebar */}
      <aside className={`fixed top-0 right-0 h-full w-full max-w-md bg-white dark:bg-slate-900 z-50 shadow-2xl transform transition-transform duration-500 ease-out flex flex-col ${isAiPanelOpen ? 'translate-x-0' : 'translate-x-full'}`}>
        <div className="p-6 border-b border-slate-100 dark:border-slate-800 flex justify-between items-center bg-slate-50 dark:bg-slate-950">
          <div>
            <h2 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
              <span className="text-blue-500">✨</span> Assistant Douanier AI
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Expert en réglementation marocaine</p>
          </div>
          <button onClick={() => setIsAiPanelOpen(false)} className="p-2 hover:bg-slate-200 dark:hover:bg-slate-800 rounded-full transition-colors">
            <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
        
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {chatMessages.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-center space-y-4 opacity-60">
              <div className="w-16 h-16 bg-blue-100 dark:bg-blue-900/30 rounded-full flex items-center justify-center text-3xl">🤖</div>
              <p className="text-sm font-medium text-slate-500 max-w-[200px]">Posez vos questions sur la douane, les taxes ou les HS codes.</p>
              <div className="flex flex-wrap gap-2 justify-center">
                {["C'est quoi le DUM 023 ?", "Taux TVA Import ?", "Règle Incoterm CFR"].map(q => (
                  <button key={q} onClick={() => setCurrentChatInput(q)} className="text-[10px] px-3 py-1 bg-slate-100 dark:bg-slate-800 rounded-full border border-slate-200 dark:border-slate-700 hover:border-blue-400">
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}
          {chatMessages.map((msg, i) => (
            <div key={i} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div className={`max-w-[85%] p-4 rounded-2xl shadow-sm ${msg.role === 'user' ? 'bg-blue-600 text-white rounded-br-none' : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 rounded-bl-none border border-slate-200 dark:border-slate-700'}`}>
                <p className="text-sm leading-relaxed">{msg.text}</p>
                {msg.sources && msg.sources.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-slate-200 dark:border-slate-700 space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-wider opacity-50">Sources :</p>
                    {msg.sources.map((s, idx) => (
                      <a key={idx} href={s.uri} target="_blank" rel="noopener noreferrer" className="block text-[10px] text-blue-500 dark:text-blue-400 hover:underline truncate">
                        🔗 {s.title}
                      </a>
                    ))}
                  </div>
                )}
              </div>
            </div>
          ))}
          {isChatLoading && (
            <div className="flex justify-start">
              <div className="bg-slate-100 dark:bg-slate-800 p-4 rounded-2xl rounded-bl-none animate-pulse">
                <div className="flex gap-1">
                  <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce"></div>
                  <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                  <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                </div>
              </div>
            </div>
          )}
          <div ref={chatEndRef} />
        </div>
        
        <form onSubmit={sendChatMessage} className="p-6 bg-slate-50 dark:bg-slate-950 border-t border-slate-100 dark:border-slate-800">
          <div className="relative">
            <input 
              type="text" 
              value={currentChatInput} 
              onChange={(e) => setCurrentChatInput(e.target.value)} 
              placeholder="Écrivez votre question..." 
              className="w-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl py-3 pl-4 pr-12 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none dark:text-white"
            />
            <button type="submit" disabled={isChatLoading || !currentChatInput.trim()} className="absolute right-2 top-2 p-1.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors">
              <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" />
              </svg>
            </button>
          </div>
        </form>
      </aside>

      {/* Floating AI Bubble */}
      <button 
        onClick={() => setIsAiPanelOpen(true)}
        className="fixed bottom-8 right-8 w-16 h-16 bg-blue-600 text-white rounded-full shadow-2xl flex items-center justify-center hover:scale-110 active:scale-95 transition-all z-30 group"
      >
        <span className="text-2xl group-hover:rotate-12 transition-transform">✨</span>
        <span className="absolute -top-2 -left-2 bg-red-500 text-white text-[10px] font-bold px-2 py-0.5 rounded-full animate-bounce">AI</span>
      </button>

      <div className="max-w-4xl mx-auto flex-grow w-full">
        <header className="flex justify-between items-start mb-10">
          <div>
            <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-2">
              Douane <span className="text-blue-600 dark:text-blue-400">Calculations</span>
            </h1>
            <p className={`text-lg font-medium ${theme.text} opacity-90`}>
              Incoterm {inputs.incoterm} — <span className="italic font-normal text-slate-500 dark:text-slate-400">Calculateur Professionnel</span>
            </p>
          </div>
          <button 
            onClick={() => setDarkMode(!darkMode)}
            className="p-3 rounded-2xl bg-white dark:bg-slate-800 shadow-xl hover:shadow-2xl transition-all border border-slate-100 dark:border-slate-700 group active:scale-95"
            aria-label="Toggle dark mode"
          >
            {darkMode ? (
              <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-yellow-400 transition-transform group-hover:rotate-12" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 3v1m0 18v1m9-9h1M4 12H3m15.364-6.364l.707-.707M6.343 17.657l-.707.707m12.728 0l-.707-.707M6.343 6.343l.707-.707m12.728 12.728L5.99 5.99" />
              </svg>
            ) : (
              <svg xmlns="http://www.w3.org/2000/svg" className="h-6 w-6 text-indigo-600 transition-transform group-hover:-rotate-12" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20.354 15.354A9 9 0 018.646 3.646 9.003 9.003 0 0012 21a9.003 9.003 0 008.354-5.646z" />
              </svg>
            )}
          </button>
        </header>

        <main className="space-y-8">
          <section className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl overflow-hidden border border-slate-100 dark:border-slate-800 transition-all">
            <div className="flex bg-slate-100 dark:bg-slate-950 p-1.5 flex-wrap gap-1">
              {Object.values(Incoterm).map((term) => {
                const termTheme = getIncotermTheme(term);
                return (
                  <button
                    key={term}
                    onClick={() => handleIncotermChange(term)}
                    className={`flex-1 min-w-[70px] py-3 text-sm font-bold rounded-xl transition-all ${
                      inputs.incoterm === term 
                        ? `${termTheme.bg} text-white shadow-lg transform scale-105 z-10` 
                        : 'text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {term}
                  </button>
                );
              })}
            </div>

            <div className="p-8">
              <form onSubmit={onCalculate} className="space-y-8">
                <div className="flex flex-wrap gap-4">
                  <label className={`flex-1 flex items-center justify-center p-4 rounded-2xl border-2 cursor-pointer transition-all ${inputs.regime === DumRegime.ONLY_023 ? `${theme.border} ${theme.light}` : 'border-slate-200 dark:border-slate-800 bg-transparent opacity-60'}`}>
                    <input type="radio" name="regime" className="hidden" checked={inputs.regime === DumRegime.ONLY_023} onChange={() => handleRegimeChange(DumRegime.ONLY_023)} />
                    <span className={`font-bold ${inputs.regime === DumRegime.ONLY_023 ? 'text-slate-900 dark:text-white' : 'text-slate-400'}`}>DUM 023 Uniquement</span>
                  </label>
                  <label className={`flex-1 flex items-center justify-center p-4 rounded-2xl border-2 cursor-pointer transition-all ${isBoth ? `${theme.border} ${theme.light}` : 'border-slate-200 dark:border-slate-800 bg-transparent opacity-60'}`}>
                    <input type="radio" name="regime" className="hidden" checked={isBoth} onChange={() => handleRegimeChange(DumRegime.BOTH_023_312)} />
                    <span className={`font-bold ${isBoth ? 'text-slate-900 dark:text-white' : 'text-slate-400'}`}>DUM 023 + {otherRegimeCode}</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                  <div className="space-y-5">
                    <h3 className={`text-sm font-bold uppercase tracking-wider ${theme.text} border-b border-slate-100 dark:border-slate-800 pb-2`}>
                      Valeurs & Logistique
                    </h3>
                    <div className="grid grid-cols-1 gap-5">
                      <div className="group">
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-2 ml-1">Valeur Merch Totale (EUR)</label>
                        <input required type="number" step="0.01" name="valeurMerchandiseTotalEur" value={inputs.valeurMerchandiseTotalEur} onChange={handleInputChange} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 focus:ring-2 focus:outline-none transition-all dark:text-white text-slate-900" />
                      </div>
                      <div className="relative">
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-2 ml-1 flex justify-between">
                          <span>Taux de Change (MAD/EUR)</span>
                          {isFetchingRate && <span className="text-[10px] text-blue-500 animate-pulse lowercase font-normal italic">recherche en cours...</span>}
                        </label>
                        <div className="relative group/rate">
                          <input required type="number" step="0.0001" name="tauxChange" value={inputs.tauxChange} onChange={handleInputChange} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 pr-12 focus:ring-2 focus:outline-none transition-all dark:text-white text-slate-900" />
                          <button 
                            type="button" 
                            onClick={fetchExchangeRate}
                            disabled={isFetchingRate}
                            title="Obtenir le taux via AI"
                            className="absolute right-3 top-1/2 -translate-y-1/2 p-2 hover:bg-blue-100 dark:hover:bg-blue-900/30 rounded-lg text-blue-600 transition-all active:scale-90"
                          >
                            {isFetchingRate ? (
                              <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24">
                                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                              </svg>
                            ) : (
                              <span className="text-xl">✨</span>
                            )}
                          </button>
                        </div>
                      </div>
                      
                      {showTotalEurTransport && (
                        <div>
                          <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-2 ml-1">Transport Total (EUR)</label>
                          <input type="number" step="0.01" name="transportTotalEur" value={inputs.transportTotalEur} onChange={handleInputChange} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 focus:ring-2 focus:outline-none transition-all dark:text-white text-slate-900" />
                          <p className={`text-[10px] ${theme.text} mt-2 italic font-medium`}>* Conversion MAD automatique</p>
                        </div>
                      )}

                      {isDAP && isBoth && (
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-2 ml-1">Transport 023 (EUR)</label>
                            <input type="number" step="0.01" name="transportEur023" value={inputs.transportEur023} onChange={handleInputChange} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 focus:ring-2 focus:outline-none transition-all dark:text-white text-slate-900" />
                          </div>
                          <div>
                            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-2 ml-1">Transport {otherRegimeCode} (EUR)</label>
                            <input type="number" step="0.01" name="transportEur312" value={inputs.transportEur312} onChange={handleInputChange} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 focus:ring-2 focus:outline-none transition-all dark:text-white text-slate-900" />
                          </div>
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-2 ml-1">Transport Total (MAD)</label>
                        <input required type="number" step="0.01" name="transportTotalMad" value={inputs.transportTotalMad} onChange={handleInputChange} readOnly={isMadReadOnly} className={`w-full border rounded-xl p-4 focus:ring-2 focus:outline-none transition-all text-slate-900 dark:text-white ${isMadReadOnly ? 'bg-slate-100 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 cursor-not-allowed opacity-75' : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'}`} />
                        {isCFR && <p className={`text-[10px] ${theme.text} mt-2 italic font-bold`}>CFR : Fixé à 3500 EUR × Taux</p>}
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-2 ml-1">Royalties Totales (MAD)</label>
                        <input 
                          required 
                          type="number" 
                          step="0.01" 
                          name="royaltiesTotalesMad" 
                          value={isCFR ? "2300" : (isDAP && !inputs.royaltiesTotalesMad ? "0" : inputs.royaltiesTotalesMad)} 
                          onChange={handleInputChange} 
                          readOnly={isCFR}
                          className={`w-full border rounded-xl p-4 focus:ring-2 focus:outline-none transition-all text-slate-900 dark:text-white ${isCFR ? 'bg-slate-100 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 cursor-not-allowed opacity-75' : 'bg-slate-50 dark:bg-slate-800 border-slate-200 dark:border-slate-700'}`} 
                        />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-5">
                    <h3 className={`text-sm font-bold uppercase tracking-wider ${theme.text} border-b border-slate-100 dark:border-slate-800 pb-2`}>
                      Poids & Répartition {otherRegimeCode}
                    </h3>
                    <div className="grid grid-cols-1 gap-5">
                      <div>
                        <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-2 ml-1">Poids Brut Total (kg)</label>
                        <input required type="number" step="0.01" name="poidsBrutTotal" value={inputs.poidsBrutTotal} onChange={handleInputChange} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 focus:ring-2 focus:outline-none transition-all dark:text-white" />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-2 ml-1">Poids Brut 023</label>
                          <input required type="number" step="0.01" name="poidsNet023" value={inputs.poidsNet023} onChange={handleInputChange} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 focus:ring-2 transition-all dark:text-white" />
                        </div>
                        {!isCFR && (
                          <div>
                            <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-2 ml-1">Val EUR 023</label>
                            <input type="number" step="0.01" name="valeurEur023" value={inputs.valeurEur023} onChange={handleInputChange} placeholder="Auto" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 focus:ring-2 transition-all dark:text-white" />
                          </div>
                        )}
                      </div>

                      {isBoth && !isCFR && (
                        <div className="grid grid-cols-2 gap-4">
                           <div>
                              <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-2 ml-1">Poids Brut {otherRegimeCode}</label>
                              <input required type="number" step="0.01" name="poidsNet312" value={inputs.poidsNet312} onChange={handleInputChange} className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 focus:ring-2 transition-all dark:text-white" />
                           </div>
                           <div>
                              <label className="block text-xs font-bold text-slate-500 dark:text-slate-400 uppercase mb-2 ml-1">Val EUR {otherRegimeCode}</label>
                              <input type="number" step="0.01" name="valeurEur312" value={inputs.valeurEur312} onChange={handleInputChange} placeholder="Auto" className="w-full bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl p-4 focus:ring-2 transition-all dark:text-white" />
                           </div>
                        </div>
                      )}
                      
                      {isBoth && isCFR && (
                        <div className={`space-y-4 border-l-4 ${theme.border} pl-5 py-3 ${theme.light} rounded-r-2xl`}>
                           <h4 className={`text-xs font-black uppercase tracking-widest ${theme.text}`}>Breakdown DUM 312 CFR</h4>
                           <div className="grid grid-cols-2 gap-3">
                              <div>
                                 <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">Val EUR Caisses</label>
                                 <input type="number" step="0.01" name="valeurEur312Caisses" value={inputs.valeurEur312Caisses} onChange={handleInputChange} className="w-full p-3 border rounded-lg text-sm dark:bg-slate-900 bg-white dark:text-white border-slate-200 dark:border-slate-700" />
                              </div>
                              <div>
                                 <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">Poids Caisses</label>
                                 <input type="number" step="0.01" name="poidsNet312Caisses" value={inputs.poidsNet312Caisses} onChange={handleInputChange} className="w-full p-3 border rounded-lg text-sm dark:bg-slate-900 bg-white dark:text-white border-slate-200 dark:border-slate-700" />
                              </div>
                           </div>
                           <div className="grid grid-cols-2 gap-3">
                              <div>
                                 <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">Val EUR Palettes</label>
                                 <input type="number" step="0.01" name="valeurEur312Palettes" value={inputs.valeurEur312Palettes} onChange={handleInputChange} className="w-full p-3 border rounded-lg text-sm dark:bg-slate-900 bg-white dark:text-white border-slate-200 dark:border-slate-700" />
                              </div>
                              <div>
                                 <label className="block text-[10px] font-bold text-slate-500 dark:text-slate-400 uppercase mb-1">Poids Palettes</label>
                                 <input type="number" step="0.01" name="poidsNet312Palettes" value={inputs.poidsNet312Palettes} onChange={handleInputChange} className="w-full p-3 border rounded-lg text-sm dark:bg-slate-900 bg-white dark:text-white border-slate-200 dark:border-slate-700" />
                              </div>
                           </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex gap-4 pt-4">
                  <button type="submit" className={`flex-1 ${theme.bg} ${theme.hover} text-white font-black uppercase tracking-wider py-5 rounded-2xl shadow-xl transition-all active:scale-95 flex items-center justify-center gap-3`}>
                    <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" viewBox="0 0 20 20" fill="currentColor">
                      <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM9.555 7.168A1 1 0 008 8v4a1 1 0 001.555.832l3-2a1 1 0 000-1.664l-3-2z" clipRule="evenodd" />
                    </svg>
                    Lancer le Calcul
                  </button>
                  {results && (
                    <button type="button" onClick={onExport} className="px-8 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-bold rounded-2xl border border-slate-200 dark:border-slate-700 transition-all hover:bg-slate-50 dark:hover:bg-slate-700 shadow-md">
                      Export PDF
                    </button>
                  )}
                </div>
              </form>
            </div>
          </section>

          {results && (
            <section className="bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-slate-100 dark:border-slate-800 overflow-hidden animate-in fade-in slide-in-from-bottom-5 duration-500">
              <div className="p-8">
                <div className="flex items-center justify-between mb-8">
                  <h2 className="text-3xl font-black text-slate-900 dark:text-white flex items-center gap-3">
                    <span className={`w-2 h-8 ${theme.bg} rounded-full`}></span>
                    Résultats Détaillés
                  </h2>
                  <div className={`px-4 py-2 ${theme.light} ${theme.text} rounded-full font-black text-xs uppercase tracking-widest`}>
                    Valeur en Douane Marocaine
                  </div>
                </div>
                
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-separate border-spacing-y-2">
                    <thead>
                      <tr className="text-slate-400 text-[10px] font-black uppercase tracking-widest">
                        <th className="py-3 px-6">Composante</th>
                        <th className="py-3 px-6 text-center">Régime 023</th>
                        {isBoth && <th className="py-3 px-6 text-center">Total {otherRegimeCode}</th>}
                      </tr>
                    </thead>
                    <tbody className="space-y-4">
                      <tr className="bg-slate-50 dark:bg-slate-800/50 rounded-xl group transition-all">
                        <td className="py-5 px-6 font-semibold text-slate-600 dark:text-slate-300 rounded-l-2xl">Valeur Marchandise (EUR)</td>
                        <td className="py-5 px-6 text-center font-bold text-slate-900 dark:text-white">{formatNum(results.results023.valeurEur, 2)} €</td>
                        {isBoth && <td className="py-5 px-6 text-center font-bold text-slate-900 dark:text-white rounded-r-2xl">{formatNum(results.results312!.valeurEur, 2)} €</td>}
                      </tr>
                      <tr className="bg-slate-50 dark:bg-slate-800/50 rounded-xl group transition-all">
                        <td className="py-5 px-6 font-semibold text-slate-600 dark:text-slate-300 rounded-l-2xl">Valeur (MAD)</td>
                        <td className="py-5 px-6 text-center font-bold text-slate-900 dark:text-white">{formatNum(results.results023.valeurMad, 0)}</td>
                        {isBoth && <td className="py-5 px-6 text-center font-bold text-slate-900 dark:text-white rounded-r-2xl">{formatNum(results.results312!.valeurMad, 0)}</td>}
                      </tr>
                      <tr className="bg-slate-50 dark:bg-slate-800/50 rounded-xl group transition-all">
                        <td className="py-5 px-6 font-semibold text-slate-600 dark:text-slate-300 rounded-l-2xl">Transport</td>
                        <td className="py-5 px-6 text-center font-bold text-slate-900 dark:text-white">{formatNum(results.results023.transport, 0)}</td>
                        {isBoth && <td className="py-5 px-6 text-center font-bold text-slate-900 dark:text-white rounded-r-2xl">{formatNum(results.results312!.transport, 0)}</td>}
                      </tr>
                      <tr className="bg-slate-50 dark:bg-slate-800/50 rounded-xl group transition-all">
                        <td className="py-5 px-6 font-semibold text-slate-600 dark:text-slate-300 rounded-l-2xl">Royalties</td>
                        <td className="py-5 px-6 text-center font-bold text-slate-900 dark:text-white">{formatNum(results.results023.royalties, 0)}</td>
                        {isBoth && <td className="py-5 px-6 text-center font-bold text-slate-900 dark:text-white rounded-r-2xl">{formatNum(results.results312!.royalties, 0)}</td>}
                      </tr>
                      <tr className="bg-slate-50 dark:bg-slate-800/50 rounded-xl group transition-all">
                        <td className="py-5 px-6 font-semibold text-slate-600 dark:text-slate-300 rounded-l-2xl">Assurance (0.5%)</td>
                        <td className="py-5 px-6 text-center font-bold text-slate-900 dark:text-white">{formatNum(results.results023.assurance, 0)}</td>
                        {isBoth && <td className="py-5 px-6 text-center font-bold text-slate-900 dark:text-white rounded-r-2xl">{formatNum(results.results312!.assurance, 0)}</td>}
                      </tr>
                      <tr className={`${theme.light} rounded-xl group transition-all`}>
                        <td className={`py-6 px-6 font-black uppercase text-sm ${theme.text} rounded-l-2xl`}>Valeur en Douane (VD)</td>
                        <td className="py-6 px-6 text-center">
                          <span className={`text-2xl font-black ${theme.text}`}>{formatNum(results.results023.valeurEnDouane, 0)}</span>
                          <span className="text-[10px] ml-1 opacity-60">MAD</span>
                        </td>
                        {isBoth && (
                          <td className="py-6 px-6 text-center rounded-r-2xl">
                            <span className={`text-2xl font-black ${theme.text}`}>{formatNum(results.results312!.valeurEnDouane, 0)}</span>
                            <span className="text-[10px] ml-1 opacity-60">MAD</span>
                          </td>
                        )}
                      </tr>
                    </tbody>
                  </table>
                </div>
                
                {isBoth && results.results312 && (
                  <div className="mt-10 p-6 bg-slate-50 dark:bg-slate-950/50 rounded-3xl border border-slate-100 dark:border-slate-800">
                    <h3 className={`font-black text-sm uppercase tracking-widest ${theme.text} mb-6`}>Détails Spécifiques Régime {otherRegimeCode} ({inputs.incoterm})</h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                      {results.results312.subItems ? results.results312.subItems.map((item, idx) => (
                        <div key={idx} className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm transition-all hover:shadow-md">
                          <h4 className="font-black text-slate-900 dark:text-white mb-4 flex items-center justify-between">
                            <span>{item.label}</span>
                            <span className="text-[10px] text-slate-400 font-normal">Soustotal</span>
                          </h4>
                          <div className="space-y-2">
                             <p className="text-xs flex justify-between text-slate-500 dark:text-slate-400"><span>Valeur EUR:</span> <span className="font-bold text-slate-700 dark:text-slate-200">{formatNum(item.valeurEur, 2)}</span></p>
                             <p className="text-xs flex justify-between text-slate-500 dark:text-slate-400"><span>Transport:</span> <span className="font-bold text-slate-700 dark:text-slate-200">{formatNum(item.transport, 0)}</span></p>
                             <p className="text-xs flex justify-between text-slate-500 dark:text-slate-400"><span>VD Spécifique:</span> <span className={`font-black ${theme.text}`}>{formatNum(item.valeurEnDouane, 0)}</span></p>
                          </div>
                        </div>
                      )) : (
                        <div className="bg-white dark:bg-slate-900 p-6 rounded-2xl border border-slate-100 dark:border-slate-800 shadow-sm col-span-2 flex justify-between items-center">
                          <div>
                            <p className="text-xs text-slate-400 uppercase font-black mb-1">Régime {otherRegimeCode} Final</p>
                            <p className="text-sm font-semibold text-slate-700 dark:text-slate-200 italic">Configuration {inputs.incoterm} appliquée avec succès</p>
                          </div>
                          <div className="text-right">
                             <p className={`text-3xl font-black ${theme.text}`}>{formatNum(results.results312.valeurEnDouane, 0)}</p>
                             <p className="text-[10px] text-slate-400 font-bold uppercase">MAD Total VD</p>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}
        </main>
      </div>
      
      <footer className="mt-12 py-8 border-t border-slate-200 dark:border-slate-900 text-center">
        <p className="text-slate-400 dark:text-slate-600 text-sm font-medium tracking-wide">
          Designed by <span className="text-slate-600 dark:text-slate-400 font-bold">Abdellah</span>
        </p>
        <p className="text-slate-300 dark:text-slate-700 text-[10px] mt-1 uppercase font-black tracking-widest">
          © 2026 Tous droits réservés
        </p>
      </footer>
    </div>
  );
};

export default App;
