// ============================================
// AI STUDY COACH - ULTIMATE ENHANCED VERSION
// ============================================

let conversationHistory = [];
let userContext = null;
let isGenerating = false;
let currentAbortController = null;
let bookmarkedMessages = [];
let draftMessage = '';
let sessionStartTime = Date.now();
let messageTimestamps = [];

// Feature Flags
let ttsEnabled = false;
let markdownEnabled = true;
let codeHighlightEnabled = true;
let autosaveEnabled = true;
let soundEffectsEnabled = true;

// TTS Variables
let speechSynthesis = window.speechSynthesis;
let currentUtterance = null;

// ============================================
// INITIALIZATION
// ============================================

async function init() {
    console.log('Initializing AI Coach Chat Ultra...');
    
    // Load settings from localStorage
    loadSettings();
    
    // Load user context
    try {
        await loadUserContext();
    } catch (error) {
        console.log('Running in standalone mode');
    }

    // Load chat history
    loadChatHistory();

    // Load draft message
    loadDraft();

    // Load bookmarks
    loadBookmarks();

    // Focus input
    const chatInput = document.getElementById('chatInput');
    if (chatInput) {
        chatInput.focus();
        console.log('Chat input ready');
    }

    // Setup keyboard shortcuts
    setupKeyboardShortcuts();

    // Setup markdown parser
    setupMarkdown();

    console.log('AI Coach Chat Ultra initialized successfully! 🚀');
}

async function loadUserContext() {
    try {
        const response = await fetch('../api/AI.php');
        
        // FIXED: Check response status first
        if (!response.ok) {
            console.log('API not available, running in demo mode');
            updateStatus('Demo mode • Please log in for full features');
            
            // Show a one-time warning about demo mode
            const hasShownWarning = localStorage.getItem('demoModeWarningShown');
            if (!hasShownWarning) {
                showToast('Running in demo mode. Log in for personalized features.', 'info');
                localStorage.setItem('demoModeWarningShown', 'true');
            }
            return;
        }
        
        const result = await response.json();
        
        if (result.success) {
            userContext = result.data;
            updateStatus('Online • All systems ready');
            // Clear demo warning flag since user is now logged in
            localStorage.removeItem('demoModeWarningShown');
        } else {
            updateStatus('Limited mode • Some features unavailable');
            showToast('Some features may be limited', 'info');
        }
    } catch (error) {
        console.log('API not available, running in demo mode');
        updateStatus('Demo mode • Please log in');
    }
}

function updateStatus(text) {
    const statusEl = document.getElementById('statusText');
    if (statusEl) {
        // FIXED: Color-code status based on mode
        const isError = text.includes('Demo') || text.includes('Limited') || text.includes('mode');
        const color = isError ? 'var(--warning)' : 'var(--success)';
        statusEl.innerHTML = `<i class="fas fa-circle" style="font-size: 8px; color: ${color};"></i> ${text}`;
    }
}

// ============================================
// SETTINGS MANAGEMENT
// ============================================

function loadSettings() {
    const settings = JSON.parse(localStorage.getItem('aiCoachSettings') || '{}');
    
    ttsEnabled = settings.ttsEnabled || false;
    markdownEnabled = settings.markdownEnabled !== false;
    codeHighlightEnabled = settings.codeHighlightEnabled !== false;
    autosaveEnabled = settings.autosaveEnabled !== false;
    soundEffectsEnabled = settings.soundEffectsEnabled !== false;
    
    // Update UI
    document.getElementById('ttsEnabled').checked = ttsEnabled;
    document.getElementById('markdownEnabled').checked = markdownEnabled;
    document.getElementById('codeHighlight').checked = codeHighlightEnabled;
    document.getElementById('autosave').checked = autosaveEnabled;
    document.getElementById('soundEffects').checked = soundEffectsEnabled;
    
    // Update theme
    const theme = settings.theme || 'dark';
    document.body.setAttribute('data-theme', theme);
    document.getElementById('themeToggle').checked = theme === 'dark';
    
    updateTTSButton();
}

function saveSettings() {
    const settings = {
        ttsEnabled,
        markdownEnabled,
        codeHighlightEnabled,
        autosaveEnabled,
        soundEffectsEnabled,
        theme: document.body.getAttribute('data-theme')
    };
    localStorage.setItem('aiCoachSettings', JSON.stringify(settings));
}

function toggleTTSEnabled() {
    ttsEnabled = document.getElementById('ttsEnabled').checked;
    saveSettings();
    updateTTSButton();
    showToast(ttsEnabled ? 'Text-to-Speech enabled' : 'Text-to-Speech disabled', 'info');
}

function updateTTSButton() {
    const btn = document.getElementById('ttsToggle');
    if (btn) {
        btn.classList.toggle('active', ttsEnabled);
        btn.innerHTML = ttsEnabled ? '<i class="fas fa-volume-up"></i>' : '<i class="fas fa-volume-mute"></i>';
    }
}

function toggleTheme() {
    const isDark = document.getElementById('themeToggle').checked;
    document.body.setAttribute('data-theme', isDark ? 'dark' : 'light');
    saveSettings();
    showToast(`Switched to ${isDark ? 'dark' : 'light'} theme`, 'info');
}

// ============================================
// MESSAGE HANDLING
// ============================================

