/**
 * App.js - Renderer Process (React)
 * UI Layer handling chat history, status display, and user input.
 */

import React, { useState, useEffect, useRef } from 'react';
import ReactMarkdown from 'react-markdown';

function App() {
  const [status, setStatus] = useState('loading'); // States: loading | downloading | ready | generating | error
  const [loadingMessage, setLoadingMessage] = useState('Initializing...');
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [error, setError] = useState(null);
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

  /**
   * Initializes the application and establishes listeners for model loading updates.
   */
  useEffect(() => {
    // Listen for status updates (e.g., download percentage) from the worker
    const removeStatusListener = window.api.onModelStatus((data) => {
      if (data.status) setStatus(data.status);
      setLoadingMessage(data.message);
    });

    async function init() {
      try {
        const res = await window.api.loadModel();
        if (res.success) {
          setStatus('ready');
          // Auto-focus input on successful load
          setTimeout(() => textareaRef.current?.focus(), 100);
        } else throw new Error(res.error);
      } catch (err) {
        setError(err.message);
        setStatus('error');
      }
    }
    init();
    return () => removeStatusListener();
  }, []);

  /**
   * Smoothly scrolls the message container to the bottom when new messages arrive.
   */
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, status]);

  /**
   * Handles user message submission. Sends history context to maintain conversation flow.
   */
  const handleSend = async () => {
    if (!input.trim() || status !== 'ready') return;
    
    const prompt = input.trim();
    const userMsg = { role: 'user', content: prompt };
    const updated = [...messages, userMsg];
    setMessages(updated);
    setInput('');
    setStatus('generating');

    try {
      // Send only the last 20 messages to keep the context window manageable
      const historyCount = 20;
      const history = updated.slice(-historyCount);
      const res = await window.api.generate(history);
      if (res.success) {
        setMessages([...updated, { role: 'assistant', content: res.response }]);
      } else throw new Error(res.error);
    } catch (err) {
      setError(err.message);
    }
    setStatus('ready');
    setTimeout(() => textareaRef.current?.focus(), 100);
  };

  const isInputDisabled = status !== 'ready';

  return (
    <div className="app">
      {/* Custom Title Bar with OS-style traffic lights and status display */}
      <header className="header">
        <div className="window-controls">
          <button className="control-btn close" onClick={() => window.api.winControl('close')} />
          <button className="control-btn minimize" onClick={() => window.api.winControl('minimize')} />
          <button className="control-btn maximize" onClick={() => window.api.winControl('maximize')} />
        </div>
        <div className="header-left">
          <h1>Gemma Chat</h1>
          <span className="model-badge">Gemma-3-1b</span>
        </div>
        <div className={`status-indicator ${status}`}>
          <span className="status-dot"></span>
          <span className="status-text">
            {status === 'loading' && 'Loading...'}
            {status === 'downloading' && 'Downloading...'}
            {status === 'ready' && 'Ready'}
            {status === 'generating' && 'Thinking...'}
            {status === 'error' && 'Error'}
          </span>
        </div>
      </header>

      {/* Chat History View with Markdown support for AI responses */}
      <div className="messages-container">
        {messages.length === 0 && status === 'ready' && (
          <div className="empty-state"><p>Welcome! How can I help you today?</p></div>
        )}
        {messages.map((msg, idx) => (
          <div key={idx} className={`message ${msg.role}`}>
            <div className="message-label">{msg.role === 'user' ? 'ME' : 'AI'}</div>
            <div className="message-content">
              {msg.role === 'assistant' ? <ReactMarkdown>{msg.content}</ReactMarkdown> : msg.content}
            </div>
          </div>
        ))}
        {status === 'generating' && (
          <div className="message assistant">
            <div className="message-label">AI</div>
            <div className="message-content generating-indicator">
              <span className="generating-text">AI is typing</span>
              <span className="dots"><span className="dot" /><span className="dot" /><span className="dot" /></span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Input area with auto-submit on Enter */}
      <div className="input-container">
        <textarea
          ref={textareaRef}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && !e.shiftKey && (e.preventDefault(), handleSend())}
          placeholder={isInputDisabled ? "Please wait..." : "Type a message..."}
          className="input-textarea"
          disabled={isInputDisabled}
        />
        <button onClick={handleSend} disabled={isInputDisabled || !input.trim()} className="send-button">
          {status === 'generating' ? '...' : 'Send'}
        </button>
      </div>

      {/* Loading/Download Overlay */}
      {(status === 'loading' || status === 'downloading') && (
        <div className="overlay"><div className="overlay-content"><div className="spinner" /><p>{loadingMessage}</p></div></div>
      )}

      {/* Persistent Error Banner */}
      {error && (
        <div className="error-banner">
          <p>System Error: {error}</p>
          <button className="retry-button" onClick={() => window.location.reload()}>Retry</button>
        </div>
      )}
    </div>
  );
}

export default App;
