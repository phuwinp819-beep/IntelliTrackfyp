// ============================================================
//  IntelliTrack Dashboard JS - Enhanced with expandable details
// ============================================================

// ── Cached data (populated once per load) ────────────────────────────────────
let _dashData = null;

// ── Toast ─────────────────────────────────────────────────────────────────────
function showToast(message, type = 'info') {
    const container = document.getElementById('toastContainer');
    if (!container) return;
    const icons = { success: '✓', error: '✗', info: 'ℹ' };
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `<span class="toast-icon">${icons[type] || 'ℹ'}</span><span>${message}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.classList.add('hiding');
        setTimeout(() => toast.remove(), 300);
    }, 3000);
}

// ── Greeting ──────────────────────────────────────────────────────────────────
function setGreeting(name) {
    const h = new Date().getHours();
    const g = h < 12 ? '🌅 Good morning' : h < 17 ? '☀️ Good afternoon' : '🌙 Good evening';
    const el = document.getElementById('pageGreeting');
    if (el) el.textContent = `${g}${name ? ', ' + name.split(' ')[0] : ''}`;
}

// ── Auth ──────────────────────────────────────────────────────────────────────
async function checkAuth() {
    try {
        const res  = await fetch('../api/Auth.php', { credentials: 'include' });
        const data = await res.json();
        if (!data.success) { window.location.href = 'Index.html'; return null; }
        const el  = document.getElementById('userName');
        const av  = document.querySelector('.user-avatar');
        if (el) el.textContent = data.user.User_name;
        if (av) av.textContent = data.user.User_name.charAt(0).toUpperCase();
        setGreeting(data.user.User_name);
        return data.user;
    } catch (e) {
        window.location.href = 'Index.html';
        return null;
    }
}

// ── Sign out ──────────────────────────────────────────────────────────────────
async function signOut() {
    if (!confirm('Sign out of IntelliTrack?')) return;
    try {
        await fetch('../api/Auth.php', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            credentials: 'include', body: JSON.stringify({ action: 'logout' })
        });
    } catch (e) {}
    window.location.href = 'Index.html';
}

// ── Refresh ───────────────────────────────────────────────────────────────────
async function refreshDashboard() {
    const btn = document.getElementById('refreshBtn');
    if (btn) btn.classList.add('spinning');
    await loadDashboard();
    if (btn) btn.classList.remove('spinning');
    showToast('Dashboard refreshed', 'success');
}

// ── Loading placeholders ──────────────────────────────────────────────────────
function showLoading() {
    ['mostStudied','leastStudied','totalStudyTime'].forEach(id => {
        const el = document.getElementById(id);
        if (el) el.textContent = '...';
    });
}

// ── Chart.js defaults ─────────────────────────────────────────────────────────
const CHART_DEFAULTS = {
    color: '#94a3b8',
    plugins: {
        legend: { display: false },
        tooltip: {
            backgroundColor: '#1e293b',
            titleColor: '#f1f5f9',
            bodyColor: '#94a3b8',
            borderColor: '#334155',
            borderWidth: 1,
            padding: 12,
            displayColors: false
        }
    },
    scales: {
        y: {
            beginAtZero: true,
            grid: { color: 'rgba(51,65,85,0.5)', drawBorder: false },
            ticks: { color: '#64748b', font: { size: 11, weight: '600' } }
        },
        x: {
            grid: { display: false },
            ticks: { color: '#64748b', font: { size: 11, weight: '600' } }
        }
    }
};

// ── Load dashboard ────────────────────────────────────────────────────────────
async function loadDashboard(retryCount = 0) {
    try {
        showLoading();
        const res    = await fetch('../api/Dashboard.php', { method: 'GET', credentials: 'include', cache: 'no-cache' });
        const result = await res.json();
        if (!result.success || !result.data) { showToast('Failed to load dashboard data', 'error'); return; }

        _dashData = result.data;

        // Stat cards
        const most  = _dashData.most_studied?.Subject  || 'N/A';
        const least = _dashData.least_studied?.Subject || 'N/A';
        const hrs   = ((_dashData.today_minutes || 0) / 60).toFixed(1);

        setEl('mostStudied',    most);
        setEl('leastStudied',   least);
        setEl('totalStudyTime', `${hrs} hrs`);

        // KPI strip
        const sessions  = _dashData.session_logs?.length || 0;
        const quizScores = (_dashData.latest_quizzes || []).map(q => parseInt(q.Score) || 0);
        const bestScore  = quizScores.length ? Math.max(...quizScores) : null;
        const avgScore   = quizScores.length ? Math.round(quizScores.reduce((a,b)=>a+b,0)/quizScores.length) : null;

        setEl('kpiToday',    `${hrs}h`);
        setEl('kpiSessions', sessions);
        setEl('kpiBestQuiz', bestScore !== null ? `${bestScore}%` : '—');
        setEl('kpiAvgScore', avgScore  !== null ? `${avgScore}%`  : '—');
        const kpiRow = document.getElementById('kpiRow');
        if (kpiRow) kpiRow.style.display = 'flex';

        // New user check
        const isNew = sessions === 0 && (_dashData.latest_quizzes || []).length === 0;
        isNew ? showNewUserBanner() : hideNewUserBanner();

        // Render all sections
        loadSubjectBars(_dashData.subject_distribution || []);
        buildStatDrawers(_dashData);
        loadQuizList(_dashData.latest_quizzes || []);
        loadTrendChart(_dashData.study_trend || []);
        loadDistributionChart(_dashData.subject_distribution || []);
        loadSessionLogs(_dashData.session_logs || []);

    } catch (e) {
        console.error('Dashboard error:', e);
        if (retryCount < 2) {
            setTimeout(() => loadDashboard(retryCount + 1), 1000 * (retryCount + 1));
        } else {
            ['mostStudied','leastStudied','totalStudyTime'].forEach(id => setEl(id, 'Error'));
            showToast('Failed to load data after retries', 'error');
        }
    }
}

function setEl(id, val) { const el = document.getElementById(id); if (el) el.textContent = val; }

// ══════════════════════════════════════════════════════════════════════════════
//  STAT CARD DRAWERS
// ══════════════════════════════════════════════════════════════════════════════

function toggleStatDrawer(drawerId, card) {
    const drawer = document.getElementById(drawerId);
    if (!drawer) return;

    // Stop click from bubbling to parent
    event && event.stopPropagation && event.stopPropagation();

    const isOpen = drawer.classList.contains('open');

    // Find the button inside this card and toggle its arrow
    const btn = card.querySelector('.stat-toggle-btn');

    if (isOpen) {
        drawer.classList.remove('open');
        card.classList.remove('expanded');
        if (btn) btn.classList.remove('open');
    } else {
        drawer.classList.add('open');
        card.classList.add('expanded');
        if (btn) btn.classList.add('open');
    }
}

function buildStatDrawers(data) {
    buildMostDrawer(data);
    buildTimeDrawer(data);
    buildLeastDrawer(data);
}

/* ── Most Studied drawer: full subject mini-bar breakdown ── */
function buildMostDrawer(data) {
    const el = document.getElementById('drawerMostContent');
    if (!el) return;

    const dist = data.subject_distribution || [];
    if (!dist.length) {
        el.innerHTML = '<div class="detail-row"><span class="detail-row-label">No data yet</span></div>';
        return;
    }

    const colors = ['#2563eb','#8b5cf6','#f59e0b','#10b981','#ef4444'];
    const max    = Math.max(...dist.map(d => parseFloat(d.percentage) || 0));

    let html = '<div style="margin-bottom:8px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1.5px;color:var(--text-muted);">All subjects — time distribution</div>';
    dist.forEach((d, i) => {
        const pct   = max > 0 ? ((parseFloat(d.percentage) / max) * 100).toFixed(0) : 0;
        const color = colors[i % colors.length];
        html += `
            <div class="mini-bar-row">
                <div class="mini-bar-label">${d.Subject || '?'}</div>
                <div class="mini-bar-track">
                    <div class="mini-bar-fill" style="width:${pct}%;background:${color};"></div>
                </div>
                <div class="mini-bar-val">${parseFloat(d.percentage).toFixed(1)}%</div>
            </div>`;
    });

    // Add total sessions
    const totalSessions = (data.session_logs || []).length;
    html += `
        <div class="detail-row" style="margin-top:12px;">
            <span class="detail-row-label">Total sessions logged</span>
            <span class="detail-row-val">${totalSessions}</span>
        </div>`;

    el.innerHTML = html;
}

/* ── Study Time drawer: today vs trend details ── */
function buildTimeDrawer(data) {
    const el = document.getElementById('drawerTimeContent');
    if (!el) return;

    const today    = data.today_minutes  || 0;
    const trend    = data.study_trend    || [];
    const todayHrs = (today / 60).toFixed(2);

    // Calculate yesterday from trend
    const todayStr = new Date().toISOString().slice(0, 10);
    const yesterdayDate = new Date(); yesterdayDate.setDate(yesterdayDate.getDate() - 1);
    const yesterdayStr  = yesterdayDate.toISOString().slice(0, 10);
    const yesterdayEntry = trend.find(t => t.date && t.date.startsWith(yesterdayStr));
    const yesterdayMin   = yesterdayEntry ? (yesterdayEntry.total_minutes || 0) : null;
    const yesterdayHrs   = yesterdayMin !== null ? (yesterdayMin / 60).toFixed(2) : null;

    const change = yesterdayMin !== null
        ? ((today - yesterdayMin) / Math.max(yesterdayMin, 1) * 100).toFixed(0)
        : null;
    const changeClass = change > 0 ? 'up' : change < 0 ? 'down' : '';
    const changeLabel = change !== null ? `${change > 0 ? '+' : ''}${change}% vs yesterday` : '—';

    // Week total
    const weekTotal = trend.slice(-7).reduce((sum, t) => sum + (t.total_minutes || 0), 0);
    const weekAvg   = trend.slice(-7).length ? (weekTotal / trend.slice(-7).length / 60).toFixed(1) : '0';
    const peakEntry = trend.length ? trend.reduce((a, b) => (a.total_minutes || 0) > (b.total_minutes || 0) ? a : b) : null;
    const peakDay   = peakEntry ? new Date(peakEntry.date).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }) : '—';

    el.innerHTML = `
        <div class="detail-row">
            <span class="detail-row-label">Today (hours)</span>
            <span class="detail-row-val">${todayHrs}h</span>
        </div>
        <div class="detail-row">
            <span class="detail-row-label">Yesterday</span>
            <span class="detail-row-val">${yesterdayHrs !== null ? yesterdayHrs + 'h' : '—'}</span>
        </div>
        <div class="detail-row">
            <span class="detail-row-label">vs Yesterday</span>
            <span class="detail-row-val ${changeClass}">${changeLabel}</span>
        </div>
        <div class="detail-row">
            <span class="detail-row-label">7-day avg</span>
            <span class="detail-row-val">${weekAvg}h / day</span>
        </div>
        <div class="detail-row">
            <span class="detail-row-label">7-day total</span>
            <span class="detail-row-val">${(weekTotal / 60).toFixed(1)}h</span>
        </div>
        <div class="detail-row">
            <span class="detail-row-label">Best day ever</span>
            <span class="detail-row-val up">${peakDay}</span>
        </div>`;
}

/* ── Least Studied drawer: recommendation + tip ── */
function buildLeastDrawer(data) {
    const el = document.getElementById('drawerLeastContent');
    if (!el) return;

    const least    = data.least_studied?.Subject || null;
    const dist     = data.subject_distribution  || [];
    const leastEntry = dist.find(d => d.Subject === least);
    const leastPct   = leastEntry ? parseFloat(leastEntry.percentage).toFixed(1) : null;
    const most       = data.most_studied?.Subject || null;
    const mostEntry  = dist.find(d => d.Subject === most);
    const mostPct    = mostEntry ? parseFloat(mostEntry.percentage).toFixed(1) : null;

    if (!least) {
        el.innerHTML = '<div class="detail-row"><span class="detail-row-label">No sessions recorded yet</span></div>';
        return;
    }

    el.innerHTML = `
        <div class="detail-row">
            <span class="detail-row-label">Least studied</span>
            <span class="detail-row-val warn">${least}${leastPct ? ' – ' + leastPct + '%' : ''}</span>
        </div>
        <div class="detail-row">
            <span class="detail-row-label">Most studied</span>
            <span class="detail-row-val up">${most || '—'}${mostPct ? ' – ' + mostPct + '%' : ''}</span>
        </div>
        <div class="detail-row">
            <span class="detail-row-label">Balance gap</span>
            <span class="detail-row-val ${(mostPct - leastPct) > 30 ? 'down' : 'up'}">
                ${mostPct && leastPct ? '+' + (mostPct - leastPct).toFixed(1) + '%' : '—'}
            </span>
        </div>
        <div class="drawer-tip">
            <span class="drawer-tip-icon">💡</span>
            <span class="drawer-tip-text">
                You're spending significantly less time on <strong>${least}</strong>.
                Try adding a 30–45 min <strong>${least}</strong> session today to balance your study load.
            </span>
        </div>`;
}

// ══════════════════════════════════════════════════════════════════════════════
//  SUBJECT BARS (stat card visible section)
// ══════════════════════════════════════════════════════════════════════════════
function loadSubjectBars(distribution) {
    const container = document.getElementById('subjectBars');
    if (!container) return;
    if (!distribution.length) { container.innerHTML = ''; return; }
    const max = Math.max(...distribution.map(d => parseFloat(d.percentage) || 0));
    const colorMap = { biology:'biology', mathematics:'mathematics', math:'mathematics', chemistry:'chemistry', physics:'physics', english:'english', history:'mathematics' };
    container.innerHTML = distribution.slice(0, 3).map(d => {
        const cls = colorMap[(d.Subject || '').toLowerCase()] || 'mathematics';
        const pct = max > 0 ? ((parseFloat(d.percentage) / max) * 100).toFixed(0) : 0;
        return `
            <div class="subject-bar">
                <div class="subject-bar-name">${d.Subject || 'N/A'}</div>
                <div class="subject-bar-track">
                    <div class="subject-bar-fill ${cls}" style="width:${pct}%"></div>
                </div>
                <div class="subject-bar-time">${parseFloat(d.percentage).toFixed(0)}%</div>
            </div>`;
    }).join('');
}

// ══════════════════════════════════════════════════════════════════════════════
//  QUIZ LIST — expandable cards
// ══════════════════════════════════════════════════════════════════════════════
function loadQuizList(quizzes) {
    const quizList = document.getElementById('quizList');
    if (!quizList) return;
    if (!quizzes.length) {
        quizList.innerHTML = '<div class="empty-state"><div class="empty-state-icon">📝</div><div class="empty-state-text">No quizzes yet — <a href="Quiz.html" style="color:var(--primary)">take one!</a></div></div>';
        return;
    }
    quizList.innerHTML = quizzes.map((quiz, idx) => {
        const score      = parseInt(quiz.Score) || 0;
        const scoreClass = score >= 85 ? 'high' : score >= 70 ? 'medium' : 'low';
        const grade      = score >= 85 ? 'Excellent' : score >= 70 ? 'Good' : score >= 50 ? 'Fair' : 'Needs Work';
        const gradeClass = score >= 85 ? 'grade-high' : score >= 70 ? 'grade-medium' : 'grade-low';
        const date       = quiz.attempt_date ? new Date(quiz.attempt_date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
        const ringColor  = score >= 85 ? '#10b981' : score >= 70 ? '#f59e0b' : '#ef4444';
        const ringDeg    = (score / 100 * 360).toFixed(0);

        const badgeCls = scoreClass === 'high' ? 'perf-badge-high' : scoreClass === 'medium' ? 'perf-badge-medium' : 'perf-badge-low';
        return `
            <div class="quiz-card" onclick="toggleQuizCard(${idx})" id="qcard-${idx}">
                <div class="quiz-subject">${quiz.Subject || 'N/A'}</div>
                <div class="quiz-score ${scoreClass}">${score}%</div>
                <div class="quiz-expand-btn" id="qbtn-${idx}">
                    <svg width="11" height="11" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg>
                    Details
                </div>
                <div class="quiz-drawer" id="qdrawer-${idx}" style="display:none">
                    <div class="quiz-drawer-inner">
                        <div class="detail-row">
                            <span class="detail-row-label">Date taken</span>
                            <span class="detail-row-val">${date || '—'}</span>
                        </div>
                        <div class="detail-row">
                            <span class="detail-row-label">Score</span>
                            <span class="detail-row-val ${scoreClass === 'high' ? 'up' : scoreClass === 'low' ? 'down' : ''}">${score} / 100</span>
                        </div>
                        <div class="detail-row" style="border-bottom:none;">
                            <span class="detail-row-label">Performance</span>
                            <span class="perf-badge ${badgeCls}">${grade}</span>
                        </div>
                    </div>
                </div>
            </div>`;
    }).join('');
}

function toggleQuizCard(idx) {
    const card   = document.getElementById(`qcard-${idx}`);
    const drawer = document.getElementById(`qdrawer-${idx}`);
    const btn    = document.getElementById(`qbtn-${idx}`);
    if (!card || !drawer) return;
    const isOpen = drawer.style.display === 'block';
    drawer.style.display = isOpen ? 'none' : 'block';
    card.classList.toggle('expanded', !isOpen);
    drawer.classList.toggle('open', !isOpen);
    if (btn) btn.classList.toggle('open', !isOpen);
}

// ══════════════════════════════════════════════════════════════════════════════
//  CHARTS — with type toggle + summary strip
// ══════════════════════════════════════════════════════════════════════════════

let trendChart = null;
let trendType  = 'line';
let trendData  = [];

function loadTrendChart(data) {
    trendData = data;
    renderTrendChart();
}

function setTrendType(type, btn) {
    trendType = type;
    document.querySelectorAll('.chart-type-btn').forEach(b => {
        if (b.id?.startsWith('trend')) b.classList.remove('active');
    });
    btn.classList.add('active');
    renderTrendChart();
}

function renderTrendChart() {
    const ctx = document.getElementById('trendChart');
    if (!ctx || typeof Chart === 'undefined') return;
    if (trendChart) trendChart.destroy();

    const isEmpty = !trendData.length;
    const labels  = isEmpty
        ? ['Mon','Tue','Wed','Thu','Fri','Sat','Sun']
        : trendData.map(d => { const dt = new Date(d.date); return `${dt.getMonth()+1}/${dt.getDate()}`; });
    const values  = isEmpty ? [0,0,0,0,0,0,0] : trendData.map(d => d.total_minutes || 0);

    const isBar = trendType === 'bar';
    trendChart = new Chart(ctx, {
        type: isBar ? 'bar' : 'line',
        data: {
            labels,
            datasets: [{
                label: 'Minutes',
                data: values,
                borderColor:     isEmpty ? '#334155' : '#2563eb',
                backgroundColor: isBar
                    ? (isEmpty ? 'rgba(51,65,85,0.3)' : 'rgba(37,99,235,0.6)')
                    : (isEmpty ? 'rgba(51,65,85,0.05)' : 'rgba(37,99,235,0.08)'),
                borderWidth:   isBar ? 0 : 2.5,
                fill:          !isBar,
                tension:       0.4,
                pointRadius:   isBar ? 0 : 4,
                pointHoverRadius: isBar ? 0 : 6,
                pointBackgroundColor: '#2563eb',
                pointBorderColor: '#0a0f1a',
                pointBorderWidth: 2,
                borderDash:    isEmpty ? [5,5] : [],
                borderRadius:  isBar ? 6 : 0
            }]
        },
        options: {
            responsive: true,
            plugins: {
                ...CHART_DEFAULTS.plugins,
                tooltip: {
                    ...CHART_DEFAULTS.plugins.tooltip,
                    callbacks: { label: ctx => isEmpty ? 'No data yet' : `${ctx.parsed.y} min` }
                }
            },
            scales: CHART_DEFAULTS.scales
        }
    });

    // Update summary strip
    const total    = values.reduce((a, b) => a + b, 0);
    const avg      = values.length ? Math.round(total / values.length) : 0;
    const peakIdx  = values.indexOf(Math.max(...values));
    const peakDay  = labels[peakIdx] || '—';
    setEl('trendTotal', total);
    setEl('trendAvg',   avg);
    setEl('trendPeak',  peakDay);
    const strip = document.getElementById('trendSummary');
    if (strip) strip.style.display = total > 0 ? 'flex' : 'none';
}

let distributionChart = null;
let distType = 'doughnut';
let distData = [];

function loadDistributionChart(data) {
    distData = data;
    renderDistChart();
}

function setDistType(type, btn) {
    distType = type;
    document.querySelectorAll('.chart-type-btn').forEach(b => {
        if (b.id?.startsWith('dist')) b.classList.remove('active');
    });
    btn.classList.add('active');
    renderDistChart();
}

function renderDistChart() {
    const ctx = document.getElementById('distributionChart');
    if (!ctx || typeof Chart === 'undefined') return;
    if (distributionChart) distributionChart.destroy();

    const isEmpty = !distData.length;
    const COLORS  = ['#2563eb','#8b5cf6','#f59e0b','#10b981','#ef4444'];
    const isBar   = distType === 'bar';

    distributionChart = new Chart(ctx, {
        type: isBar ? 'bar' : 'doughnut',
        data: {
            labels: isEmpty ? ['No Data'] : distData.map(d => d.Subject || 'Unknown'),
            datasets: [{
                data:            isEmpty ? [1] : distData.map(d => d.percentage),
                backgroundColor: isEmpty ? ['#1e293b'] : COLORS,
                borderColor:     '#0a0f1a',
                borderWidth:     isBar ? 0 : 3,
                hoverOffset:     isBar ? 0 : 8,
                borderRadius:    isBar ? 6 : 0
            }]
        },
        options: {
            responsive: true,
            cutout: isBar ? 0 : '65%',
            plugins: {
                ...CHART_DEFAULTS.plugins,
                legend: {
                    display: !isBar,
                    position: 'bottom',
                    labels: { color: '#94a3b8', padding: 16, font: { size: 12, weight: '600' }, boxWidth: 12, boxHeight: 12, borderRadius: 4 }
                },
                tooltip: {
                    ...CHART_DEFAULTS.plugins.tooltip,
                    callbacks: {
                        label: ctx => isEmpty ? 'No study sessions yet' : `${ctx.label}: ${parseFloat(ctx.parsed).toFixed(1)}%`
                    }
                }
            },
            scales: isBar ? CHART_DEFAULTS.scales : { x: { display: false }, y: { display: false } }
        }
    });

    // Summary strip
    const top = !isEmpty ? distData[0] : null;
    setEl('distSubjects', isEmpty ? 0 : distData.length);
    setEl('distTop',      top ? top.Subject : '—');
    setEl('distTopPct',   top ? parseFloat(top.percentage).toFixed(1) + '%' : '—');
    const strip = document.getElementById('distSummary');
    if (strip) strip.style.display = !isEmpty ? 'flex' : 'none';
}

// ══════════════════════════════════════════════════════════════════════════════
//  SESSION LOGS TABLE — expandable rows
// ══════════════════════════════════════════════════════════════════════════════
function loadSessionLogs(sessions) {
    const tbody = document.getElementById('sessionTableBody');
    if (!tbody) return;
    if (!sessions.length) {
        tbody.innerHTML = '<tr><td colspan="5" class="loading-state">No sessions recorded yet</td></tr>';
        return;
    }

    tbody.innerHTML = sessions.map((s, i) => {
        const statusCls  = (s.status || 'unknown').toLowerCase().replace(/\s+/g, '-');
        const isRecent   = i === 0;

        // Calculate efficiency (minutes vs expected 60 min session)
        const dur     = parseInt(s.Duration_minutes) || 0;
        const effPct  = Math.min(Math.round((dur / 60) * 100), 100);
        const effColor= dur >= 60 ? '#10b981' : dur >= 30 ? '#f59e0b' : '#ef4444';

        // Formatted date
        const dateStr = s.date || 'N/A';
        const timeStr = s.start_time ? new Date(s.start_time).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }) : 'N/A';

        return `
            <tr class="session-row ${isRecent ? 'recent-session' : ''}" id="srow-${i}" onclick="toggleSessionRow(${i})">
                <td style="width:36px;text-align:center;">
                    <span class="row-expand-icon">
                        <svg width="10" height="10" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg>
                    </span>
                </td>
                <td>${dateStr}</td>
                <td><strong>${s.Subject || 'N/A'}</strong></td>
                <td>${dur} min</td>
                <td><span class="status-badge status-${statusCls}">${s.status || 'Unknown'}</span></td>
            </tr>
            <tr class="session-detail-row" id="sdetail-${i}" style="display:none">
                <td colspan="5">
                    <div class="session-detail-panel">
                        <div class="sdp-chip">
                            <div class="sdp-chip-label">Subject</div>
                            <div class="sdp-chip-val">${s.Subject || 'N/A'}</div>
                        </div>
                        <div class="sdp-chip">
                            <div class="sdp-chip-label">Duration</div>
                            <div class="sdp-chip-val">${dur} min</div>
                            <div class="sdp-chip-sub">${(dur/60).toFixed(2)} hours</div>
                        </div>
                        <div class="sdp-chip">
                            <div class="sdp-chip-label">Date</div>
                            <div class="sdp-chip-val">${dateStr}</div>
                        </div>
                        <div class="sdp-chip">
                            <div class="sdp-chip-label">Status</div>
                            <div class="sdp-chip-val" style="font-size:13px;">${s.status || 'Unknown'}</div>
                        </div>
                        <div class="sdp-chip">
                            <div class="sdp-chip-label">Session length</div>
                            <div class="sdp-chip-val" style="color:${effColor};">${dur >= 60 ? 'Full' : dur >= 30 ? 'Partial' : 'Short'}</div>
                            <div class="sdp-chip-sub">${effPct}% of 1h target</div>
                        </div>
                    </div>
                </td>
            </tr>`;
    }).join('');
}

function toggleSessionRow(i) {
    const row    = document.getElementById(`srow-${i}`);
    const detail = document.getElementById(`sdetail-${i}`);
    if (!row || !detail) return;
    const isOpen = detail.style.display === 'table-row';
    detail.style.display = isOpen ? 'none' : 'table-row';
    row.classList.toggle('expanded', !isOpen);
    detail.classList.toggle('open', !isOpen);
}

// ══════════════════════════════════════════════════════════════════════════════
//  NEW USER BANNER
// ══════════════════════════════════════════════════════════════════════════════
function showNewUserBanner() {
    if (document.getElementById('newUserBanner')) return;
    const grid = document.querySelector('.dashboard-grid');
    if (!grid) return;
    const banner = document.createElement('div');
    banner.id = 'newUserBanner';
    banner.style.cssText = 'background:linear-gradient(135deg,rgba(37,99,235,0.08),rgba(139,92,246,0.06));border:1px solid rgba(37,99,235,0.2);border-radius:20px;padding:36px 40px;display:flex;align-items:center;gap:28px;flex-wrap:wrap;';
    banner.innerHTML = `
        <div style="font-size:48px;">🎓</div>
        <div style="flex:1;min-width:200px;">
            <h3 style="font-size:20px;font-weight:800;margin-bottom:8px;letter-spacing:-0.3px;">Welcome to IntelliTrack!</h3>
            <p style="color:var(--text-secondary);font-size:14px;font-weight:500;line-height:1.6;margin-bottom:20px;">Get started by logging your first study session or taking a quiz. Your analytics will appear here once you have data.</p>
            <div style="display:flex;gap:12px;flex-wrap:wrap;">
                <button onclick="openLogSession()" style="padding:12px 24px;background:linear-gradient(135deg,#2563eb,#0ea5e9);border:none;border-radius:10px;color:white;font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:1.5px;cursor:pointer;font-family:'Archivo',sans-serif;transition:all .2s;" onmouseover="this.style.transform='translateY(-2px)'" onmouseout="this.style.transform=''">+ Log Study Session</button>
                <a href="Quiz.html" style="padding:12px 24px;background:var(--bg-card);border:2px solid var(--border);border-radius:10px;color:var(--text-secondary);font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:1.5px;text-decoration:none;display:inline-flex;align-items:center;transition:all .2s;" onmouseover="this.style.borderColor='var(--border-light)';this.style.color='var(--text-primary)'" onmouseout="this.style.borderColor='var(--border)';this.style.color='var(--text-secondary)'">Take a Quiz →</a>
            </div>
        </div>`;
    grid.insertBefore(banner, grid.firstChild);
}

function hideNewUserBanner() {
    const banner = document.getElementById('newUserBanner');
    if (banner) banner.remove();
}

// ══════════════════════════════════════════════════════════════════════════════
//  LOG SESSION MODAL
// ══════════════════════════════════════════════════════════════════════════════
function openLogSession() {
    const modal = document.getElementById('logSessionModal');
    if (!modal) return;
    const now = new Date();
    now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
    const dt = document.getElementById('logDateTime');
    if (dt) dt.value = now.toISOString().slice(0, 16);
    document.getElementById('logSubject').value  = '';
    document.getElementById('logDuration').value = '';
    const fb = document.getElementById('logSessionFeedback');
    if (fb) fb.style.display = 'none';
    modal.style.display = 'flex';
}

function closeLogSession() {
    const modal = document.getElementById('logSessionModal');
    if (modal) modal.style.display = 'none';
}

document.addEventListener('click', e => {
    const modal = document.getElementById('logSessionModal');
    if (modal && e.target === modal) closeLogSession();
});

async function submitLogSession() {
    const subject  = document.getElementById('logSubject').value;
    const duration = parseInt(document.getElementById('logDuration').value);
    const dateTime = document.getElementById('logDateTime').value;
    const fb       = document.getElementById('logSessionFeedback');
    const btn      = document.getElementById('logSessionBtn');

    if (!subject)              { showFeedback(fb, '⚠ Please select a subject', 'warn'); return; }
    if (!duration || duration < 1) { showFeedback(fb, '⚠ Enter a valid duration', 'warn'); return; }
    if (!dateTime)             { showFeedback(fb, '⚠ Please select a date and time', 'warn'); return; }

    btn.textContent = 'Logging...'; btn.disabled = true;

    try {
        const res  = await fetch('../api/Dashboard.php', {
            method: 'POST', credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'log_session', subject, duration_minutes: duration, start_time: dateTime })
        });
        const data = await res.json();
        if (data.success) {
            showFeedback(fb, '✓ Session logged successfully!', 'success');
            setTimeout(async () => {
                closeLogSession();
                await loadDashboard();
                showToast('Study session logged!', 'success');
            }, 1200);
        } else {
            showFeedback(fb, data.message || 'Failed to log session', 'error');
        }
    } catch (e) {
        showFeedback(fb, 'Connection error. Please try again.', 'error');
    }
    btn.textContent = 'Log Session'; btn.disabled = false;
}

function showFeedback(el, msg, type) {
    if (!el) return;
    const styles = {
        success: 'background:rgba(16,185,129,0.12);color:var(--success);border:1px solid rgba(16,185,129,0.3)',
        error:   'background:rgba(239,68,68,0.1);color:var(--danger);border:1px solid rgba(239,68,68,0.3)',
        warn:    'background:rgba(245,158,11,0.1);color:var(--accent);border:1px solid rgba(245,158,11,0.3)'
    };
    el.style.cssText = (styles[type] || styles.warn) + ';display:block;';
    el.textContent   = msg;
}

// ── Init ──────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
    const user = await checkAuth();
    if (user) await loadDashboard();
});