function addMessage(role, content, animate = true, speakIt = false) {
    const messagesEl = document.getElementById('messages');
    if (!messagesEl) {
        console.error('Messages container not found!');
        return null;
    }
    
    // Remove welcome screen
    const welcome = messagesEl.querySelector('.welcome-message');
    if (welcome) {
        welcome.remove();
    }

    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${role}`;
    messageDiv.setAttribute('data-message-id', Date.now());
    
    if (animate) {
        messageDiv.style.animation = 'slideIn 0.4s cubic-bezier(0.16, 1, 0.3, 1)';
    }

    const time = new Date().toLocaleTimeString('en-US', { 
        hour: '2-digit', 
        minute: '2-digit' 
    });

    const isUser = role === 'user';
    const avatar = isUser ? '👤' : '🤖';

    // Process content based on settings
    let processedContent = content;
    if (!isUser && markdownEnabled) {
        processedContent = marked.parse(content);
    } else {
        processedContent = escapeHtml(content).replace(/\n/g, '<br>');
    }

    messageDiv.innerHTML = `
        <div class="message-avatar">${avatar}</div>
        <div class="message-wrapper">
            <div class="message-content" id="msg-${Date.now()}">
                ${processedContent}
            </div>
            <div class="message-actions">
                ${!isUser ? `
                    <button class="message-action-btn" onclick="copyMessage(this)" title="Copy">
                        <i class="fas fa-copy"></i>
                    </button>
                    <button class="message-action-btn" onclick="speakMessage(this)" title="Speak">
                        <i class="fas fa-volume-up"></i>
                    </button>
                ` : ''}
                <button class="message-action-btn" onclick="toggleBookmark(this)" title="Bookmark">
                    <i class="far fa-star"></i>
                </button>
                ${!isUser ? `
                    <button class="message-action-btn" onclick="regenerateResponse(this)" title="Regenerate">
                        <i class="fas fa-sync-alt"></i>
                    </button>
                ` : ''}
            </div>
            <div class="message-time">
                <i class="far fa-clock"></i>
                ${time}
            </div>
        </div>
    `;

    messagesEl.appendChild(messageDiv);
    messagesEl.scrollTop = messagesEl.scrollHeight;

    // Highlight code if enabled
    if (codeHighlightEnabled && !isUser) {
        messageDiv.querySelectorAll('pre code').forEach((block) => {
            hljs.highlightElement(block);
        });
    }

    // Add to history
    conversationHistory.push({
        role: role === 'user' ? 'user' : 'assistant',
        content: content,
        timestamp: new Date().toISOString(),
        messageId: messageDiv.getAttribute('data-message-id')
    });

    // Track message timestamp for analytics
    messageTimestamps.push(Date.now());

    saveChatHistory();

    // Text-to-Speech for AI responses
    if (ttsEnabled && !isUser && speakIt) {
        speakText(content);
    }

    // Play sound effect
    if (soundEffectsEnabled) {
        playSound(isUser ? 'send' : 'receive');
    }

    return messageDiv.querySelector('.message-content');
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

function showTypingIndicator() {
    const messagesEl = document.getElementById('messages');
    if (!messagesEl) return;
    
    const welcome = messagesEl.querySelector('.welcome-message');
    if (welcome) welcome.remove();

    removeTypingIndicator();

    const typingDiv = document.createElement('div');
    typingDiv.className = 'message coach';
    typingDiv.id = 'typingIndicator';
    typingDiv.innerHTML = `
        <div class="message-avatar">🤖</div>
        <div class="message-wrapper">
            <div class="message-content">
                <div class="typing-indicator">
                    <div class="typing-dot"></div>
                    <div class="typing-dot"></div>
                    <div class="typing-dot"></div>
                </div>
            </div>
        </div>
    `;

    messagesEl.appendChild(typingDiv);
    messagesEl.scrollTop = messagesEl.scrollHeight;
}

function removeTypingIndicator() {
    const indicator = document.getElementById('typingIndicator');
    if (indicator) indicator.remove();
}

// ============================================
// SEND MESSAGE
// ============================================

async function sendMessage() {
    console.log('sendMessage called');
    
    if (isGenerating) {
        console.log('Already generating, stopping...');
        stopGeneration();
        return;
    }

    const input = document.getElementById('chatInput');
    if (!input) {
        console.error('Chat input not found!');
        return;
    }

    const message = input.value.trim();
    console.log('Message:', message);

    if (!message) {
        console.log('Empty message, ignoring');
        return;
    }

    // Add user message
    console.log('Adding user message to chat...');
    addMessage('user', message);

    // Clear input and draft
    input.value = '';
    autoResize(input);
    draftMessage = '';
    if (autosaveEnabled) {
        localStorage.removeItem('aiCoachDraft');
    }

    // Show typing indicator
    showTypingIndicator();

    // Generate AI response with streaming
    await generateResponseStreaming(message);
}

// ============================================
// STREAMING RESPONSE HANDLER
// ============================================

async function generateResponseStreaming(userMessage) {
    isGenerating = true;
    updateSendButton(true);
    
    currentAbortController = new AbortController();

    try {
        const response = await fetch('../api/ai-coach-chat.php', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                message: userMessage,
                history: conversationHistory.slice(-10),
                stream: true
            }),
            signal: currentAbortController.signal
        });

        // FIXED: Better error message with status code
        if (!response.ok) {
            const errorText = await response.text().catch(() => '');
            console.error('API Error:', response.status, errorText);
            throw new Error(`Server error (${response.status}). Please check that you are logged in and try again.`);
        }

        removeTypingIndicator();

        const messageContentEl = addMessage('coach', '', true, false);
        let fullResponse = '';

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        
        // FIXED: Track errors properly
        let hasError = false;
        let errorMessage = '';

        while (true) {
            const { done, value } = await reader.read();
            
            if (done) {
                console.log('Stream complete');
                break;
            }

            const chunk = decoder.decode(value, { stream: true });
            const lines = chunk.split('\n');
            
            for (const line of lines) {
                if (line.startsWith('data: ')) {
                    const dataStr = line.substring(6);
                    
                    if (dataStr === '[DONE]') {
                        console.log('Received [DONE] signal');
                        continue;
                    }
                    
                    try {
                        const data = JSON.parse(dataStr);
                        
                        // FIXED: Handle error type properly
                        if (data.type === 'error' || data.error) {
                            hasError = true;
                            errorMessage = data.error || 'Unknown error occurred';
                            console.error('Server error:', errorMessage);
                            
                            // Display the actual error message with styling
                            messageContentEl.innerHTML = `
                                <div style="color: var(--error); padding: 15px; background: rgba(255,59,48,0.1); 
                                            border-radius: 8px; border-left: 3px solid var(--error);">
                                    <strong>⚠️ Error:</strong> ${errorMessage}
                                    ${errorMessage.includes('authenticated') || errorMessage.includes('log in') ? 
                                        '<br><br><small>Please log in to use the AI Coach. You can still browse, but personalized features require authentication.</small>' : 
                                        '<br><br><small>Please try again or contact support if the issue persists.</small>'
                                    }
                                </div>
                            `;
                            break;
                        }
                        
                        if (data.type === 'chunk' && data.content) {
                            fullResponse += data.content;
                            
                            // Update message with markdown if enabled
                            if (markdownEnabled) {
                                messageContentEl.innerHTML = marked.parse(fullResponse);
                                // Highlight code
                                if (codeHighlightEnabled) {
                                    messageContentEl.querySelectorAll('pre code').forEach((block) => {
                                        hljs.highlightElement(block);
                                    });
                                }
                            } else {
                                messageContentEl.textContent = fullResponse;
                            }
                            
                            // Auto-scroll
                            const messagesEl = document.getElementById('messages');
                            messagesEl.scrollTop = messagesEl.scrollHeight;
                        }
                        
                        if (data.type === 'complete') {
                            console.log('Response complete');
                            
                            // Update conversation history with final response
                            const lastMessage = conversationHistory[conversationHistory.length - 1];
                            if (lastMessage && lastMessage.role === 'assistant') {
                                lastMessage.content = fullResponse;
                            }
                            
                            // Speak the response if TTS is enabled
                            if (ttsEnabled && fullResponse) {
                                speakText(fullResponse);
                            }
                        }
                        
                    } catch (e) {
                        console.error('Error parsing SSE data:', e);
                    }
                }
            }
            
            // FIXED: Stop processing if error encountered
            if (hasError) {
                showToast(errorMessage, 'error');
                break;
            }
        }

    } catch (error) {
        console.error('Streaming error:', error);
        removeTypingIndicator();
        
        if (error.name === 'AbortError') {
            showToast('Generation stopped', 'info');
        } else {
            // FIXED: Show actual error message with helpful hints
            const errorMsg = error.message || 'Connection failed';
            const fallbackResponse = `
                <div style="color: var(--error); padding: 15px; background: rgba(255,59,48,0.1); 
                            border-radius: 8px; border-left: 3px solid var(--error);">
                    <strong>⚠️ Connection Error:</strong> ${errorMsg}
                    <br><br>
                    <small>Possible causes:</small>
                    <ul style="margin: 10px 0 0 20px; font-size: 0.9em;">
                        <li>You might not be logged in</li>
                        <li>The server might be unavailable</li>
                        <li>Your session might have expired</li>
                    </ul>
                    <small>Please try refreshing the page or logging in again.</small>
                </div>
            `;
            addMessage('coach', fallbackResponse, true, false);
            showToast(errorMsg, 'error');
        }
    } finally {
        isGenerating = false;
        updateSendButton(false);
        currentAbortController = null;
    }
}

function stopGeneration() {
    if (currentAbortController) {
        currentAbortController.abort();
        currentAbortController = null;
    }
    isGenerating = false;
    updateSendButton(false);
    removeTypingIndicator();
    
    // Stop any ongoing speech
    if (speechSynthesis.speaking) {
        speechSynthesis.cancel();
    }
}

function updateSendButton(isGenerating) {
    const btn = document.getElementById('sendBtn');
    if (!btn) return;
    
    if (isGenerating) {
        btn.innerHTML = '<i class="fas fa-stop"></i>';
        btn.classList.add('stop');
        btn.title = 'Stop Generation';
    } else {
        btn.innerHTML = '<i class="fas fa-paper-plane"></i>';
        btn.classList.remove('stop');
        btn.title = 'Send Message';
    }
}

// ============================================
// TEXT-TO-SPEECH
// ============================================

function toggleTTS() {
    ttsEnabled = !ttsEnabled;
    document.getElementById('ttsEnabled').checked = ttsEnabled;
    saveSettings();
    updateTTSButton();
    
    if (!ttsEnabled && speechSynthesis.speaking) {
        speechSynthesis.cancel();
    }
    
    showToast(ttsEnabled ? 'Text-to-Speech enabled' : 'Text-to-Speech disabled', 'info');
}

function speakText(text) {
    if (!speechSynthesis) {
        console.error('Speech synthesis not supported');
        return;
    }
    
    // Cancel any ongoing speech
    speechSynthesis.cancel();
    
    // Remove markdown and HTML for clean speech
    const cleanText = text
        .replace(/[#*_`~]/g, '')
        .replace(/<[^>]*>/g, '')
        .replace(/\n+/g, '. ')
        .trim();
    
    if (!cleanText) return;
    
    currentUtterance = new SpeechSynthesisUtterance(cleanText);
    currentUtterance.rate = 1.0;
    currentUtterance.pitch = 1.0;
    currentUtterance.volume = 1.0;
    
    // Get a nice voice if available
    const voices = speechSynthesis.getVoices();
    const preferredVoice = voices.find(voice => 
        voice.name.includes('Google') || 
        voice.name.includes('Microsoft') ||
        voice.lang.startsWith('en')
    );
    if (preferredVoice) {
        currentUtterance.voice = preferredVoice;
    }
    
    speechSynthesis.speak(currentUtterance);
}

