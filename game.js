const LEVELS = [
    { target: 1, total: 5 }, { target: 2, total: 10 }, { target: 4, total: 15 },
    { target: 6, total: 20 }, { target: 10, total: 25 }, { target: 15, total: 30 },
    { target: 18, total: 35 }, { target: 22, total: 40 }, { target: 30, total: 45 },
    { target: 37, total: 50 }, { target: 48, total: 55 }, { target: 55, total: 60 }
];

const CONFIG = {
    baseRadius: 8,
    minExpanded: 25,
    maxExpanded: 60,
    minSpeed: 70,
    maxSpeed: 220,
    expandTime: 0.2,   // fast expansion
    shrinkTime: 0.2,   // fast shrink
    minLife: 1.5,
    maxLife: 4.0,
    // Minimal palette: Vibrant solid colors against dark background
    colors: ['#FF3366', '#33CCFF', '#20E020', '#FF9933', '#CC33FF', '#FFFF33'],
    bonusColor: '#FFFFFF',
    badColor: '#444444'
};

function lerp(a, b, t) { return a + (b - a) * t; }
function rand(min, max) { return Math.random() * (max - min) + min; }

class Ball {
    constructor(game, x, y, type = "normal") {
        this.game = game;
        this.type = type;
        this.radius = CONFIG.baseRadius;
        this.state = "moving";
        this.chains = 0;
        this.lifeTimer = 0;
        this.animTimer = 0;
        this.lifeLength = rand(CONFIG.minLife, CONFIG.maxLife);

        if (x !== null) {
            this.x = x;
            this.y = y;
            this.vx = 0;
            this.vy = 0;
            if (type === "starter") {
                this.color = "#CCCCCC";
                this.startExpansion(0);
            }
        } else {
            this.x = rand(this.radius * 2, game.width - this.radius * 2);
            this.y = rand(this.radius * 2, game.height - this.radius * 2);

            const a = rand(0, Math.PI * 2);
            const s = rand(CONFIG.minSpeed, CONFIG.maxSpeed);
            this.vx = Math.cos(a) * s;
            this.vy = Math.sin(a) * s;

            this.color = type === "bonus" ? CONFIG.bonusColor :
                type === "bad" ? CONFIG.badColor :
                    CONFIG.colors[Math.floor(Math.random() * CONFIG.colors.length)];
        }
    }

    update(dt) {
        if (this.state === "moving") {
            this.x += this.vx * dt;
            this.y += this.vy * dt;

            if (this.x < this.radius) { this.x = this.radius; this.vx *= -1; }
            if (this.x > this.game.width - this.radius) { this.x = this.game.width - this.radius; this.vx *= -1; }
            if (this.y < this.radius) { this.y = this.radius; this.vy *= -1; }
            if (this.y > this.game.height - this.radius) { this.y = this.game.height - this.radius; this.vy *= -1; }

            for (let b of this.game.balls) {
                if (b !== this && (b.state === "expanded" || b.state === "expanding")) {
                    const dx = this.x - b.x;
                    const dy = this.y - b.y;
                    if (dx * dx + dy * dy <= (this.radius + b.radius) ** 2) {
                        this.startExpansion(b.chains + 1);
                        break;
                    }
                }
            }
        } else if (this.state === "expanding") {
            this.animTimer += dt;
            const t = Math.min(this.animTimer / CONFIG.expandTime, 1.0);
            this.radius = lerp(CONFIG.baseRadius, this.targetRadius, t);
            if (t >= 1.0) {
                this.state = "expanded";
                this.lifeTimer = 0;
            }
        } else if (this.state === "expanded") {
            this.lifeTimer += dt;
            if (this.lifeTimer >= this.lifeLength) {
                this.state = "shrinking";
                this.animTimer = 0;
            }
        } else if (this.state === "shrinking") {
            this.animTimer += dt;
            const t = Math.min(this.animTimer / CONFIG.shrinkTime, 1.0);
            this.radius = lerp(this.targetRadius, 0, t);
            if (t >= 1.0) {
                this.state = "dead";
            }
        }
    }

    draw(ctx) {
        if (this.state === "dead") return;

        ctx.beginPath();
        ctx.arc(this.x, this.y, Math.max(0.1, this.radius), 0, Math.PI * 2);

        ctx.fillStyle = this.color;
        if (this.state === "moving") {
            ctx.fill();
        } else {
            // Expanding / Expanded state: Solid semi-transparent, flat
            ctx.globalAlpha = 0.4;
            ctx.fill();
            ctx.globalAlpha = 1.0;
            ctx.strokeStyle = this.color;
            ctx.lineWidth = 1.5;
            ctx.stroke();
        }

        if (this.type === "bonus" && this.state === "moving") {
            ctx.fillStyle = "#000";
            ctx.font = "bold 10px Inter";
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText("+", this.x, this.y);
        }
    }

