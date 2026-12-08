import { CONFIG, clamp01, hexToRgba, lerp, state } from "./state.js";

const canvas = document.getElementById("light-canvas");
const context = canvas.getContext("2d");
const darkTrailEdge = "rgba(5, 9, 20, 0)";
let trailEdge = darkTrailEdge;
const popSound = new Audio(new URL("../pop.mp3", import.meta.url));

// 빛이 화면 경계와 여백을 벗어났는지 확인합니다.
function isOutsideCanvas(light, padding = CONFIG.lightRadius) {
    return light.x < -padding || light.x > window.innerWidth + padding ||
        light.y < -padding || light.y > window.innerHeight + padding;
}

// 빛과 화면 중앙 사이의 거리를 반환합니다.
function distanceFromCenter(light) {
    return Math.hypot(
        light.x - window.innerWidth / 2,
        light.y - window.innerHeight / 2
    );
}

class Light {
    // 지정한 색과 감정으로 빛 하나를 만듭니다.
    constructor(color, emotion, opacity = 1) {
        this.x = Math.random() * window.innerWidth;
        this.y = Math.random() * window.innerHeight;
        this.color = color;
        this.emotion = emotion;
        this.opacity = opacity;
        this.initialOpacity = opacity;
        this.speed = CONFIG.lightSpeed;
        this.angle = Math.random() * Math.PI * 2;
        this.out = false;
        this.finishMode = null;
        this.finishTargetAngle = this.angle;
        this.trails = [];
    }

    // 빛을 중앙으로 모으거나 화면 밖으로 보내는 모드로 전환합니다.
    startFinishing(mode) {
        if (this.finishMode) return;
        this.finishMode = mode;

        if (mode === "escape") {
            this.finishTargetAngle = Math.atan2(
                this.y - window.innerHeight / 2,
                this.x - window.innerWidth / 2
            );

            if (distanceFromCenter(this) < 1) {
                this.finishTargetAngle = Math.random() * Math.PI * 2;
            }
        }
    }

    // 일반 애니메이션 중 화면 경계 진입 상태를 갱신합니다.
    checkOutOfBounds() {
        if (!this.out) {
            this.out = isOutsideCanvas(this);
        } else if (
            this.x > CONFIG.lightRadius &&
            this.x < window.innerWidth - CONFIG.lightRadius &&
            this.y > CONFIG.lightRadius &&
            this.y < window.innerHeight - CONFIG.lightRadius
        ) {
            this.out = false;
        }
    }

    angleToCenter() {
        return Math.atan2(window.innerHeight / 2 - this.y, window.innerWidth / 2 - this.x);
    }

    angleDifference(target) {
        const difference = target - this.angle;
        return Math.atan2(Math.sin(difference), Math.cos(difference));
    }

    updateDirection(deltaTime) {
        if (!this.finishMode) {
            this.checkOutOfBounds();
            if (this.out) {
                this.angle += this.angleDifference(this.angleToCenter()) * (1 - Math.exp(-4 * deltaTime));
            } else {
                this.angle += Math.random() * Math.PI / 18 - Math.PI / 36;
            }
            return;
        }

        let target = this.finishTargetAngle;
        let turnRate = CONFIG.escapeTurnRate;
        if (this.finishMode === "gather") {
            const elapsed = state.finishElapsed;
            const progress = Math.min(1, elapsed / CONFIG.lightsBurstTime);
            const fade = 1 - Math.exp(-4.5 * elapsed / CONFIG.lightsBurstTime);
            this.opacity = this.initialOpacity * (1 - fade * 0.35);
            this.speed = CONFIG.lightSpeed * lerp(1, CONFIG.focusFinalSpeedRatio, progress);
            target = this.angleToCenter();
            turnRate = 1.4 + progress * 1.2;
        }
        const maxTurn = turnRate * deltaTime;
        const difference = this.angleDifference(target);
        this.angle += Math.max(-maxTurn, Math.min(maxTurn, difference));
    }

    // 이동 경로를 따라 잔광을 일정한 간격으로 남깁니다.
    update(deltaTime) {
        const previousX = this.x;
        const previousY = this.y;
        this.updateDirection(deltaTime);
        this.x += Math.cos(this.angle) * this.speed * deltaTime;
        this.y += Math.sin(this.angle) * this.speed * deltaTime;

        const escaped = this.finishMode === "escape" && isOutsideCanvas(this);
        if (escaped) return;

        const distance = Math.hypot(
            this.x - previousX,
            this.y - previousY
        );
        const steps = Math.max(1, Math.ceil(distance / CONFIG.trailSpacing));

        for (let i = 1; i <= steps; i++) {
            const progress = i / steps;
            this.trails.push({
                x: lerp(previousX, this.x, progress),
                y: lerp(previousY, this.y, progress),
                age: 0
            });
        }
    }