function speakMessage(button) {
    const messageContent = button.closest('.message-wrapper').querySelector('.message-content');
    const text = messageContent.textContent;
    speakText(text);
    showToast('Reading message...', 'info');
}

// ============================================
// VOICE INPUT (ENHANCED)
// ============================================

let recognition = null;
let isRecording = false;

function initSpeechRecognition() {
    if ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window) {
        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        recognition = new SpeechRecognition();
        recognition.continuous = false;
        recognition.interimResults = true;
        recognition.lang = 'en-US';

        recognition.onresult = (event) => {
            const transcript = Array.from(event.results)
                .map(result => result[0])
                .map(result => result.transcript)
                .join('');
            
            const input = document.getElementById('chatInput');
            if (input) {
                input.value = transcript;
                autoResize(input);
            }
        };

        recognition.onerror = (event) => {
            console.error('Speech error:', event.error);
            stopVoice();
            showToast('Voice input error: ' + event.error, 'error');
        };

        recognition.onend = () => {
            stopVoice();
        };
    }
}

function toggleVoiceInput() {
    if (isRecording) {
        stopVoice();
    } else {
        startVoice();
    }
}

function startVoice() {
    if (!recognition) {
        initSpeechRecognition();
    }

    if (!recognition) {
        showToast('Voice input not supported in this browser', 'error');
        return;
    }

    try {
        recognition.start();
        isRecording = true;
        
        const btn = document.getElementById('voiceBtn');
        if (btn) {
            btn.classList.add('recording');
        }
        
        const visualizer = document.getElementById('voiceVisualizer');
        if (visualizer) {
            visualizer.classList.add('active');
        }
        
        showToast('Listening...', 'info');
    } catch (error) {
        console.error('Failed to start voice:', error);
        showToast('Failed to start voice input', 'error');
    }
}