    startExpansion(lvl) {
        this.state = "expanding";
        this.chains = lvl;
        this.animTimer = 0;
        this.targetRadius = rand(CONFIG.minExpanded, CONFIG.maxExpanded);
        this.game.onBallExpanded(this);
    }
}

class Game {
    constructor() {
        this.canvas = document.getElementById('canvas');
        this.ctx = this.canvas.getContext('2d');
        this.uiScore = document.getElementById('score');
        this.uiLevel = document.getElementById('level');
        this.uiTarget = document.getElementById('target');
        this.overlay = document.getElementById('overlay');
        this.title = document.getElementById('title');
        this.desc = document.getElementById('desc');
        this.btnPlay = document.getElementById('btn-play');
        this.btnNext = document.getElementById('btn-next');
        this.credits = document.getElementById('credits');

        this.resize();
        window.addEventListener('resize', () => this.resize());

        this.gameState = "menu"; // menu, playing, gameover, levelout
        this.lvl = 0;
        this.score = 0;
        this.mouse = { x: -100, y: -100 };
        this.balls = [];
        this.floatingTexts = [];

        this.canvas.addEventListener('mousemove', e => {
            this.mouse = { x: e.clientX, y: e.clientY };
        });

        this.canvas.addEventListener('touchmove', e => {
            if (e.touches.length > 0) {
                this.mouse = { x: e.touches[0].clientX, y: e.touches[0].clientY };
            }
        });

        const clickHandler = e => {
            if (this.gameState === "playing" && !this.starterPlaced) {
                this.starterPlaced = true;
                let x = e.clientX || (e.changedTouches ? e.changedTouches[0].clientX : this.mouse.x);
                let y = e.clientY || (e.changedTouches ? e.changedTouches[0].clientY : this.mouse.y);
                this.balls.push(new Ball(this, x, y, "starter"));
                document.body.style.cursor = "default";
            }
        };

        this.canvas.addEventListener('click', clickHandler);
        this.canvas.addEventListener('touchend', clickHandler);

        this.btnPlay.addEventListener('click', () => {
            this.lvl = 0;
            this.score = 0;
            this.start();
        });

        this.btnNext.addEventListener('click', () => {
            if (this.gameState === "gameover" && this.btnNext.textContent === "PLAY AGAIN") {
                this.lvl = 0;
                this.score = 0;
                this.start();
            } else if (this.gameState === "gameover") {
                // simple mode keeps lvl and score on retry
                this.start();
            } else if (this.gameState === "levelout") {
                this.lvl++;
                this.start();
            }
        });

        this.lastTime = performance.now();
        requestAnimationFrame(t => this.loop(t));
    }

    resize() {
        this.width = window.innerWidth;
        this.height = window.innerHeight;
        
        const dpr = window.devicePixelRatio || 1;
        this.canvas.width = this.width * dpr;
        this.canvas.height = this.height * dpr;
        
        this.canvas.style.width = this.width + "px";
        this.canvas.style.height = this.height + "px";
        
        this.ctx.scale(dpr, dpr);
    }

    getLevelData(lvl) {
        if (lvl < LEVELS.length) return LEVELS[lvl];
        
        const baseLevel = LEVELS[LEVELS.length - 1]; 
        const extraLvl = lvl - LEVELS.length + 1;
        
        const total = baseLevel.total + extraLvl * 5;
        const diff = Math.min(10, 5 + Math.floor(extraLvl / 2));
        const target = total - diff;
        
        return { target, total };
    }

    start() {
        this.req = this.getLevelData(this.lvl);
        this.balls = [];
        this.floatingTexts = [];
        this.expanded = 0;
        this.starterPlaced = false;

        for (let i = 0; i < this.req.total; i++) {
            let t = "normal";
            const c = Math.random() * this.req.total;
            if (c <= 1) t = "bonus"; // higher frequency relatively

            this.balls.push(new Ball(this, null, null, t));
        }

        this.updateUI();
        this.overlay.className = "overlay";
        if (this.credits) this.credits.style.display = 'none';
        this.gameState = "playing";
        document.body.style.cursor = "none";
    }

