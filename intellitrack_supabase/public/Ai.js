// Check authentication - CONNECTS TO REAL DATABASE
async function checkAuth() {
    try {
        const response = await fetch('../api/Auth.php?action=check');
        const data = await response.json();
        
        if (data.success && data.user) {
            document.getElementById('userName').textContent = data.user.User_name;
            const userAvatar = document.querySelector('.user-avatar');
            if (userAvatar) {
                userAvatar.textContent = data.user.User_name.charAt(0).toUpperCase();
            }
            return data.user;
        } else {
            // Not authenticated - redirect to login
            window.location.href = 'Index.html';
            return null;
        }
    } catch (error) {
        console.error('Auth check failed:', error);
        window.location.href = 'Index.html';
        return null;
    }
}

// Load enhanced AI insights - CONNECTS TO REAL DATABASE
async function loadEnhancedAI() {
    console.log('=== AI LOADING (LIVE MODE) ===');
    
    try {
        // Remove any old demo indicators
        const oldDemoIndicator = document.querySelector('.demo-indicator');
        if (oldDemoIndicator) {
            oldDemoIndicator.remove();
        }
        
        // Fetch real AI data from your database
        const response = await fetch('../api/AI.php');
        
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
        
        const result = await response.json();
        
        if (!result.success) {
            console.error('AI API error:', result.message);
            showError(result.message || 'Failed to load AI insights');
            return;
        }
        
        const data = result.data;
        
        // Check if user has any data
        if (data.metadata.total_quizzes === 0 && data.metadata.total_study_time === 0) {
            showGettingStarted();
            return;
        }
        
        // Update UI with REAL data from your database
        updateAccuracyCircle(data.accuracy);
        updateWeights(data.components, data.weights);
        loadPredictionChart(data.predictions);
        loadRecommendations(data.recommendations);
        loadSmartGoals(data.goals);
        loadInsights(data.insights);
        
        console.log('✅ Real data loaded successfully from database');
        console.log('📊 Metadata:', data.metadata);
        
    } catch (error) {
        console.error('Error loading AI insights:', error);
        showError('Unable to connect to database. Please check your connection.');
    }
}

// Show getting started state for new users
function showGettingStarted() {
    const accuracyElement = document.getElementById('accuracyValue');
    if (accuracyElement) {
        accuracyElement.textContent = '--';
    }
    
    const weightsContainer = document.getElementById('weightsContainer');
    if (weightsContainer) {
        weightsContainer.innerHTML = `
            <div style="text-align: center; padding: 32px; color: var(--text-secondary);">
                <div style="font-size: 48px; margin-bottom: 16px;">📊</div>
                <h3 style="color: var(--text-primary); margin-bottom: 8px;">Start Your Learning Journey</h3>
                <p>Take quizzes and log study sessions to unlock AI-powered insights!</p>
            </div>
        `;
    }
    
    loadRecommendations([{
        priority: 'high',
        title: 'Take Your First Quiz',
        description: 'Complete a quiz to help the AI understand your learning patterns and provide personalized recommendations.',
        action_text: 'Start Quiz',
        action_type: 'quiz',
        subject: ''
    }]);
    
    loadSmartGoals([{
        icon: '🎯',
        title: 'Complete First Quiz',
        description: 'Take your first quiz to unlock AI insights',
        progress: 0
    }]);
    
    loadInsights([{
        type: 'improvement',
        title: 'Welcome to IntelliTrack AI',
        description: 'Start tracking your study sessions and taking quizzes. The AI will analyze your patterns and provide personalized recommendations to optimize your learning.'
    }]);
}

// Update accuracy circle
function updateAccuracyCircle(accuracy) {
    const accuracyElement = document.getElementById('accuracyValue');
    const circle = document.querySelector('.accuracy-circle');
   
    if (accuracyElement) {
        // Animate the number
        let current = 0;
        const target = Math.round(accuracy);
        const increment = target / 50;
        const timer = setInterval(() => {
            current += increment;
            if (current >= target) {
                current = target;
                clearInterval(timer);
            }
            accuracyElement.textContent = `${Math.round(current)}%`;
        }, 20);
    }
   
    if (circle) {
        circle.style.setProperty('--accuracy', `${accuracy}%`);
    }
}