    // 빛을 원형 그라데이션으로 그립니다.
    draw(x, y, radius = CONFIG.lightRadius) {
        const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
        gradient.addColorStop(0, `rgba(255, 255, 255, ${this.opacity})`);
        gradient.addColorStop(0.15, `rgba(255, 255, 255, ${this.opacity * 0.95})`);
        gradient.addColorStop(CONFIG.lightGradient, hexToRgba(this.color, this.opacity));
        gradient.addColorStop(1, trailEdge);

        context.fillStyle = gradient;
        context.beginPath();
        context.arc(x, y, radius, 0, Math.PI * 2);
        context.fill();
    }

    // 잔광을 그린 뒤 수명이 다한 잔광을 정리합니다.
    drawTrails(deltaTime) {
        context.save();
        context.globalCompositeOperation = "lighter";

        for (const trail of this.trails) {
            const progress = Math.min(trail.age / CONFIG.trailLifeTime, 1);
            this.draw(trail.x, trail.y, lerp(CONFIG.lightRadius, 1, progress));
            trail.age += deltaTime;
        }

        context.restore();
        this.trails = this.trails.filter(trail => trail.age < CONFIG.trailLifeTime);
    }
}

// 중앙에 도착한 빛을 작은 폭죽 입자들로 바꿉니다.
function createLightBurst(light) {
    const particleCount = 36;

    const burstSound = popSound.cloneNode();
    burstSound.currentTime = 0;
    burstSound.volume = popSound.volume * 0.7;
    burstSound.play().catch(() => { });

    for (let i = 0; i < particleCount; i++) {
        const angle = (Math.PI * 2 * i) / particleCount + (Math.random() - 0.5) * 0.35;
        const speed = 220 + Math.random() * 320;
        state.burstParticles.push({
            x: light.x,
            y: light.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            age: 0,
            life: 1.2 + Math.random() * 0.7,
            radius: 3.5 + Math.random() * 4.5,
            color: light.color,
            energyWeight: light.opacity / particleCount
        });
    }
}

// 모든 빛의 상태를 갱신하고 화면에 그립니다.
function drawLights(deltaTime) {
    for (const light of state.lights) {
        light.update(deltaTime);
        light.drawTrails(deltaTime);
        light.draw(light.x, light.y);
    }
}

// 중앙에 도착했거나 화면 밖으로 나간 빛을 정리합니다.
function removeCompletedLights(elapsed) {
    for (let i = state.lights.length - 1; i >= 0; i--) {
        const light = state.lights[i];

        if (light.finishMode === "gather") {
            const reachedCenter = distanceFromCenter(light) <= CONFIG.lightsBurstRadius;
            const canBurst = elapsed >= CONFIG.lightsMinGatherTime && reachedCenter;
            const timedOut = elapsed >= CONFIG.lightsDissipationDuration;

            if (canBurst || timedOut) {
                createLightBurst(light);
                state.lights.splice(i, 1);
            }
        } else if (
            light.finishMode === "escape" &&
            isOutsideCanvas(light) &&
            light.trails.length === 0
        ) {
            state.lights.splice(i, 1);
        }
    }
}

// 폭죽 입자를 움직이고 투명하게 사라지게 그립니다.
function drawBurstParticles(deltaTime) {
    context.save();
    context.globalCompositeOperation = "lighter";

    for (let i = state.burstParticles.length - 1; i >= 0; i--) {
        const particle = state.burstParticles[i];
        particle.age += deltaTime;

        if (particle.age >= particle.life) {
            state.burstParticles.splice(i, 1);
            continue;
        }

        particle.vx *= Math.pow(0.985, deltaTime * 60);
        particle.vy *= Math.pow(0.985, deltaTime * 60);
        particle.vy += 45 * deltaTime;
        particle.x += particle.vx * deltaTime;
        particle.y += particle.vy * deltaTime;

        const alpha = 1 - particle.age / particle.life;
        context.fillStyle = hexToRgba(particle.color, alpha);
        context.beginPath();
        context.arc(particle.x, particle.y, particle.radius * alpha, 0, Math.PI * 2);
        context.fill();
    }

    context.restore();
}

