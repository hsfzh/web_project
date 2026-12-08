import { CONFIG, EMOTION_DEFAULT_COLORS, clamp01, state } from "./state.js";

const emotionOptions = Object.entries(EMOTION_DEFAULT_COLORS).map(
    ([name, color]) => ({ name, color })
);

// 한 표현의 활용형과 반복 입력은 한 번만 반영합니다.
const emotionKeywords = {
    분노: [/분노/, /(?:화가\s*|(?:^|[^가-힣])화)(?:나|난|났|납)/, /짜증/, /열받|열이\s*받/, /억울/, /분통/],
    불안: [/불안/, /걱정/, /초조/, /긴장/, /조마조마/, /안절부절/],
    슬픔: [/슬픔|슬프|슬퍼|슬펐|슬픈/, /눈물/, /우울/, /외롭|외로워|외로웠|외로움|외로운/, /서럽|서러워|서러웠/, /속상/],
    공포: [/공포/, /무섭|무서워|무서웠|무서움|무서운/, /두렵|두려워|두려웠|두려움|두려운/, /겁이?\s*(?:나|난|났)/, /소름/, /섬뜩/],
    스트레스: [/스트레스/, /부담/, /압박/, /과부하/, /피곤/, /지치|지쳐|지쳤|지친/, /버겁|버거워|버거웠|버거운/]
};
const keywordBonus = 25;

// 입력 시간, 멈춤, 지움 횟수와 글에 포함된 연관어로 감정 비중을 계산합니다.
export function calculateEmotionWeights(characterCount, now, text = "") {
    const writingDuration = state.firstInputAt === null
        ? 0
        : (now - state.firstInputAt) / 1000;
    const pauseSeconds = state.accumulatedPauseTime / 1000;
    const activeWritingTime = Math.max(0, writingDuration - pauseSeconds);
    const writingSpeed = activeWritingTime > 0
        ? characterCount / activeWritingTime
        : 0;

    let speedFactor = clamp01(writingSpeed / CONFIG.maxWritingSpeed);
    let pauseFactor = writingDuration > 0
        ? clamp01((pauseSeconds / writingDuration) * 2)
        : 0;
    let backspaceFactor = clamp01(
        state.backspaceCount / CONFIG.maxBackspaceCount
    );

    if (["불안", "슬픔"].includes(state.focusEmotion)) {
        speedFactor = 1 - speedFactor;
    }

    if (["분노", "공포", "불안"].includes(state.focusEmotion)) {
        pauseFactor = 1 - pauseFactor;
        backspaceFactor = 1 - backspaceFactor;
    }

    const emotionFactor = (
        speedFactor + pauseFactor + backspaceFactor
    ) / 3;

    const emotions = selectEmotions(emotionFactor);
    const normalizedText = text.normalize("NFC");
    for (const option of emotionOptions) {
        const matches = emotionKeywords[option.name].filter(pattern => pattern.test(normalizedText));
        if (matches.length === 0) continue;

        const bonus = keywordBonus * matches.length;
        const emotion = emotions.find(item => item.name === option.name);
        if (emotion) {
            emotion.weight += bonus;
        } else {
            emotions.push({ ...option, weight: bonus });
        }
    }

    const total = emotions.reduce((sum, emotion) => sum + emotion.weight, 0);
    return emotions.map(emotion => ({ ...emotion, weight: 100 * emotion.weight / total }));
}

// 계산된 비중을 여러 감정과 가중치 목록으로 만듭니다.
function selectEmotions(emotionFactor) {
    const factor = Number.isFinite(emotionFactor)
        ? clamp01(emotionFactor)
        : 0;
    const focusOption = {
        name: state.focusEmotion,
        color: state.focusEmotionColor
    };
    const otherOptions = emotionOptions
        .filter(emotion => emotion.name !== focusOption.name);

    for (let i = otherOptions.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [otherOptions[i], otherOptions[j]] = [otherOptions[j], otherOptions[i]];
    }

    let count = Math.floor(Math.random() * emotionOptions.length) + 1;
    if (factor < 0.9 && otherOptions.length > 0) {
        count = Math.max(count, 2);
    }

    const selected = [focusOption, ...otherOptions.slice(0, count - 1)];
    const weights = Array(selected.length).fill(0);
    const focusWeight = selected.length === 1 ? 100 : Math.round(100 * factor);
    weights[0] = focusWeight;

    let remainder = 100 - focusWeight;
    while (remainder > 0 && weights.length > 1) {
        const randomIndex = Math.floor(Math.random() * (weights.length - 1)) + 1;
        weights[randomIndex]++;
        remainder--;
    }

    return selected.map((emotion, index) => ({
        name: emotion.name,
        color: emotion.color,
        weight: weights[index]
    }));
}
