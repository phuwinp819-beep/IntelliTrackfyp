let currentQuiz = {
    subject: '',
    questions: [],
    currentQuestion: 0,
    answers: [],
    score: 0,
    timeRemaining: 300,
    timerInterval: null
};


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
       
        const userNameElement = document.getElementById('userName');
        const userAvatarElement = document.querySelector('.user-avatar');
       
        if (userNameElement) {
            userNameElement.textContent = data.user.User_name;
        }
        if (userAvatarElement) {
            userAvatarElement.textContent = data.user.User_name.charAt(0).toUpperCase();
        }
       
        return data.user;
    } catch (error) {
        console.error('Auth check failed:', error);
        window.location.href = 'Index.html';
        return null;
    }
}


window.addEventListener('DOMContentLoaded', async () => {
    const user = await checkAuth();
    if (user) {
        loadQuizHistory();
    }
});


async function loadQuizHistory() {
    try {
        const response = await fetch('../api/Quiz.php?action=history', {
            credentials: 'include',
            cache: 'no-cache'
        });
       
        if (!response.ok) {
            throw new Error(`HTTP ${response.status}`);
        }
       
        const data = await response.json();
       
        if (data.success && data.history && data.history.length > 0) {
            const historyHtml = data.history.map(quiz => `
                <div class="history-item">
                    <div>
                        <div class="history-subject">${quiz.Subject}</div>
                        <div class="history-date">${new Date(quiz.attempt_date).toLocaleString()}</div>
                    </div>
                    <div class="history-score">${quiz.Score}%</div>
                </div>
            `).join('');
            document.getElementById('quizHistory').innerHTML = historyHtml;
        } else {
            document.getElementById('quizHistory').innerHTML = `
                <div style="text-align: center; padding: 40px; color: #94a3b8;">
                    <p>No quiz history yet. Take your first quiz!</p>
                </div>
            `;
        }
    } catch (error) {
        console.error('Error loading history:', error);
        const historyEl = document.getElementById('quizHistory');
        if (historyEl) {
            historyEl.innerHTML = `
                <div style="text-align: center; padding: 40px; color: #ef4444;">
                    <p>Error loading quiz history. Please refresh the page.</p>
                </div>
            `;
        }
    }
}


async function startQuiz(subject) {
    try {
        const response = await fetch(`../api/Quiz.php?action=questions&subject=${subject}`, {
            credentials: 'include'
        });
        const data = await response.json();
       
        if (data.success) {
            currentQuiz.subject = subject;
            currentQuiz.questions = data.questions;
            currentQuiz.currentQuestion = 0;
            currentQuiz.answers = [];
            currentQuiz.score = 0;
            currentQuiz.timeRemaining = 300;
           
            document.getElementById('subjectView').classList.remove('active');
            document.getElementById('resultsView').classList.remove('active');
            document.getElementById('quizView').classList.add('active');
           
            startTimer();
            loadQuestion();
        }
    } catch (error) {
        alert('Error loading quiz. Please try again.');
        console.error('Error:', error);
    }
}


function startTimer() {
    if (currentQuiz.timerInterval) {
        clearInterval(currentQuiz.timerInterval);
    }
   
    currentQuiz.timerInterval = setInterval(() => {
        currentQuiz.timeRemaining--;
       
        const minutes = Math.floor(currentQuiz.timeRemaining / 60);
        const seconds = currentQuiz.timeRemaining % 60;
        document.getElementById('quizTimer').textContent =
            `${minutes}:${seconds.toString().padStart(2, '0')}`;
       
        if (currentQuiz.timeRemaining <= 0) {
            clearInterval(currentQuiz.timerInterval);
            finishQuiz();
        }
    }, 1000);
}


function loadQuestion() {
    const question = currentQuiz.questions[currentQuiz.currentQuestion];
   
    document.getElementById('quizProgress').textContent =
        `Question ${currentQuiz.currentQuestion + 1} of ${currentQuiz.questions.length}`;
   
    document.getElementById('questionText').textContent = question.question;
   
    const optionsHtml = question.options.map((option, index) => `
        <div class="option" onclick="selectOption(${index})" data-index="${index}">
            ${String.fromCharCode(65 + index)}. ${option}
        </div>
    `).join('');
   
    document.getElementById('optionsContainer').innerHTML = optionsHtml;
   
    const nextBtn = document.getElementById('nextBtn');
    if (currentQuiz.currentQuestion === currentQuiz.questions.length - 1) {
        nextBtn.textContent = 'Finish Quiz';
    } else {
        nextBtn.textContent = 'Next Question';
    }
    nextBtn.disabled = true;
}


function selectOption(index) {
    if (index === null || index === undefined) return;
   
    document.querySelectorAll('.option').forEach(opt => {
        opt.classList.remove('selected');
    });
   
    const selectedOption = document.querySelector(`[data-index="${index}"]`);
    if (selectedOption) {  
        selectedOption.classList.add('selected');
    }  
   
    currentQuiz.answers[currentQuiz.currentQuestion] = index;
   
    document.getElementById('nextBtn').disabled = false;
}


function nextQuestion() {
    if (currentQuiz.currentQuestion === currentQuiz.questions.length - 1) {
        finishQuiz();
    } else {
        currentQuiz.currentQuestion++;
        loadQuestion();
    }
}


async function finishQuiz() {
    if (currentQuiz.timerInterval) {
        clearInterval(currentQuiz.timerInterval);
    }
   
    let correct = 0;
    currentQuiz.questions.forEach((question, index) => {
        if (currentQuiz.answers[index] === question.correct) {
            correct++;
        }
    });
   
    currentQuiz.score = Math.round((correct / currentQuiz.questions.length) * 100);
   
    try {
        await fetch('../api/Quiz.php', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
                action: 'submit',
                subject: currentQuiz.subject,
                score: currentQuiz.score
            })
        });
    } catch (error) {
        console.error('Error saving quiz result:', error);
    }
   
    showResults(correct);
}


function showResults(correct) {
    const incorrect = currentQuiz.questions.length - correct;
   
    document.getElementById('finalScore').textContent = `${currentQuiz.score}%`;
    document.getElementById('correctAnswers').textContent = correct;
    document.getElementById('incorrectAnswers').textContent = incorrect;
    document.getElementById('totalQuestions').textContent = currentQuiz.questions.length;
   
    let message = '';
    if (currentQuiz.score >= 90) {
        message = 'Outstanding! 🌟';
    } else if (currentQuiz.score >= 80) {
        message = 'Excellent work! 🎉';
    } else if (currentQuiz.score >= 70) {
        message = 'Great job! 👏';
    } else if (currentQuiz.score >= 60) {
        message = 'Good effort! 💪';
    } else {
        message = 'Keep practicing! 📚';
    }
    document.getElementById('resultsMessage').textContent = message;
   
    document.getElementById('quizView').classList.remove('active');
    document.getElementById('resultsView').classList.add('active');
}


function retakeQuiz() {
    startQuiz(currentQuiz.subject);
}


function backToSubjects() {
    if (currentQuiz.timerInterval) {
        clearInterval(currentQuiz.timerInterval);
    }
   
    currentQuiz = {
        subject: '',
        questions: [],
        currentQuestion: 0,
        answers: [],
        score: 0,
        timeRemaining: 300,
        timerInterval: null
    };
   
    document.getElementById('quizView').classList.remove('active');
    document.getElementById('resultsView').classList.remove('active');
    document.getElementById('subjectView').classList.add('active');
   
    loadQuizHistory();
}


function logout() {
    fetch('../api/Auth.php', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ action: 'logout' })
    }).then(() => {
        window.location.href = 'Index.html';
    });
}