function stopVoice() {
    if (recognition) {
        recognition.stop();
    }
    isRecording = false;
    
    const btn = document.getElementById('voiceBtn');
    if (btn) {
        btn.classList.remove('recording');
    }
    
    const visualizer = document.getElementById('voiceVisualizer');
    if (visualizer) {
        visualizer.classList.remove('active');
    }
}

// ============================================
// MESSAGE ACTIONS
// ============================================

function copyMessage(button) {
    const messageContent = button.closest('.message-wrapper').querySelector('.message-content');
    const text = messageContent.textContent;
    
    navigator.clipboard.writeText(text).then(() => {
        showToast('Message copied to clipboard', 'success');
        button.innerHTML = '<i class="fas fa-check"></i>';
        setTimeout(() => {
            button.innerHTML = '<i class="fas fa-copy"></i>';
        }, 2000);
    });
}

function toggleBookmark(button) {
    const messageEl = button.closest('.message');
    const messageId = messageEl.getAttribute('data-message-id');
    
    const isBookmarked = bookmarkedMessages.includes(messageId);
    
    if (isBookmarked) {
        bookmarkedMessages = bookmarkedMessages.filter(id => id !== messageId);
        messageEl.classList.remove('bookmarked');
        button.querySelector('i').classList.remove('fas');
        button.querySelector('i').classList.add('far');
        showToast('Bookmark removed', 'info');
    } else {
        bookmarkedMessages.push(messageId);
        messageEl.classList.add('bookmarked');
        button.querySelector('i').classList.remove('far');
        button.querySelector('i').classList.add('fas');
        showToast('Message bookmarked', 'success');
    }
    
    saveBookmarks();
    updateAnalytics();
}

async function regenerateResponse(button) {
    const messageEl = button.closest('.message');
    const messageId = messageEl.getAttribute('data-message-id');
    
    // Find the user message before this AI message
    const messages = Array.from(document.querySelectorAll('.message'));
    const currentIndex = messages.indexOf(messageEl);
    
    if (currentIndex > 0) {
        const userMessageEl = messages[currentIndex - 1];
        if (userMessageEl.classList.contains('user')) {
            const userMessageContent = userMessageEl.querySelector('.message-content').textContent;
            
            // Remove the current AI message
            messageEl.remove();
            
            // Remove from history
            conversationHistory = conversationHistory.filter(msg => msg.messageId !== messageId);
            
            // Show typing indicator
            showTypingIndicator();
            
            // Regenerate
            await generateResponseStreaming(userMessageContent);
            
            showToast('Response regenerated', 'success');
        }
    }
}