// Update component weights
function updateWeights(components, weights) {
    const weightsContainer = document.getElementById('weightsContainer');
   
    if (!weightsContainer) return;
   
    weightsContainer.innerHTML = `
        <div class="weight-item">
            <span>Quiz Performance Analysis</span>
            <span style="color: var(--primary); font-weight: 700;">${Math.round(components.quiz_performance)}% (Weight: ${weights.quiz}%)</span>
        </div>
        <div class="weight-item">
            <span>Study Consistency Score</span>
            <span style="color: var(--success); font-weight: 700;">${Math.round(components.consistency)}% (Weight: ${weights.consistency}%)</span>
        </div>
        <div class="weight-item">
            <span>Subject Diversity Index</span>
            <span style="color: var(--accent); font-weight: 700;">${Math.round(components.diversity)}% (Weight: ${weights.diversity}%)</span>
        </div>
        <div class="weight-item">
            <span>Study Balance Score</span>
            <span style="color: var(--purple); font-weight: 700;">${Math.round(components.balance)}% (Weight: ${weights.balance}%)</span>
        </div>
    `;
}

// Load prediction chart
let predictionChart = null;
function loadPredictionChart(predictions) {
    const ctx = document.getElementById('predictionChart');
    if (!ctx) return;
   
    if (predictionChart) {
        predictionChart.destroy();
    }
   
    const labels = predictions.map(p => p.day);
    const actualData = predictions.map(p => p.actual);
    const predictedData = predictions.map(p => p.predicted);
   
    predictionChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [
                {
                    label: 'Historical Performance',
                    data: actualData,
                    borderColor: '#2563eb',
                    backgroundColor: 'rgba(37, 99, 235, 0.1)',
                    borderWidth: 3,
                    tension: 0.4,
                    fill: true
                },
                {
                    label: 'AI Prediction',
                    data: predictedData,
                    borderColor: '#8b5cf6',
                    backgroundColor: 'rgba(139, 92, 246, 0.1)',
                    borderWidth: 3,
                    borderDash: [5, 5],
                    tension: 0.4,
                    fill: true,
                    spanGaps: true
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    display: true,
                    position: 'top',
                    labels: {
                        color: '#9CA3AF',
                        font: {
                            family: 'Archivo',
                            size: 12,
                            weight: '600'
                        }
                    }
                },
                tooltip: {
                    backgroundColor: 'rgba(17, 24, 39, 0.95)',
                    titleColor: '#fff',
                    bodyColor: '#fff',
                    borderColor: 'rgba(37, 99, 235, 0.5)',
                    borderWidth: 1,
                    padding: 12,
                    displayColors: true,
                    callbacks: {
                        label: function(context) {
                            let label = context.dataset.label || '';
                            if (label) {
                                label += ': ';
                            }
                            if (context.parsed.y !== null) {
                                label += Math.round(context.parsed.y) + '%';
                            }
                            return label;
                        }
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    max: 100,
                    grid: {
                        color: 'rgba(156, 163, 175, 0.1)'
                    },
                    ticks: {
                        color: '#9CA3AF',
                        font: {
                            family: 'Archivo',
                            size: 11
                        },
                        callback: function(value) {
                            return value + '%';
                        }
                    }
                },
                x: {
                    grid: {
                        color: 'rgba(156, 163, 175, 0.1)'
                    },
                    ticks: {
                        color: '#9CA3AF',
                        font: {
                            family: 'Archivo',
                            size: 11
                        }
                    }
                }
            }
        }
    });
}

// Load recommendations
function loadRecommendations(recommendations) {
    const container = document.getElementById('recommendationsContainer');
    if (!container) return;
   
    if (!recommendations || recommendations.length === 0) {
        container.innerHTML = `
            <div class="recommendation-card">
                <div class="recommendation-header">
                    <span class="recommendation-badge badge-low">Getting Started</span>
                </div>
                <h4 class="recommendation-title">Build Your Learning Profile</h4>
                <p class="recommendation-description">
                    Start logging study sessions and taking quizzes to receive personalized AI recommendations.
                </p>
            </div>
        `;
        return;
    }
   
    container.innerHTML = recommendations.map(rec => {
        const badgeClass = `badge-${rec.priority}`;
        return `
            <div class="recommendation-card">
                <div class="recommendation-header">
                    <span class="recommendation-badge ${badgeClass}">${rec.priority.toUpperCase()} PRIORITY</span>
                </div>
                <h4 class="recommendation-title">${rec.title}</h4>
                <p class="recommendation-description">${rec.description}</p>
                <div class="recommendation-action" onclick="applyRecommendation('${rec.action_type}', '${rec.subject || ''}')">
                    ${rec.action_text} →
                </div>
            </div>
        `;
    }).join('');
}