    onBallExpanded(b) {
        if (b.type !== "starter") this.expanded++;
        let p = 0;
        if (b.type === "starter") p = 0;
        else if (b.type === "bonus") p = 800; // Flat amounts instead of complex timers
        else p = 100 * Math.pow(b.chains, 2);

        this.score += p;

        // Add minimal static floating text in canvas
        if (p !== 0) {
            this.floatingTexts.push({
                x: b.x,
                y: b.y,
                text: `${p > 0 ? '+' : ''}${p}`,
                color: p > 0 ? '#EEEEEE' : '#FF3333',
                life: 1.0,
                timer: 0
            });
        }

        this.updateUI();

        if (this.expanded === this.req.total && !this.bonusAwarded) {
            this.bonusAwarded = true;
            this.score += 5000 * (this.lvl + 1);
            this.updateUI();

            this.floatingTexts.push({
                x: this.width / 2,
                y: this.height / 2,
                text: "CLEAR BONUS",
                color: '#33CCFF',
                life: 2.0,
                timer: 0
            });
        }
    }

    updateUI() {
        this.uiScore.textContent = this.score;
        this.uiLevel.textContent = this.lvl + 1;
        this.uiTarget.textContent = `${this.expanded} / ${this.req.target}`;
        this.uiTarget.style.color = this.expanded >= this.req.target ? "#33CCFF" : "#888";
    }

    loop(time) {
        const dt = Math.min((time - this.lastTime) / 1000, 0.1);
        this.lastTime = time;

        // Crisp clear setup
        this.ctx.clearRect(0, 0, this.width, this.height);

        if (this.gameState === "playing" && !this.starterPlaced) {
            // Minimalist crosshair
            this.ctx.beginPath();
            this.ctx.arc(this.mouse.x, this.mouse.y, CONFIG.baseRadius, 0, Math.PI * 2);
            this.ctx.fillStyle = "#eee";
            this.ctx.fill();

            this.ctx.beginPath();
            this.ctx.arc(this.mouse.x, this.mouse.y, 25, 0, Math.PI * 2);
            this.ctx.strokeStyle = "rgba(238, 238, 238, 0.3)";
            this.ctx.lineWidth = 1;
            this.ctx.stroke();

            this.ctx.beginPath();
            this.ctx.moveTo(this.mouse.x, this.mouse.y - 30);
            this.ctx.lineTo(this.mouse.x, this.mouse.y + 30);
            this.ctx.moveTo(this.mouse.x - 30, this.mouse.y);
            this.ctx.lineTo(this.mouse.x + 30, this.mouse.y);
            this.ctx.strokeStyle = "rgba(238, 238, 238, 0.2)";
            this.ctx.stroke();
        }

        if (this.gameState === "playing" || this.gameState === "resolving") {
            for (let b of this.balls) {
                b.update(dt);
                b.draw(this.ctx);
            }
            this.balls = this.balls.filter(b => b.state !== "dead");

            // Draw floating texts
            for (let f of this.floatingTexts) {
                f.timer += dt;
                f.y -= 20 * dt;
                if (f.timer <= f.life) {
                    this.ctx.globalAlpha = 1.0 - (f.timer / f.life);
                    this.ctx.fillStyle = f.color;
                    this.ctx.font = "600 14px Inter";
                    this.ctx.textAlign = "center";
                    this.ctx.fillText(f.text, f.x, f.y);
                    this.ctx.globalAlpha = 1.0;
                }
            }
            this.floatingTexts = this.floatingTexts.filter(f => f.timer <= f.life);

            if (this.gameState === "playing" && this.starterPlaced) {
                const active = this.balls.some(b => b.state === "expanding" || b.state === "expanded" || b.state === "shrinking");
                if (!active) {
                    this.gameState = "resolving";
                    document.body.style.cursor = "default";
                    setTimeout(() => {
                        this.btnPlay.classList.add('hidden');
                        this.btnNext.classList.remove('hidden');

                        if (this.expanded >= this.req.target) {
                            this.title.textContent = "LEVEL CLEARED";
                            this.desc.textContent = `SCORE: ${this.score}`;
                            this.btnNext.textContent = "NEXT";
                            this.gameState = "levelout";
                        } else {
                            this.title.textContent = "GAME OVER";
                            this.desc.textContent = `TARGET: ${this.req.target} | ACHIEVED: ${this.expanded}`;
                            this.btnNext.textContent = "RETRY LEVEL";
                            this.gameState = "gameover";
                        }
                        this.overlay.className = "overlay active";
                    }, 500);
                }
            }
        }

        requestAnimationFrame(t => this.loop(t));
    }
}

window.onload = () => {
    window.gameInstance = new Game();
};
