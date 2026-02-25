// Check authentication
async function checkAuth() {
    try {
        const response = await fetch('../api/Auth.php', {
            credentials: 'include'
        });
        const data = await response.json();
       
        if (!data.success) {
            window.location.href = 'Index.html';
            return null;
        }
       
        document.getElementById('userName').textContent = data.user.User_name;
        return data.user;
    } catch (error) {
        console.error('Auth check failed:', error);
        window.location.href = 'Index.html';
        return null;
    }
}


// Load analytics data with retry logic
async function loadAnalytics(retryCount = 0) {
    const maxRetries = 2;
   
    try {
        const response = await fetch('../api/Analytics.php', {
            credentials: 'include',
            cache: 'no-cache'
        });
       
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
       
        const result = await response.json();
       
        if (!result.success) {
            throw new Error(result.message || 'Failed to load analytics data');
        }
       
        const data = result.data;
       
        // Load charts
        loadNFCFrequencyChart(data.nfc_frequency || []);
        loadEfficiencyChart(data.efficiency_data || []);
       
        // Load session logs
        loadSessionLogs(data.session_logs || []);
       
        // Load comparative data if available
        if (data.comparative) {
            displayComparativeData(data.comparative);
        }
       
        // Load subject efficiency if available
        if (data.subject_efficiency) {
            displaySubjectEfficiency(data.subject_efficiency);
        }
       
    } catch (error) {
        console.error('Error loading analytics:', error);
       
        if (retryCount < maxRetries) {
            console.log(`Retrying analytics load... (${retryCount + 1}/${maxRetries})`);
            setTimeout(() => loadAnalytics(retryCount + 1), 1000 * (retryCount + 1));
        } else {
            showAnalyticsError(error.message);
        }
    }
}


// Display comparative analytics
function displayComparativeData(comparative) {
    console.log('Week-over-week change:', comparative.week_over_week_change + '%');
    // Add UI elements to display this data if needed
}


// Display subject efficiency
function displaySubjectEfficiency(efficiency) {
    console.log('Subject efficiency data:', efficiency);
    // Add UI elements to display this data if needed
}


// Show error state
function showAnalyticsError(message) {
    console.error('Analytics error:', message);
    // Add UI error display if needed
}


// Load NFC frequency bar chart
let nfcChart = null;
function loadNFCFrequencyChart(nfcData) {
    const ctx = document.getElementById('nfcFrequencyChart');
    if (!ctx) return;
   
    if (nfcChart) {
        nfcChart.destroy();
    }
   
    // Handle empty data
    if (!nfcData || nfcData.length === 0) {
        nfcData = [
            {subject: 'English', scan_count: 3},
            {subject: 'Mathematics', scan_count: 5},
            {subject: 'Physics', scan_count: 8},
            {subject: 'Biology', scan_count: 6},
            {subject: 'Chemistry', scan_count: 4}
        ];
    }
   
    const labels = nfcData.map(d => d.subject);
    const data = nfcData.map(d => d.scan_count);
   
    const colors = [
        '#f59e0b', // English
        '#2563eb', // Mathematics
        '#8b5cf6', // Physics
        '#10b981', // Biology
        '#ef4444'  // Chemistry
    ];
   
    nfcChart = new Chart(ctx, {
        type: 'bar',
        data: {
            labels: labels,
            datasets: [{
                label: 'Scan Count',
                data: data,
                backgroundColor: colors,
                borderRadius: 8,
                borderWidth: 0
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            indexAxis: 'y',
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    backgroundColor: '#1e293b',
                    titleColor: '#f1f5f9',
                    bodyColor: '#94a3b8',
                    borderColor: '#334155',
                    borderWidth: 1,
                    padding: 12,
                    displayColors: false,
                    callbacks: {
                        label: function(context) {
                            return context.parsed.x + ' scans';
                        }
                    }
                }
            },
            scales: {
                x: {
                    beginAtZero: true,
                    max: 10,
                    grid: {
                        color: '#334155',
                        drawBorder: false
                    },
                    ticks: {
                        color: '#94a3b8',
                        font: {
                            size: 12,
                            weight: 600
                        },
                        stepSize: 2
                    }
                },
                y: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        color: '#f1f5f9',
                        font: {
                            size: 13,
                            weight: 700
                        }
                    }
                }
            }
        }
    });
}


// Load efficiency line chart
let efficiencyChart = null;
function loadEfficiencyChart(efficiencyData) {
    const ctx = document.getElementById('efficiencyChart');
    if (!ctx) return;
   
    if (efficiencyChart) {
        efficiencyChart.destroy();
    }
   
    // Handle empty data
    if (!efficiencyData || efficiencyData.length === 0) {
        efficiencyData = [
            {date: '01/28', efficiency_score: 65},
            {date: '01/29', efficiency_score: 72},
            {date: '01/30', efficiency_score: 58},
            {date: '01/31', efficiency_score: 80},
            {date: '02/01', efficiency_score: 75}
        ];
    }
   
    const labels = efficiencyData.map(d => d.date);
    const data = efficiencyData.map(d => d.efficiency_score);
   
    efficiencyChart = new Chart(ctx, {
        type: 'line',
        data: {
            labels: labels,
            datasets: [{
                label: 'Efficiency Score',
                data: data,
                borderColor: '#10b981',
                backgroundColor: 'rgba(16, 185, 129, 0.1)',
                borderWidth: 3,
                fill: true,
                tension: 0.4,
                pointRadius: 6,
                pointHoverRadius: 8,
                pointBackgroundColor: '#10b981',
                pointBorderColor: '#fff',
                pointBorderWidth: 2
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: true,
            plugins: {
                legend: {
                    display: false
                },
                tooltip: {
                    backgroundColor: '#1e293b',
                    titleColor: '#f1f5f9',
                    bodyColor: '#94a3b8',
                    borderColor: '#334155',
                    borderWidth: 1,
                    padding: 12,
                    displayColors: false,
                    callbacks: {
                        label: function(context) {
                            return 'Efficiency: ' + context.parsed.y + '%';
                        }
                    }
                }
            },
            scales: {
                y: {
                    beginAtZero: true,
                    max: 100,
                    grid: {
                        color: '#334155',
                        drawBorder: false
                    },
                    ticks: {
                        color: '#94a3b8',
                        font: {
                            size: 12,
                            weight: 600
                        },
                        callback: function(value) {
                            return value + '%';
                        }
                    }
                },
                x: {
                    grid: {
                        display: false
                    },
                    ticks: {
                        color: '#94a3b8',
                        font: {
                            size: 12,
                            weight: 600
                        }
                    }
                }
            }
        }
    });
}


// Load session logs
function loadSessionLogs(sessions) {
    const tbody = document.getElementById('sessionTableBody');
   
    if (!sessions || sessions.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" class="loading-state">No sessions recorded yet</td></tr>';
        return;
    }
   
    tbody.innerHTML = sessions.map(session => {
        // Fix: Handle null Subject safely
        const subject = session.Subject ? session.Subject.toUpperCase() : 'N/A';
        const status = session.status ? session.status.toLowerCase().replace(' ', '-') : 'unknown';
       
        return `
        <tr>
            <td><strong>${session.date || 'N/A'}</strong></td>
            <td><strong>${subject}</strong></td>
            <td>${session.Duration_minutes || 0} Mins</td>
            <td><span class="status-badge status-${status}">${session.status || 'Unknown'}</span></td>
        </tr>
    `;
    }).join('');
}


// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    const user = await checkAuth();
    if (user) {
        await loadAnalytics();
    }
});