// Load smart goals
function loadSmartGoals(goals) {
    const container = document.getElementById('goalsContainer');
    if (!container) return;
   
    if (!goals || goals.length === 0) {
        container.innerHTML = `
            <div class="goal-item">
                <div class="goal-progress">
                    <div style="font-weight: 600; margin-bottom: 4px;">Start Your Journey</div>
                    <div style="color: var(--text-secondary); font-size: 13px;">AI will create personalized goals based on your activity</div>
                </div>
            </div>
        `;
        return;
    }
   
    container.innerHTML = goals.map(goal => `
        <div class="goal-item">
            <div style="font-size: 24px;">${goal.icon}</div>
            <div class="goal-progress">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                    <div style="font-weight: 600;">${goal.title}</div>
                    <div style="font-weight: 700; color: var(--primary);">${Math.round(goal.progress)}%</div>
                </div>
                <div style="color: var(--text-secondary); font-size: 13px; margin-bottom: 8px;">${goal.description}</div>
                <div class="goal-progress-bar">
                    <div class="goal-progress-fill" style="width: ${goal.progress}%"></div>
                </div>
            </div>
        </div>
    `).join('');
}

// Load insights
function loadInsights(insights) {
    const insightsContainer = document.getElementById('insightsContainer');
   
    if (!insightsContainer) return;
   
    if (!insights || insights.length === 0) {
        insightsContainer.innerHTML = `
            <div class="insight-card improvement">
                <span class="insight-badge badge-improvement">Getting Started</span>
                <h3 class="insight-title">Start Tracking Your Progress</h3>
                <p class="insight-description">
                    Begin logging your study sessions and taking quizzes to receive personalized AI-powered insights.
                </p>
            </div>
        `;
        return;
    }
   
    insightsContainer.innerHTML = insights.map(insight => {
        const badgeClass = `badge-${insight.type}`;
        const badgeText = insight.type.toUpperCase();
       
        return `
            <div class="insight-card ${insight.type}">
                <span class="insight-badge ${badgeClass}">${badgeText}</span>
                <h3 class="insight-title">${insight.title}</h3>
                <p class="insight-description">${insight.description}</p>
            </div>
        `;
    }).join('');
}

// Show error state
function showError(message) {
    const errorMessage = message || 'Unable to load AI insights. Please try refreshing the page.';
    
    const containers = [
        'weightsContainer',
        'recommendationsContainer',
        'goalsContainer',
        'insightsContainer'
    ];
   
    containers.forEach(id => {
        const container = document.getElementById(id);
        if (container) {
            container.innerHTML = `
                <div style="text-align: center; padding: 24px; color: var(--text-muted);">
                    <div style="font-size: 48px; margin-bottom: 16px;">⚠️</div>
                    <p>${errorMessage}</p>
                    <button onclick="location.reload()" style="margin-top: 16px; padding: 8px 16px; background: var(--primary); color: white; border: none; border-radius: 8px; cursor: pointer;">
                        Retry
                    </button>
                </div>
            `;
        }
    });
    
    const accuracyElement = document.getElementById('accuracyValue');
    if (accuracyElement) {
        accuracyElement.textContent = '--';
    }
}

// Apply recommendation
function applyRecommendation(actionType, subject) {
    switch(actionType) {
        case 'quiz':
            window.location.href = `Quiz.html${subject ? '?subject=' + encodeURIComponent(subject) : ''}`;
            break;
        case 'study':
            window.location.href = `Dashboard.html${subject ? '?subject=' + encodeURIComponent(subject) : ''}`;
            break;
        case 'analytics':
            window.location.href = 'Analytics.html';
            break;
        default:
            alert('Feature coming soon!');
    }
}

// Open AI Coach
function openAICoach() {
    // Open chat in a new window
    const width = 450;
    const height = 700;
    const left = (screen.width - width) / 2;
    const top = (screen.height - height) / 2;
    
    window.open(
        'ai-coach-chat.html',
        'AI Coach',
        `width=${width},height=${height},left=${left},top=${top},resizable=yes,scrollbars=no`
    );
}

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    const user = await checkAuth();
    if (user) {
        await loadEnhancedAI();
    }
});