// ============================================
// BOOKMARKS
// ============================================

function saveBookmarks() {
    localStorage.setItem('aiCoachBookmarks', JSON.stringify(bookmarkedMessages));
}

function loadBookmarks() {
    const saved = localStorage.getItem('aiCoachBookmarks');
    if (saved) {
        try {
            bookmarkedMessages = JSON.parse(saved);
            
            // Restore bookmark UI
            bookmarkedMessages.forEach(messageId => {
                const messageEl = document.querySelector(`[data-message-id="${messageId}"]`);
                if (messageEl) {
                    messageEl.classList.add('bookmarked');
                    const bookmarkBtn = messageEl.querySelector('.message-actions button:nth-child(2)');
                    if (bookmarkBtn) {
                        bookmarkBtn.querySelector('i').classList.remove('far');
                        bookmarkBtn.querySelector('i').classList.add('fas');
                    }
                }
            });
        } catch (error) {
            console.error('Failed to load bookmarks:', error);
        }
    }
}

// ============================================
// CHAT HISTORY
// ============================================

function saveChatHistory() {
    try {
        localStorage.setItem('aiCoachHistory', JSON.stringify(conversationHistory));
    } catch (error) {
        console.error('Failed to save history:', error);
    }
}

function loadChatHistory() {
    try {
        const saved = localStorage.getItem('aiCoachHistory');
        if (saved) {
            conversationHistory = JSON.parse(saved);
            
            // Restore messages
            const messagesEl = document.getElementById('messages');
            if (messagesEl && conversationHistory.length > 0) {
                messagesEl.innerHTML = '';
                
                conversationHistory.forEach(msg => {
                    addMessage(
                        msg.role === 'user' ? 'user' : 'coach',
                        msg.content,
                        false,
                        false
                    );
                });
            }
        }
    } catch (error) {
        console.error('Failed to load history:', error);
    }
}

function clearChat() {
    if (confirm('Start a new conversation? This will clear the current chat.')) {
        conversationHistory = [];
        bookmarkedMessages = [];
        saveChatHistory();
        saveBookmarks();
        
        const messagesEl = document.getElementById('messages');
        if (messagesEl) {
            messagesEl.innerHTML = `
                <div class="welcome-message">
                    <div class="welcome-icon">🎓</div>
                    <h3>Welcome to AI Study Coach Ultra!</h3>
                    <p>Your ultimate AI-powered study companion with advanced features</p>
                    <div class="suggestion-chips">
                        <div class="suggestion-chip" onclick="sendQuickMessage('How am I doing overall?')">
                            <i class="fas fa-chart-line"></i>
                            Performance Overview
                        </div>
                        <div class="suggestion-chip" onclick="sendQuickMessage('What should I focus on?')">
                            <i class="fas fa-bullseye"></i>
                            Study Plan
                        </div>
                        <div class="suggestion-chip" onclick="sendQuickMessage('Show my progress trends')">
                            <i class="fas fa-chart-bar"></i>
                            Progress Trends
                        </div>
                        <div class="suggestion-chip" onclick="sendQuickMessage('I need motivation')">
                            <i class="fas fa-fire"></i>
                            Motivate Me
                        </div>
                    </div>
                </div>
            `;
        }
        
        showToast('New chat started', 'success');
    }
}

// ============================================
// DRAFT MANAGEMENT
// ============================================

function saveDraft() {
    if (!autosaveEnabled) return;
    
    const input = document.getElementById('chatInput');
    if (input) {
        draftMessage = input.value;
        localStorage.setItem('aiCoachDraft', draftMessage);
    }
}

function loadDraft() {
    if (!autosaveEnabled) return;
    
    const saved = localStorage.getItem('aiCoachDraft');
    if (saved) {
        const input = document.getElementById('chatInput');
        if (input) {
            input.value = saved;
            autoResize(input);
            draftMessage = saved;
        }
    }
}

// ============================================
// EXPORT FUNCTIONALITY
// ============================================

function openExportModal() {
    openModal('exportModal');
}

function exportChat(format) {
    if (conversationHistory.length === 0) {
        showToast('No messages to export', 'error');
        closeModal('exportModal');
        return;
    }

    const timestamp = new Date().toISOString().split('T')[0];
    let content, mimeType, extension;

    switch(format) {
        case 'txt':
            content = conversationHistory.map(msg => {
                const role = msg.role === 'user' ? 'You' : 'AI Coach';
                const time = msg.timestamp ? new Date(msg.timestamp).toLocaleString() : '';
                return `${role} [${time}]:\n${msg.content}\n${'='.repeat(80)}\n`;
            }).join('\n');
            mimeType = 'text/plain';
            extension = 'txt';
            break;

        case 'json':
            content = JSON.stringify({
                exported: new Date().toISOString(),
                sessionStart: new Date(sessionStartTime).toISOString(),
                messages: conversationHistory,
                bookmarks: bookmarkedMessages
            }, null, 2);
            mimeType = 'application/json';
            extension = 'json';
            break;

        case 'html':
            content = generateHTMLExport();
            mimeType = 'text/html';
            extension = 'html';
            break;

        case 'md':
            content = generateMarkdownExport();
            mimeType = 'text/markdown';
            extension = 'md';
            break;

        case 'pdf':
            generatePDFExport();
            closeModal('exportModal');
            return;

        default:
            showToast('Unknown export format', 'error');
            return;
    }

    downloadFile(content, `ai-coach-chat-${timestamp}.${extension}`, mimeType);
    showToast('Chat exported successfully!', 'success');
    closeModal('exportModal');
}

