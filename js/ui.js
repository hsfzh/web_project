import {
    EMOTION_DEFAULT_COLORS,
    resetWritingMetrics,
    state
} from "./state.js";
import { calculateEmotionWeights } from "./emotions.js";
import {
    beginFinish,
    createLightInstances,
    resetLightScene,
    resizeCanvas
} from "./lights.js";

const inputForm = document.getElementById("input-form");
const userInput = document.getElementById("user-input");
const startScreen = document.getElementById("start-screen");
const emotionStep = document.getElementById("emotion-step");
const colorStep = document.getElementById("color-step");
const nextButton = document.getElementById("emotion-next-button");
const backButton = document.getElementById("emotion-back-button");
const selectedEmotionName = document.getElementById("selected-emotion-name");
const colorPicker = document.getElementById("emotion-color-picker");
const colorValue = document.getElementById("color-value");
const writingScreen = document.getElementById("writing-screen");
const endingScreen = document.getElementById("ending-screen");
const releaseDialog = document.getElementById("release-dialog");
const continueWritingButton = document.getElementById("continue-writing-button");
const finishWritingButton = document.getElementById("finish-writing-button");
const releaseEmotionButton = document.getElementById("release-emotion-button");
const restartWritingButton = document.getElementById("restart-writing-button");
const leavePageButton = document.getElementById("leave-page-button");
const closeWindowMessage = document.getElementById("close-window-message");

// 내용 높이에 맞춰 입력창 크기를 조절합니다.
function resizeUserInput() {
    userInput.style.height = "auto";
    const scrollbarHeight = userInput.offsetHeight - userInput.clientHeight;
    userInput.style.height = `${userInput.scrollHeight + scrollbarHeight}px`;
}

// 작성 시작 시각과 입력 사이의 멈춤 시간을 기록합니다.
function recordPause(now) {
    if (state.previousInputAt === null) return;
    const gap = now - state.previousInputAt;
    if (gap >= 2000) state.accumulatedPauseTime += gap;
}

function handleWritingInput(event) {
    const now = performance.now();
    recordPause(now);
    if (state.firstInputAt === null && userInput.value.length > 0) {
        state.firstInputAt = now;
    }
    state.previousInputAt = now;
    if (event.inputType === "deleteContentBackward") state.backspaceCount++;
    resizeUserInput();
}

function handleSubmit(event) {
    event.preventDefault();
    const text = userInput.value.trim();
    if (!text) return;

    const now = performance.now();
    recordPause(now);
    const characterCount = [...text].length;
    const emotions = calculateEmotionWeights(characterCount, now, text);
    createLightInstances(emotions, characterCount);
    resetWritingMetrics();
    userInput.value = "";
    releaseEmotionButton.hidden = false;
    resizeUserInput();
    userInput.focus();
}

// 설정 화면을 닫고 글쓰기 화면을 엽니다.
function startWriting(event) {
    event.preventDefault();
    state.focusEmotionColor = colorPicker.value;
    startScreen.hidden = true;
    writingScreen.hidden = false;
    releaseEmotionButton.hidden = true;
    resizeUserInput();
    userInput.focus();
}

// 빛 보내기 애니메이션을 시작합니다.
function finishWriting() {
    releaseDialog.close();
    writingScreen.hidden = true;
    beginFinish();
}

// 감정 선택부터 다시 시작하도록 앱 상태를 초기화합니다.
function restartWriting() {
    if (releaseDialog.open) releaseDialog.close();

    resetLightScene();
    resetWritingMetrics();
    state.focusEmotion = "";
    state.focusEmotionColor = "#FF4F4F";

    userInput.value = "";
    document.querySelectorAll('input[name="focus-emotion"]').forEach(input => {
        input.checked = false;
    });

    colorPicker.value = state.focusEmotionColor;
    colorValue.textContent = state.focusEmotionColor;
    selectedEmotionName.textContent = "";
    nextButton.disabled = true;
    colorStep.hidden = true;
    emotionStep.hidden = false;
    writingScreen.hidden = true;
    closeWindowMessage.hidden = true;
    endingScreen.hidden = true;
    startScreen.hidden = false;
}

// 감정과 색상 설정 화면의 이벤트를 연결합니다.
function bindSetupEvents() {
    document.querySelectorAll('input[name="focus-emotion"]').forEach(input => {
        input.addEventListener("change", () => {
            nextButton.disabled = false;
        });
    });

    nextButton.addEventListener("click", () => {
        const selected = document.querySelector('input[name="focus-emotion"]:checked');
        if (!selected) return;

        state.focusEmotion = selected.value;
        state.focusEmotionColor = EMOTION_DEFAULT_COLORS[state.focusEmotion] || "#FF4F4F";
        selectedEmotionName.textContent = state.focusEmotion;
        colorPicker.value = state.focusEmotionColor;
        colorValue.textContent = state.focusEmotionColor;
        emotionStep.hidden = true;
        colorStep.hidden = false;
        colorPicker.focus();
    });

    backButton.addEventListener("click", () => {
        colorStep.hidden = true;
        emotionStep.hidden = false;
    });

    colorPicker.addEventListener("input", () => {
        colorValue.textContent = colorPicker.value.toUpperCase();
    });

    colorStep.addEventListener("submit", startWriting);
}

// 글쓰기와 종료 관련 이벤트를 연결합니다.
function bindWritingEvents() {
    userInput.addEventListener("keydown", event => {
        if (event.isComposing || event.keyCode === 229) return;
        if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            inputForm.requestSubmit();
        }
    });

    userInput.addEventListener("input", handleWritingInput);

    inputForm.addEventListener("submit", handleSubmit);

    releaseEmotionButton.addEventListener("click", () => {
        if (state.lights.length > 0 && !releaseDialog.open) releaseDialog.showModal();
    });
    continueWritingButton.addEventListener("click", () => {
        releaseDialog.close();
        userInput.focus();
    });
    finishWritingButton.addEventListener("click", finishWriting);
    restartWritingButton.addEventListener("click", restartWriting);
    leavePageButton.addEventListener("click", () => {
        window.close();
        closeWindowMessage.hidden = false;
    });

    releaseDialog.addEventListener("cancel", event => {
        event.preventDefault();
        releaseDialog.close();
        userInput.focus();
    });
}

// 화면 요소와 창 크기 변경 이벤트를 초기화합니다.
export function initializeUI() {
    bindSetupEvents();
    bindWritingEvents();
    resizeCanvas();
    window.addEventListener("resize", () => {
        resizeCanvas();
        if (!writingScreen.hidden) resizeUserInput();
    });
}