// 남은 빛과 폭죽의 밝기에 맞춰 배경 진행도를 계산합니다.
function updateFinishBackground() {
    let remainingEnergy = 0;
    for (const light of state.lights) {
        if (light.finishMode === "escape") {
            const edgeDistance = Math.min(
                light.x,
                light.y,
                window.innerWidth - light.x,
                window.innerHeight - light.y
            );
            remainingEnergy += light.initialOpacity * clamp01(edgeDistance / 70);
        } else {
            remainingEnergy += Math.max(0, light.opacity);
        }
    }

    for (const particle of state.burstParticles) {
        remainingEnergy += particle.energyWeight * (1 - particle.age / particle.life);
    }

    const progress = clamp01(1 - remainingEnergy / state.finishTotalEnergy);
    const red = Math.round(lerp(5, 255, progress));
    const green = Math.round(lerp(9, 255, progress));
    const blue = Math.round(lerp(20, 255, progress));
    trailEdge = `rgba(${red}, ${green}, ${blue}, 0)`;
    document.body.style.backgroundColor = `rgb(${red}, ${green}, ${blue})`;
}

// 한 프레임의 애니메이션과 종료 상태를 처리합니다.
function animate(currentTime) {
    const rawDeltaTime = state.previousFrameTime
        ? (currentTime - state.previousFrameTime) / 1000
        : 0;
    const deltaTime = Math.min(rawDeltaTime, 0.05);
    state.previousFrameTime = currentTime;

    if (state.isFinishingLights) {
        state.finishElapsed += deltaTime;
    }

    context.clearRect(0, 0, window.innerWidth, window.innerHeight);
    drawLights(deltaTime);
    if (state.isFinishingLights) removeCompletedLights(state.finishElapsed);
    drawBurstParticles(deltaTime);
    if (state.isFinishingLights) {
        updateFinishBackground();
        if (state.lights.length === 0 && state.burstParticles.length === 0) {
            state.isFinishingLights = false;
            document.getElementById("ending-screen").hidden = false;
        }
    }
    requestAnimationFrame(animate);
}

// 고해상도 화면 배율에 맞춰 캔버스 크기를 설정합니다.
export function resizeCanvas() {
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.floor(window.innerWidth * pixelRatio);
    canvas.height = Math.floor(window.innerHeight * pixelRatio);
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
}

// 캔버스 애니메이션 루프를 시작합니다.
export function startAnimation() {
    requestAnimationFrame(animate);
}

// 감정 가중치에 맞춰 빛을 만들고 최대 개수를 유지합니다.
export function createLightInstances(emotions, textLength) {
    const lightCount = Math.min(
        CONFIG.maxLights,
        CONFIG.minLightsPerResponse + Math.floor(Math.max(0, textLength - 1) / 10)
    );
    const counts = distributeLightCounts(emotions, lightCount);

    emotions.forEach((emotion, index) => {
        const focused = emotion.name === state.focusEmotion;
        const opacity = focused ? 1 : 0.2;

        for (let i = 0; i < counts[index]; i++) {
            state.lights.push(new Light(emotion.color, emotion.name, opacity));
        }
    });

    if (state.lights.length > CONFIG.maxLights) {
        state.lights.splice(0, state.lights.length - CONFIG.maxLights);
    }
}

// 감정별 가중치에 따라 정해진 빛 개수를 나눕니다.
function distributeLightCounts(emotions, lightCount) {
    const counts = [];
    const fractions = [];
    let assigned = 0;

    emotions.forEach(({ weight }, index) => {
        const exactShare = lightCount * weight / 100;
        const wholeShare = Math.floor(exactShare);
        counts[index] = wholeShare;
        assigned += wholeShare;
        fractions.push({ index, fraction: exactShare - wholeShare });
    });

    fractions.sort((a, b) => b.fraction - a.fraction);
    for (let i = 0; i < lightCount - assigned; i++) {
        counts[fractions[i].index]++;
    }

    // 선택한 감정이 반올림으로 빠지면 가장 많이 배정된 감정에서 빛 하나를 옮깁니다.
    const focusIndex = emotions.findIndex(emotion => emotion.name === state.focusEmotion);
    if (counts[focusIndex] === 0) {
        const donorIndex = counts.indexOf(Math.max(...counts));
        counts[donorIndex]--;
        counts[focusIndex] = 1;
    }

    return counts;
}

// 감정별 종료 모드를 설정하고 마무리 애니메이션을 시작합니다.
export function beginFinish() {
    state.isFinishingLights = true;
    state.finishElapsed = 0;
    state.finishTotalEnergy = state.lights.reduce(
        (energy, light) => energy + light.initialOpacity,
        0
    );
    state.burstParticles.length = 0;

    for (const light of state.lights) {
        const mode = light.emotion === state.focusEmotion ? "gather" : "escape";
        light.startFinishing(mode);
    }
}

// 빛과 배경 상태를 새 글쓰기 세션을 위해 초기화합니다.
export function resetLightScene() {
    state.lights.length = 0;
    state.burstParticles.length = 0;
    state.isFinishingLights = false;
    state.finishElapsed = 0;
    state.finishTotalEnergy = 0;
    trailEdge = darkTrailEdge;
    document.body.style.backgroundColor = "";
}