function generateHTMLExport() {
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <title>AI Coach Chat Export</title>
    <style>
        body { 
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif;
            max-width: 900px; 
            margin: 50px auto; 
            padding: 30px; 
            background: #f8fafc;
            line-height: 1.6;
        }
        h1 { 
            color: #2563eb;
            border-bottom: 3px solid #2563eb;
            padding-bottom: 15px;
        }
        .meta {
            background: #fff;
            padding: 15px;
            border-radius: 8px;
            margin: 20px 0;
            border-left: 4px solid #2563eb;
        }
        .message { 
            margin: 25px 0; 
            padding: 20px; 
            border-radius: 12px; 
            box-shadow: 0 2px 8px rgba(0,0,0,0.1);
        }
        .user { 
            background: linear-gradient(135deg, #2563eb, #3b82f6);
            color: white;
            margin-left: 60px; 
        }
        .assistant { 
            background: white; 
            margin-right: 60px;
            border: 1px solid #e2e8f0;
        }
        .role { 
            font-weight: 700; 
            margin-bottom: 10px;
            font-size: 14px;
            text-transform: uppercase;
            letter-spacing: 0.5px;
        }
        .user .role { color: rgba(255,255,255,0.9); }
        .assistant .role { color: #2563eb; }
        .timestamp { 
            font-size: 12px;
            opacity: 0.7;
            margin-top: 10px;
            font-style: italic;
        }
        .content {
            white-space: pre-wrap;
            word-wrap: break-word;
        }
        .bookmarked {
            border-left: 4px solid #f59e0b;
        }
        .bookmarked::before {
            content: '⭐ Bookmarked';
            display: block;
            font-size: 12px;
            color: #f59e0b;
            font-weight: 600;
            margin-bottom: 8px;
        }
    </style>
</head>
<body>
    <h1>🤖 AI Study Coach Conversation</h1>
    <div class="meta">
        <strong>Exported:</strong> ${new Date().toLocaleString()}<br>
        <strong>Session Started:</strong> ${new Date(sessionStartTime).toLocaleString()}<br>
        <strong>Total Messages:</strong> ${conversationHistory.length}<br>
        <strong>Bookmarked:</strong> ${bookmarkedMessages.length}
    </div>
    ${conversationHistory.map(msg => {
        const isBookmarked = bookmarkedMessages.includes(msg.messageId);
        return `
        <div class="message ${msg.role} ${isBookmarked ? 'bookmarked' : ''}">
            <div class="role">${msg.role === 'user' ? '👤 You' : '🤖 AI Coach'}</div>
            <div class="content">${escapeHtml(msg.content)}</div>
            ${msg.timestamp ? `<div class="timestamp">${new Date(msg.timestamp).toLocaleString()}</div>` : ''}
        </div>
    `}).join('')}
</body>
</html>`;
}

function generateMarkdownExport() {
    let md = `# 🤖 AI Study Coach Conversation\n\n`;
    md += `**Exported:** ${new Date().toLocaleString()}\n`;
    md += `**Session Started:** ${new Date(sessionStartTime).toLocaleString()}\n`;
    md += `**Total Messages:** ${conversationHistory.length}\n`;
    md += `**Bookmarked:** ${bookmarkedMessages.length}\n\n`;
    md += `---\n\n`;
    
    conversationHistory.forEach(msg => {
        const isBookmarked = bookmarkedMessages.includes(msg.messageId);
        const role = msg.role === 'user' ? '👤 **You**' : '🤖 **AI Coach**';
        const bookmark = isBookmarked ? ' ⭐' : '';
        const time = msg.timestamp ? ` - *${new Date(msg.timestamp).toLocaleString()}*` : '';
        
        md += `## ${role}${bookmark}${time}\n\n`;
        md += `${msg.content}\n\n`;
        md += `---\n\n`;
    });
    
    return md;
}

function generatePDFExport() {
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    
    let y = 20;
    const lineHeight = 7;
    const margin = 20;
    const maxWidth = 170;
    
    // Title
    doc.setFontSize(20);
    doc.setTextColor(37, 99, 235);
    doc.text('AI Study Coach Conversation', margin, y);
    y += 15;
    
    // Metadata
    doc.setFontSize(10);
    doc.setTextColor(100, 100, 100);
    doc.text(`Exported: ${new Date().toLocaleString()}`, margin, y);
    y += 6;
    doc.text(`Total Messages: ${conversationHistory.length}`, margin, y);
    y += 10;
    
    // Messages
    conversationHistory.forEach((msg, index) => {
        if (y > 270) {
            doc.addPage();
            y = 20;
        }
        
        // Role
        doc.setFontSize(12);
        doc.setTextColor(0, 0, 0);
        doc.setFont(undefined, 'bold');
        const role = msg.role === 'user' ? 'You' : 'AI Coach';
        doc.text(role, margin, y);
        y += lineHeight;
        
        // Content
        doc.setFont(undefined, 'normal');
        doc.setFontSize(10);
        const lines = doc.splitTextToSize(msg.content, maxWidth);
        lines.forEach(line => {
            if (y > 270) {
                doc.addPage();
                y = 20;
            }
            doc.text(line, margin, y);
            y += lineHeight;
        });
        
        y += 5; // Space between messages
    });
    
    doc.save(`ai-coach-chat-${new Date().toISOString().split('T')[0]}.pdf`);
    showToast('PDF exported successfully!', 'success');
}

function downloadFile(content, filename, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
}

// ============================================
// SEARCH FUNCTIONALITY
// ============================================

function openSearchModal() {
    openModal('searchModal');
    setTimeout(() => {
        document.getElementById('searchInput').focus();
    }, 100);
}

function performSearch() {
    const query = document.getElementById('searchInput').value.toLowerCase();
    const resultsEl = document.getElementById('searchResults');
    
    if (!query) {
        resultsEl.innerHTML = '<p style="text-align: center; color: var(--text-muted); padding: 20px;">Start typing to search...</p>';
        return;
    }
    
    const results = conversationHistory.filter(msg => 
        msg.content.toLowerCase().includes(query)
    );
    
    if (results.length === 0) {
        resultsEl.innerHTML = '<p style="text-align: center; color: var(--text-muted); padding: 20px;">No results found</p>';
        return;
    }
    
    resultsEl.innerHTML = results.map(msg => {
        const role = msg.role === 'user' ? 'You' : 'AI Coach';
        const preview = msg.content.substring(0, 100) + (msg.content.length > 100 ? '...' : '');
        const time = msg.timestamp ? new Date(msg.timestamp).toLocaleString() : '';
        
        return `
            <div class="search-result-item" onclick="scrollToMessage('${msg.messageId}')">
                <strong>${role}</strong>
                <p>${escapeHtml(preview)}</p>
                <small>${time}</small>
            </div>
        `;
    }).join('');
}

function scrollToMessage(messageId) {
    closeModal('searchModal');
    const messageEl = document.querySelector(`[data-message-id="${messageId}"]`);
    if (messageEl) {
        messageEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        messageEl.style.background = 'var(--glow-primary)';
        setTimeout(() => {
            messageEl.style.background = '';
        }, 2000);
    }
}

// ============================================
// TEMPLATES
// ============================================

const templates = {
    'progress': 'How am I doing overall? Show me my current performance and progress.',
    'study-plan': 'Create a personalized study plan for me based on my performance data.',
    'motivation': 'I need some motivation and encouragement. Help me stay focused on my goals.',
    'tips': 'Give me effective study tips and strategies to improve my learning.',
    'subject': 'I need help with a specific subject. What are my weak areas?',
    'summary': 'Give me a summary of my recent activity and performance trends.'
};

function openTemplatesModal() {
    openModal('templatesModal');
}

function useTemplate(key) {
    const template = templates[key];
    if (template) {
        const input = document.getElementById('chatInput');
        if (input) {
            input.value = template;
            autoResize(input);
            input.focus();
        }
        closeModal('templatesModal');
    }
}

function insertTemplate() {
    openTemplatesModal();
}

// ============================================
// ANALYTICS
// ============================================

function openAnalyticsModal() {
    updateAnalytics();
    openModal('analyticsModal');
}

function updateAnalytics() {
    // Total messages
    document.getElementById('totalMessages').textContent = conversationHistory.length;
    
    // Average response time
    if (messageTimestamps.length > 1) {
        const avgTime = messageTimestamps.reduce((acc, time, i, arr) => {
            if (i === 0) return acc;
            return acc + (time - arr[i - 1]);
        }, 0) / (messageTimestamps.length - 1);
        document.getElementById('avgResponseTime').textContent = (avgTime / 1000).toFixed(1) + 's';
    }
    
    // Total sessions
    const sessions = Math.ceil((Date.now() - sessionStartTime) / (1000 * 60 * 30)); // 30 min sessions
    document.getElementById('totalSessions').textContent = sessions;
    
    // Bookmarked count
    document.getElementById('bookmarkedCount').textContent = bookmarkedMessages.length;
    
    // Top topics (simple keyword extraction)
    const topics = extractTopics();
    const topicsEl = document.getElementById('topicsList');
    topicsEl.innerHTML = topics.map(topic => `
        <div style="padding: 10px; background: var(--bg-card-alt); border-radius: 8px;">
            <strong>${topic.word}</strong>
            <span style="float: right; color: var(--text-muted);">${topic.count}x</span>
        </div>
    `).join('');
}

function extractTopics() {
    const words = {};
    const stopWords = new Set(['the', 'is', 'at', 'which', 'on', 'a', 'an', 'and', 'or', 'but', 'in', 'with', 'to', 'for', 'of', 'as', 'by', 'that', 'this', 'it', 'from', 'be', 'are', 'was', 'were', 'been', 'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'could', 'should', 'may', 'might', 'can', 'i', 'you', 'he', 'she', 'we', 'they', 'my', 'your', 'his', 'her', 'our', 'their']);
    
    conversationHistory.forEach(msg => {
        const text = msg.content.toLowerCase();
        const matches = text.match(/\b\w{4,}\b/g) || [];
        matches.forEach(word => {
            if (!stopWords.has(word)) {
                words[word] = (words[word] || 0) + 1;
            }
        });
    });
    
    return Object.entries(words)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([word, count]) => ({ word, count }));
}

// ============================================
// MODALS & SIDEBAR
// ============================================

function toggleSidebar() {
    const sidebar = document.getElementById('sidebar');
    sidebar.classList.toggle('active');
}

function openModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.classList.add('active');
    }
}

function closeModal(modalId) {
    const modal = document.getElementById(modalId);
    if (modal) {
        modal.classList.remove('active');
    }
}

// Close modals on outside click
document.addEventListener('click', function(e) {
    if (e.target.classList.contains('modal')) {
        e.target.classList.remove('active');
    }
});

// ============================================
// KEYBOARD SHORTCUTS
// ============================================

function setupKeyboardShortcuts() {
    document.addEventListener('keydown', function(e) {
        // Ctrl/Cmd + M: Voice input
        if ((e.ctrlKey || e.metaKey) && e.key === 'm') {
            e.preventDefault();
            toggleVoiceInput();
        }
        
        // Ctrl/Cmd + T: Templates
        if ((e.ctrlKey || e.metaKey) && e.key === 't') {
            e.preventDefault();
            openTemplatesModal();
        }
        
        // Ctrl/Cmd + F: Search
        if ((e.ctrlKey || e.metaKey) && e.key === 'f') {
            e.preventDefault();
            openSearchModal();
        }
        
        // Ctrl/Cmd + N: New chat
        if ((e.ctrlKey || e.metaKey) && e.key === 'n') {
            e.preventDefault();
            clearChat();
        }
        
        // Ctrl/Cmd + D: Toggle theme
        if ((e.ctrlKey || e.metaKey) && e.key === 'd') {
            e.preventDefault();
            document.getElementById('themeToggle').click();
        }
        
        // Ctrl/Cmd + ,: Settings
        if ((e.ctrlKey || e.metaKey) && e.key === ',') {
            e.preventDefault();
            toggleSidebar();
        }
        
        // Escape: Close modals/sidebar
        if (e.key === 'Escape') {
            document.querySelectorAll('.modal.active').forEach(modal => {
                modal.classList.remove('active');
            });
            const sidebar = document.getElementById('sidebar');
            if (sidebar.classList.contains('active')) {
                sidebar.classList.remove('active');
            }
        }
    });
}

function showShortcuts() {
    openModal('shortcutsModal');
}

// ============================================
// UTILITY FUNCTIONS
// ============================================

function handleKeyDown(event) {
    if (event.key === 'Enter' && !event.shiftKey) {
        event.preventDefault();
        sendMessage();
    }
}

function autoResize(textarea) {
    textarea.style.height = 'auto';
    textarea.style.height = Math.min(textarea.scrollHeight, 200) + 'px';
}

function autoResizeTextarea(textarea) {
    autoResize(textarea);
}

function sendQuickMessage(message) {
    const input = document.getElementById('chatInput');
    if (input) {
        input.value = message;
        sendMessage();
    }
}

// ============================================
// SOUND EFFECTS
// ============================================

function playSound(type) {
    if (!soundEffectsEnabled) return;
    
    // Create audio context for simple beeps
    const audioContext = new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gainNode = audioContext.createGain();
    
    oscillator.connect(gainNode);
    gainNode.connect(audioContext.destination);
    
    if (type === 'send') {
        oscillator.frequency.value = 800;
        gainNode.gain.value = 0.1;
    } else {
        oscillator.frequency.value = 600;
        gainNode.gain.value = 0.1;
    }
    
    oscillator.start();
    oscillator.stop(audioContext.currentTime + 0.1);
}

// ============================================
// TOAST NOTIFICATIONS
// ============================================

function showToast(message, type = 'info') {
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `
        <i class="fas fa-${type === 'success' ? 'check-circle' : type === 'error' ? 'exclamation-circle' : 'info-circle'}"></i>
        <span>${message}</span>
    `;
    document.body.appendChild(toast);
    
    setTimeout(() => {
        toast.style.animation = 'toastSlideIn 0.3s ease reverse';
        setTimeout(() => {
            document.body.removeChild(toast);
        }, 300);
    }, 3000);
}

// ============================================
// FILE ATTACHMENT (PLACEHOLDER)
// ============================================

function attachFile() {
    showToast('File attachment feature coming soon!', 'info');
}

// ============================================
// MARKDOWN SETUP
// ============================================

function setupMarkdown() {
    if (typeof marked !== 'undefined') {
        marked.setOptions({
            breaks: true,
            gfm: true,
            highlight: function(code, lang) {
                if (lang && hljs.getLanguage(lang)) {
                    try {
                        return hljs.highlight(code, { language: lang }).value;
                    } catch (err) {}
                }
                return hljs.highlightAuto(code).value;
            }
        });
    }
}

// ============================================
// INITIALIZE ON LOAD
// ============================================

document.addEventListener('DOMContentLoaded', function() {
    console.log('DOM loaded, initializing AI Coach Chat Ultra...');
    init();
});

// Service Worker (for offline support - future enhancement)
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        // Uncomment to enable service worker
        // navigator.serviceWorker.register('/sw.js');
    });
}

console.log('🚀 AI Coach Chat Ultra');
console.log('Features: TTS, Voice Input, Search, Templates, Analytics, Bookmarks, Export (TXT/JSON/HTML/MD/PDF), Markdown, Code Highlighting, Themes, and more!');