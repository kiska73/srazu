// ====================== APP.JS COMPLETO E DEFINITIVO (31 MARZO 2026) ======================

let currentSymbol = "BTCUSDT";
let currentExchange = localStorage.getItem('currentExchange') || "bybit";

let charts = {};
let candleSeries = {};
let seriesData = {};
let emaSeries = {};
let bbSeries = {};
let lastCandleTime = {};

let priceLines = {};
let alertLines = {};
let rulerLines = {};

let activeHorizPrice = null;
let rulerMode = false;
let rulerPrice = null;

let fullscreenActive = false;
let fullscreenChart = null;
let fullscreenContainerId = null;

let lastFetchTimes = {};

let emaPeriods = [5, 10, 60, 223];
let emaEnabled = true;
let bbEnabled = false;
let bbPeriod = 20;
let bbDev = 2;
let symbolPricePrecision = 2;

let favorites = JSON.parse(localStorage.getItem('favoriteSymbols') || '[]');
let savedHorizPrices = JSON.parse(localStorage.getItem('favoriteHorizPrices') || '{}');
let alertPrices = JSON.parse(localStorage.getItem('alertPrices') || '{}');

let customIntervals = { "chart-5m": "5", "chart-30m": "30", "chart-4h": "240", "chart-1d": "D" };
let customLabels = { "1": "1m", "3": "3m", "5": "5m", "15": "15m", "30": "30m", "60": "1h", "240": "4h", "D": "1d" };

let currentSort = "volume";
// Order of the pairs currently shown in the list (favourites first,
// then the selected sort). The ‹ › arrows walk through this order.
let pairNavOrder = [];
let pairSearchQuery = ""; // live filter text for the pairs list (uppercased)
let allPairsData = [];

let personalTGToken = localStorage.getItem('personalTGToken') || '';
let personalTGChatID = localStorage.getItem('personalTGChatID') || '';

// The bot is configured only when BOTH the Bot Token and the Chat ID are
// set. Without them the server cannot send any Telegram alert, so the app
// must say so clearly instead of letting the user set an alert that will
// never arrive.
function botConfigured() {
    const t = (document.getElementById('personal-tg-token')?.value || personalTGToken || '').trim();
    const c = (document.getElementById('personal-tg-chatid')?.value || personalTGChatID || '').trim();
    return !!(t && c);
}
function updateBotStatus() {
    const el = document.getElementById('tg-status');
    if (!el) return;
    if (botConfigured()) {
        el.textContent = "✅ Bot OK — alerts will arrive on Telegram.";
        el.style.color = "#00ff85";
    } else {
        el.textContent = "⚠️ Bot not set up — enter your Bot Token and Chat ID, otherwise alerts can't arrive.";
        el.style.color = "#ffb84d";
    }
}

const SERVER_URL = "https://srazu-bot.onrender.com";

// Pro build = the paid app (unlimited alerts). The free build defines
// FREE_VERSION = true; here it is undefined, so this is true.
function isProBuild() { return (typeof FREE_VERSION === 'undefined') || !FREE_VERSION; }

// FREE VERSION: charts are free, Telegram alerts are Pro. When true, the
// alert bell shows the upgrade modal instead of the alert panel, and no
// gold alert line is ever drawn. Set to false for the paid (Pro) build.
// UPGRADE_URL: replace with the real Play Store link of the app once it is
// published (Play Console > Setup > App availability, or the store URL:
// https://play.google.com/store/apps/details?id=<package-name>).
const FREE_VERSION = true;
// Payments (no Play Store): Stripe payment links. Replace with the real
// links from your Stripe dashboard (create two subscription products:
// €6/month and €60/12 months, then their Payment Links), one per plan.
// The app appends ?client_reference_id=<Telegram chat ID or device ID> to
// the link, so Stripe tells the server exactly who paid.
const UPGRADE_URL_MONTHLY = "https://buy.stripe.com/REPLACE-MONTHLY-LINK";
const UPGRADE_URL_YEARLY = "https://buy.stripe.com/REPLACE-YEARLY-LINK";
// Free trial: a user can set 5 alerts for free, then alerts require Pro.
// The count lives in localStorage; setting a new alert uses one up.
// (Clearing the app's data resets it — the same hassle as making a new
// Telegram bot every 5 alerts, which is the point: paying is easier.)
const FREE_ALERT_TRIAL = 5;
let freeAlertsUsed = parseInt(localStorage.getItem('freeAlertsUsed') || '0', 10) || 0;
let isProUser = localStorage.getItem('isProUser') === '1'; // set by the server (paid via Stripe)
function trialAlertsLeft() { return Math.max(0, FREE_ALERT_TRIAL - freeAlertsUsed); }

let deviceId = localStorage.getItem('deviceId') || crypto.randomUUID();
localStorage.setItem('deviceId', deviceId);

// Alerts already fired while the app is open (so they don't repeat every 2s).
let alertTriggeredSymbols = new Set();

// --- Hyperliquid helpers ---
// Hyperliquid uses bare coin names (BTC, ETH, SOL) while Bybit/Binance use
// BTCUSDT-style symbols. The app keeps the BTCUSDT form internally so
// favourites, saved lines and alerts work across exchanges, and converts
// only at the API boundary.
const HL_INTERVAL_MAP = { "1": "1m", "3": "3m", "5": "5m", "15": "15m", "30": "30m", "60": "1h", "240": "4h", "D": "1d" };
const HL_INTERVAL_MS = { "1": 60000, "3": 180000, "5": 300000, "15": 900000, "30": 1800000, "60": 3600000, "240": 14400000, "D": 86400000 };

function hlCoin(symbol) {
    return symbol.replace(/USDT$/, '');
}

function exchangeTradeLink(symbol) {
    if (currentExchange === 'bybit') return 'https://www.bybit.com/trade/usdt/' + symbol;
    if (currentExchange === 'binance') return 'https://www.binance.com/en/futures/' + symbol;
    if (currentExchange === 'hyperliquid') return 'https://app.hyperliquid.xyz/trade/' + hlCoin(symbol);
    return '#';
}

async function fetchHyperliquidKlines(symbol, interval, limit) {
    const hlInterval = HL_INTERVAL_MAP[interval] || '5m';
    const ms = HL_INTERVAL_MS[interval] || 300000;
    const endTime = Date.now();
    const startTime = endTime - ms * (limit + 2);
    const res = await fetch('https://api.hyperliquid.xyz/info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'candleSnapshot', req: { coin: hlCoin(symbol), interval: hlInterval, startTime, endTime } })
    });
    if (!res.ok) { console.error('Hyperliquid HTTP error:', res.status); return []; }
    const data = await res.json();
    if (!Array.isArray(data)) return [];
    return data
        .map(c => ({ time: Number(c.t) / 1000, open: Number(c.o), high: Number(c.h), low: Number(c.l), close: Number(c.c) }))
        .filter(k => Number.isFinite(k.time) && Number.isFinite(k.close))
        .sort((x, y) => x.time - y.time)
        .slice(-limit);
}

// Re-send the current alert price to the alert server (debounced, so dragging
// the gold alert line doesn't spam the server with one request per pixel).
let serverAlertSyncTimer = null;
function scheduleAlertServerSync() {
    if (serverAlertSyncTimer) clearTimeout(serverAlertSyncTimer);
    serverAlertSyncTimer = setTimeout(() => {
        const price = alertPrices[currentSymbol];
        if (price == null) return;
        fetch(`${SERVER_URL}/set_alert`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            // FIX 2026-12-22: the server reads `alert_price` / `sync_price`.
            // Sending only `price` made the server see price 0 and DELETE
            // the alert. Send all three names so old and new servers work.
            body: JSON.stringify({ device_id: deviceId, exchange: currentExchange, symbol: currentSymbol, price, alert_price: price, sync_price: activeHorizPrice ?? price, token: personalTGToken, chatId: personalTGChatID, pro: isProBuild() })
        }).then(r => { if (!r.ok) console.error("set_alert rejected:", r.status); }).catch(() => console.log("Server offline - alert saved locally only"));
    }, 600);
}

// Direct Telegram test message (browser -> api.telegram.org, using the user's
// own bot). Used ONLY by the "Send test message" button in Settings: real
// alerts are delivered by the Render server, not from the browser, so this
// can never double-send an alert.
async function sendTelegramTestMessage() {
    if (!personalTGToken || !personalTGChatID) return { ok: false, error: 'Add your Bot Token and Chat ID first.' };
    const res = await fetch('https://api.telegram.org/bot' + encodeURIComponent(personalTGToken) + '/sendMessage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: personalTGChatID, text: 'SRAZU test alert: your Telegram bot is connected. Price alerts for ' + currentSymbol + ' will arrive here.' })
    });
    if (!res.ok) {
        let detail = 'Telegram HTTP ' + res.status;
        try { const err = await res.json(); if (err && err.description) detail = err.description; } catch (e) {}
        return { ok: false, error: detail };
    }
    return { ok: true };
}

// --- Whole title-band BTC colour (shared state) ---
// Applied to the WHOLE .chart-title bar (its background) on all 4 charts and
// on the fullscreen title, never to the symbol text alone. One shared state
// so a recreated chart keeps the colour instead of flashing back to neutral.
let btcColorClass = "neutral";
function applyBtcBandColor(colorClass) {
    btcColorClass = colorClass;
    document.querySelectorAll('.chart-title').forEach(t => {
        t.classList.remove('green', 'red', 'neutral');
        t.classList.add(colorClass);
    });
    const fsTitle = document.getElementById("fullscreen-title");
    if (fsTitle) {
        fsTitle.classList.remove('green', 'red', 'neutral');
        fsTitle.classList.add(colorClass);
    }
}

// --- Landscape lock (installed PWA / fullscreen only) ---
// A normal web page in the browser cannot force the phone to rotate — only
// an installed PWA (manifest "orientation": "landscape") or a fullscreen page
// may lock orientation, and the browser may still refuse. Every call is
// guarded: if it fails, the app simply keeps working as-is.
function tryLockLandscape() {
    try {
        if (!window.screen || !window.screen.orientation || !window.screen.orientation.lock) return;
        const standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone;
        if (!standalone && !document.fullscreenElement) return;
        const p = window.screen.orientation.lock('landscape');
        if (p && p.catch) p.catch(() => {});
    } catch (e) { /* orientation lock not supported — ignore */ }
}
function unlockOrientation() {
    try {
        if (window.screen && window.screen.orientation && window.screen.orientation.unlock) {
            window.screen.orientation.unlock();
        }
    } catch (e) { /* ignore */ }
}

const EMA_COLORS = ["#FFD700", "#FF9800", "#40C4FF", "#E040FB"];
const BB_COLORS = { middle: "#FFFF00", upper: "#888888", lower: "#888888" };
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

// ==================== UTILITY ====================
function getDisplaySymbol(symbol) {
    if (window.innerWidth <= 768) return symbol.replace(/USDT$|USDC$|USD$/, '') || symbol;
    return symbol;
}

function setRealViewportHeight() {
    document.documentElement.style.setProperty('--real-vh', `${window.innerHeight}px`);
}

function formatPrice(price) {
    const num = parseFloat(price);
    if (isNaN(num)) return "0";
    return num.toFixed(8).replace(/0+$/, "").replace(/\.$/, "");
}

function getPricePrecision(priceStr) {
    if (!priceStr || !priceStr.includes('.')) return 2;
    return priceStr.split('.')[1].length;
}

function getTimeFormatter(interval) {
    return t => {
        const d = new Date(t * 1000);
        if (interval === "D") return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
        return `${d.getHours().toString().padStart(2,'0')}:${d.getMinutes().toString().padStart(2,'0')}`;
    };
}

function nextEMA(prev, price, period) {
    const k = 2 / (period + 1);
    return price * k + prev * (1 - k);
}

// ==================== RESET INDICATORS (FIX EMA STRANI) ====================
function resetAllSeries(containerId) {
    const chart = charts[containerId];
    if (!chart) return;

    if (emaSeries[containerId]) {
        emaSeries[containerId].forEach(item => {
            if (item.series) chart.removeSeries(item.series);
        });
        emaSeries[containerId] = [];
    }

    if (bbSeries[containerId]) {
        ['middle', 'upper', 'lower'].forEach(key => {
            if (bbSeries[containerId][key]?.series) {
                chart.removeSeries(bbSeries[containerId][key].series);
            }
        });
        delete bbSeries[containerId];
    }

    if (priceLines[containerId]) { 
        candleSeries[containerId]?.removePriceLine(priceLines[containerId]); 
        delete priceLines[containerId]; 
    }
    if (alertLines[containerId]) { 
        candleSeries[containerId]?.removePriceLine(alertLines[containerId]); 
        delete alertLines[containerId]; 
    }
    if (rulerLines[containerId]) { 
        candleSeries[containerId]?.removePriceLine(rulerLines[containerId]); 
        delete rulerLines[containerId]; 
    }
}

// ==================== LINES & RULER ====================
// skipKey: the chart whose white line is being dragged right now. That line
// is moved by the chart library itself — recreating it mid-drag would kill
// the drag gesture. Every OTHER chart's line is recreated at the new price,
// so the line follows live on all charts while you drag it on one.
function syncHorizLines(skipKey = null) {
    const horizInput = document.getElementById("horiz-price");
    if (horizInput) horizInput.value = activeHorizPrice !== null ? activeHorizPrice.toFixed(symbolPricePrecision) : "";
    Object.keys(candleSeries).forEach(k => {
        if (k !== skipKey) updatePriceLineOnSeries(candleSeries[k], k);
        updateAlertLineOnSeries(candleSeries[k], k);
        if (rulerMode && rulerPrice !== null) updateRulerLineOnSeries(candleSeries[k], k);
    });
    if (fullscreenActive && fullscreenChart) {
        if (skipKey !== "fullscreen") updatePriceLineOnSeries(fullscreenChart.series, "fullscreen");
        updateAlertLineOnSeries(fullscreenChart.series, "fullscreen");
        if (rulerMode && rulerPrice !== null) updateRulerLineOnSeries(fullscreenChart.series, "fullscreen");
    }
    updateRulerPercentage();
}

function saveHorizIfFavorite() {
    if (favorites.includes(currentSymbol)) {
        if (activeHorizPrice !== null) savedHorizPrices[currentSymbol] = activeHorizPrice;
        else delete savedHorizPrices[currentSymbol];
        localStorage.setItem('favoriteHorizPrices', JSON.stringify(savedHorizPrices));
    }
}

function toggleFavorite(symbol) {
    const wasFavorite = favorites.includes(symbol);
    if (wasFavorite) {
        favorites = favorites.filter(s => s !== symbol);
        delete savedHorizPrices[symbol];
        if (alertPrices[symbol] !== undefined) delete alertPrices[symbol];
    } else {
        favorites.push(symbol);
        saveHorizIfFavorite();
    }
    localStorage.setItem('favoriteSymbols', JSON.stringify(favorites));
    populateList(currentSort);

    if (wasFavorite && symbol === currentSymbol) {
        activeHorizPrice = null;
        rulerPrice = null;
        syncHorizLines();
    }
}

function updatePriceLineOnSeries(series, key) {
    if (priceLines[key]) { series.removePriceLine(priceLines[key]); delete priceLines[key]; }
    if (activeHorizPrice == null) return;
    const line = series.createPriceLine({
        price: activeHorizPrice, color: "#FFFF00", lineWidth: 1, lineStyle: LightweightCharts.LineStyle.Solid,
        axisLabelVisible: true, axisLabelColor: "#FFFF00", axisLabelBackgroundColor: "#161a25", title: ""
    });
    // NOTE: Lightweight Charts v4.1.3 has NO built-in draggable price lines
    // (no `draggable`/`onDrag` in PriceLineOptions) — dragging is implemented
    // manually below (attachLineDragHandlers), via pointer events. Do not
    // re-add onDrag here: the library silently ignores it.
    priceLines[key] = line;
}

function updateAlertLineOnSeries(series, key) {
    if (alertLines[key]) { series.removePriceLine(alertLines[key]); delete alertLines[key]; }
    const alertPrice = alertPrices[currentSymbol];
    if (alertPrice == null) return;
    const line = series.createPriceLine({
        price: alertPrice, color: "#FFD700", lineWidth: 1, lineStyle: LightweightCharts.LineStyle.Dashed,
        axisLabelVisible: true, axisLabelColor: "#000000", axisLabelBackgroundColor: "#FFD700",
        title: "Alert"
    });
    // Dragging is implemented manually (attachLineDragHandlers) — see note
    // on the white line: v4.1.3 has no built-in draggable price lines.
    alertLines[key] = line;
}

// ==================== MANUAL PRICE-LINE DRAGGING ====================
// Lightweight Charts v4.1.3 does NOT support draggable price lines, so the
// drag is implemented here with pointer events on the chart container:
//  - pointerdown within ~8px of a line (white sync line or gold alert line)
//    grabs that line; the chart's own pan is disabled for the drag.
//  - pointermove converts the Y back to a price and moves the line on ALL
//    charts at once, in place via line.applyOptions({ price }) — nothing is
//    recreated mid-drag, so the gesture never breaks.
//  - pointerup ends the drag and saves (favourite line / alert + server sync).
// Handlers are attached ONCE per container (chart containers survive chart
// recreations — innerHTML only clears their children), and the current
// series/chart are always looked up fresh, never closed over.
let lineDrag = null; // { kind: 'horiz' | 'alert' | 'ruler', chart, containerEl, pointerId, grabOffsetY }
// After a line drag ends, the chart still fires a "click" at the release
// point. Without this guard that click creates a SECOND line (the yellow
// sync line) right where the gold alert line was dropped, so the user sees
// two lines following each other in parallel. Ignore clicks for a moment
// after any drag ends.
let suppressClickUntil = 0;

function currentSeriesForContainer(containerEl) {
    if (containerEl.id === 'fullscreen-chart') return fullscreenChart ? fullscreenChart.series : null;
    return candleSeries[containerEl.id] || null;
}

function currentChartForContainer(containerEl) {
    if (containerEl.id === 'fullscreen-chart') return fullscreenChart ? fullscreenChart.chart : null;
    return charts[containerEl.id] || null;
}

function lineAtY(series, y, tolerance = 8) {
    const candidates = [];
    if (activeHorizPrice != null) {
        const cy = series.priceToCoordinate(activeHorizPrice);
        if (cy != null) candidates.push({ kind: 'horiz', dist: Math.abs(y - cy) });
    }
    const ap = alertPrices[currentSymbol];
    if (ap != null) {
        const cy = series.priceToCoordinate(ap);
        if (cy != null) candidates.push({ kind: 'alert', dist: Math.abs(y - cy) });
    }
    if (rulerPrice != null) {
        const cy = series.priceToCoordinate(rulerPrice);
        if (cy != null) candidates.push({ kind: 'ruler', dist: Math.abs(y - cy) });
    }
    candidates.sort((x, y2) => x.dist - y2.dist);
    return candidates.length && candidates[0].dist <= tolerance ? candidates[0].kind : null;
}

function moveDraggedLine(kind, price) {
    if (price == null || isNaN(price) || price <= 0) return;
    if (kind === 'horiz') {
        activeHorizPrice = price;
        Object.values(priceLines).forEach(l => { try { l.applyOptions({ price }); } catch (e) {} });
    } else if (kind === 'ruler') {
        rulerPrice = price;
        Object.values(rulerLines).forEach(l => { try { l.applyOptions({ price }); } catch (e) {} });
    } else {
        alertPrices[currentSymbol] = price;
        Object.values(alertLines).forEach(l => { try { l.applyOptions({ price }); } catch (e) {} });
    }
    const inp = document.getElementById("alert-price-input");
    if (kind === 'alert' && inp) inp.value = price.toFixed(symbolPricePrecision);
    const horizInput = document.getElementById("horiz-price");
    if (kind === 'horiz' && horizInput) horizInput.value = price.toFixed(symbolPricePrecision);
    updateRulerPercentage();
}

function endLineDrag(save) {
    if (!lineDrag) return;
    suppressClickUntil = Date.now() + 350;
    const { kind, chart, containerEl } = lineDrag;
    lineDrag = null;
    if (containerEl) containerEl.style.touchAction = '';
    if (chart) {
        try {
            chart.applyOptions({ handleScroll: { pressedMouseMove: true, horzTouchDrag: true, vertTouchDrag: true } });
        } catch (e) {}
    }
    if (!save) return;
    if (kind === 'horiz') {
        saveHorizIfFavorite();
    } else if (kind === 'ruler') {
        // Nothing to save: the ruler is a measuring tool, not an alert.
    } else {
        localStorage.setItem('alertPrices', JSON.stringify(alertPrices));
        alertTriggeredSymbols.delete(currentSymbol);
        scheduleAlertServerSync();
    }
}

function attachLineDragHandlers(containerEl) {
    if (containerEl.dataset.dragWired === '1') return;
    containerEl.dataset.dragWired = '1';
    // Capture phase: if a line is grabbed, stop the event before the chart
    // sees it, so the chart doesn't start panning instead. Plain clicks
    // (not on a line) pass through untouched.
    containerEl.addEventListener('pointerdown', (e) => {
        if (lineDrag) return;
        const series = currentSeriesForContainer(containerEl);
        if (!series) return;
        const rect = containerEl.getBoundingClientRect();
        const pointerY = e.clientY - rect.top;
        // A finger is ~40px wide and a line is 1px: on touch the grab area
        // must be much bigger than the 8px that work with a mouse, or the
        // grab misses and the chart pans instead of the line moving.
        const tolerance = e.pointerType === 'touch' ? 22 : 8;
        const kind = lineAtY(series, pointerY, tolerance);
        if (!kind) return;
        // Trial over: the gold alert line can't be dragged to a new price —
        // that would be a free alert. Show the upgrade instead.
        if (kind === 'alert' && typeof FREE_VERSION !== 'undefined' && FREE_VERSION && !isProUser && freeAlertsUsed >= FREE_ALERT_TRIAL) { showUpgradeModal(true); return; }
        e.preventDefault();
        e.stopPropagation();
        const chart = currentChartForContainer(containerEl);
        // Remember how far the fingertip is from the line, so the line
        // stays where it was grabbed instead of jumping under the finger.
        const grabbedPrice = kind === 'horiz' ? activeHorizPrice : kind === 'ruler' ? rulerPrice : alertPrices[currentSymbol];
        const lineY = series.priceToCoordinate(grabbedPrice);
        const grabOffsetY = lineY != null ? lineY - pointerY : 0;
        lineDrag = { kind, chart, containerEl, pointerId: e.pointerId, grabOffsetY };
        // touch-action: none stops the browser from stealing the gesture
        // as a page scroll / chart pan (that was the "moves badly" bug:
        // the drag got cancelled mid-gesture and the line jumped).
        containerEl.style.touchAction = 'none';
        if (chart) {
            try {
                chart.applyOptions({ handleScroll: { pressedMouseMove: false, horzTouchDrag: false, vertTouchDrag: false } });
            } catch (err) {}
        }
        try { containerEl.setPointerCapture(e.pointerId); } catch (err) {}
        containerEl.style.cursor = 'ns-resize';
    }, true);

    // Hover feedback: show the drag cursor when the pointer is over a line.
    containerEl.addEventListener('pointermove', (e) => {
        if (lineDrag) return;
        const series = currentSeriesForContainer(containerEl);
        if (!series) return;
        const rect = containerEl.getBoundingClientRect();
        containerEl.style.cursor = lineAtY(series, e.clientY - rect.top) ? 'ns-resize' : '';
    });
}

// Global move/up: one pair of listeners serves every chart + fullscreen.
window.addEventListener('pointermove', (e) => {
    if (!lineDrag || e.pointerId !== lineDrag.pointerId) return;
    e.preventDefault();
    const series = currentSeriesForContainer(lineDrag.containerEl);
    if (!series) return;
    const rect = lineDrag.containerEl.getBoundingClientRect();
    // Touch batches several moves into one event: take the freshest sample
    // so the line tracks the finger instead of jumping between old points.
    const evts = (typeof e.getCoalescedEvents === 'function') ? e.getCoalescedEvents() : [e];
    const last = evts.length ? evts[evts.length - 1] : e;
    const price = series.coordinateToPrice(last.clientY - rect.top + (lineDrag.grabOffsetY || 0));
    moveDraggedLine(lineDrag.kind, price);
}, { passive: false });

window.addEventListener('pointerup', (e) => {
    if (!lineDrag || e.pointerId !== lineDrag.pointerId) return;
    const containerEl = lineDrag.containerEl;
    endLineDrag(true);
    if (containerEl) containerEl.style.cursor = '';
});
window.addEventListener('pointercancel', (e) => {
    if (!lineDrag || e.pointerId !== lineDrag.pointerId) return;
    const containerEl = lineDrag.containerEl;
    endLineDrag(false);
    if (containerEl) containerEl.style.cursor = '';
});

function updateRulerLineOnSeries(series, key) {
    if (rulerLines[key]) { series.removePriceLine(rulerLines[key]); delete rulerLines[key]; }
    if (rulerPrice === null) return;
    const line = series.createPriceLine({
        price: rulerPrice, color: "#00FF00", lineWidth: 2, lineStyle: LightweightCharts.LineStyle.Dashed,
        axisLabelVisible: true, axisLabelColor: "#00FF00", axisLabelBackgroundColor: "#161a25", title: "", draggable: false
    });
    rulerLines[key] = line;
}

function toggleRulerMode() {
    rulerMode = !rulerMode;
    document.querySelectorAll('.title-ruler').forEach(el => {
        rulerMode ? el.classList.add('active') : el.classList.remove('active');
    });

    if (!rulerMode) {
        rulerPrice = null;
        Object.keys(rulerLines).forEach(key => {
            if (rulerLines[key]) {
                if (key === "fullscreen" && fullscreenChart) fullscreenChart.series.removePriceLine(rulerLines[key]);
                else if (candleSeries[key]) candleSeries[key].removePriceLine(rulerLines[key]);
            }
            delete rulerLines[key];
        });
    }
    syncHorizLines();
    updateRulerPercentage();
}

function updateRulerPercentage() {
    const text = (rulerMode && rulerPrice !== null && activeHorizPrice !== null) 
        ? `${((rulerPrice - activeHorizPrice) / activeHorizPrice * 100).toFixed(2)}%`.replace(/^-/, '–') : '';
    document.querySelectorAll('.title-pct').forEach(el => el.textContent = text);
}

// ==================== INDICATORS ====================
function createEMA(emaArr, chart, klines, period, color) {
    if (!klines || !klines.length) return;
    const series = chart.addLineSeries({ 
        color, lineWidth: 1.2, priceLineVisible: false, lastValueVisible: false 
    });
    let data = [];
    let lastEma = klines[0].close;
    for (let i = 0; i < klines.length; i++) {
        lastEma = nextEMA(lastEma, klines[i].close, period);
        data.push({ time: klines[i].time, value: lastEma });
    }
    series.setData(data);
    emaArr.push({ series, period, last: lastEma, data });
}

function createBollinger(chart, klines, period, stdDev) {
    const cleanOpts = { priceLineVisible: false, lastValueVisible: false };
    const mid = chart.addLineSeries({ ...cleanOpts, color: BB_COLORS.middle, lineWidth: 1.5 });
    const up  = chart.addLineSeries({ ...cleanOpts, color: BB_COLORS.upper, lineWidth: 1 });
    const low = chart.addLineSeries({ ...cleanOpts, color: BB_COLORS.lower, lineWidth: 1 });

    let midData = [], upData = [], lowData = [];
    for (let i = period - 1; i < klines.length; i++) {
        const slice = klines.slice(i - period + 1, i + 1);
        const closes = slice.map(c => c.close);
        const sma = closes.reduce((a, b) => a + b, 0) / period;
        let variance = 0;
        for (let val of closes) variance += Math.pow(val - sma, 2);
        const dev = Math.sqrt(variance / period) * stdDev;
        const time = klines[i].time;
        midData.push({ time, value: sma });
        upData.push({ time, value: sma + dev });
        lowData.push({ time, value: sma - dev });
    }
    mid.setData(midData); up.setData(upData); low.setData(lowData);
    return { middle: {series: mid, data: midData}, upper: {series: up, data: upData}, lower: {series: low, data: lowData} };
}

// ==================== CHART CREATION ====================
async function createChart(containerId) {
    const container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = "";

    const interval = customIntervals[containerId];
    const label = customLabels[interval] || interval;
    const symbolAtStart = currentSymbol;
    // A single failed request (network hiccup, exchange rate-limit) used to
    // leave this chart on "No data" forever. Retry once after 1.2s, and if
    // it still fails, try again on its own after 6s instead of giving up.
    let klines = [];
    for (let attempt = 0; attempt < 2 && !klines.length; attempt++) {
        if (attempt > 0) await new Promise(r => setTimeout(r, 1200));
        klines = await fetchKlines(currentSymbol, interval, 500);
    }
    // The pair changed while this chart was loading: this result is stale,
    // leave the newer load alone instead of overwriting it.
    if (currentSymbol !== symbolAtStart) return;

    const titleEl = document.getElementById(`title-${containerId.split("-")[1]}`);
    if (titleEl) titleEl.querySelector('.title-text').textContent = klines.length ? `${currentSymbol} - ${label}` : "No data";

    if (!klines.length) {
        setTimeout(() => { if (currentSymbol === symbolAtStart) createChart(containerId); }, 6000);
        return;
    }

    symbolPricePrecision = getPricePrecision(klines.at(-1).close.toString());

    resetAllSeries(containerId);

    const chart = LightweightCharts.createChart(container, {
        layout: { background: { type: 'solid', color: '#0f1117' }, textColor: '#d1d4dc' },
        grid: { horzLines: { color: '#222' }, vertLines: { color: '#222' } },
        crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
        timeScale: { 
            timeVisible: true, 
            tickMarkFormatter: getTimeFormatter(interval),
            rightOffset: 5,
            barSpacing: 15,
            lockVisibleTimeRangeOnResize: true 
        },
        rightPriceScale: { borderColor: '#222' },
        width: container.clientWidth,
        height: container.clientHeight
    });

    const series = chart.addCandlestickSeries({
        priceFormat: { type: "price", precision: symbolPricePrecision, minMove: 10 ** -symbolPricePrecision },
        upColor: '#ffffff', downColor: '#0051D4',
        wickUpColor: '#cccccc', wickDownColor: '#0051D4',
        borderVisible: false, wickVisible: true
    });

    series.setData(klines);
    seriesData[containerId] = klines.map(c => ({...c}));
    lastCandleTime[containerId] = klines.at(-1).time;
    emaSeries[containerId] = [];

    try {
        if (emaEnabled) emaPeriods.forEach((p, i) => createEMA(emaSeries[containerId], chart, klines, p, EMA_COLORS[i]));
        if (bbEnabled && klines.length >= bbPeriod) bbSeries[containerId] = createBollinger(chart, klines, bbPeriod, bbDev);
    } catch (e) { console.error("Indicators failed for", containerId, e); }

    chart.timeScale().setVisibleLogicalRange({
        from: Math.max(0, klines.length - 40),
        to: klines.length + 2
    });

    candleSeries[containerId] = series;
    charts[containerId] = chart;

    updatePriceLineOnSeries(series, containerId);
    updateAlertLineOnSeries(series, containerId);
    if (rulerMode && rulerPrice !== null) updateRulerLineOnSeries(series, containerId);

    chart.subscribeClick(p => {
        if (Date.now() < suppressClickUntil) return;
        if (p?.point) {
            const price = series.coordinateToPrice(p.point.y);
            if (rulerMode) rulerPrice = price;
            else activeHorizPrice = price;
            syncHorizLines();
            if (!rulerMode) saveHorizIfFavorite();
        }
    });

    chart.subscribeDblClick(() => {
        activeHorizPrice = null;
        syncHorizLines();
        saveHorizIfFavorite();
    });

    attachLineDragHandlers(container);
}

// ‹ › arrows (and keyboard Left/Right): move to the previous / next pair
// in the list as currently sorted — e.g. through all the Top Gainers one
// by one, without reopening the menu. Wraps around at the ends.
async function goToPair(offset) {
    if (!pairNavOrder.length) return;
    let i = pairNavOrder.indexOf(currentSymbol);
    if (i < 0) i = 0;
    else i = (i + offset + pairNavOrder.length) % pairNavOrder.length;
    const next = pairNavOrder[i];
    // Fullscreen: stay fullscreen on the SAME timeframe and just swap
    // the pair — e.g. enlarge the 1h chart, then scroll all pairs enlarged.
    if (fullscreenActive && fullscreenContainerId) {
        const containerId = fullscreenContainerId;
        const label = customLabels[customIntervals[containerId]] || customIntervals[containerId];
        // Update the fullscreen title AT ONCE, before the new candles load,
        // so the pair name never lags behind the chart.
        const fsTitleEl = document.getElementById("fullscreen-title");
        if (fsTitleEl) fsTitleEl.querySelector('.title-text').textContent = next + ' - ' + label;
        if (fullscreenChart) fullscreenChart.chart.remove();
        await loadAllCharts(next);
        openFullscreen(containerId, label);
        return;
    }
    loadAllCharts(next);
}

async function loadAllCharts(symbol) {
    // On phones in landscape the pairs list is a drawer: close it once
    // a pair is picked, so the charts are visible again immediately.
    const pairsEl = document.getElementById("pairs");
    const fabEl = document.getElementById("pairs-fab");
    if (pairsEl && pairsEl.classList.contains("open")) {
        pairsEl.classList.remove("open");
        if (fabEl) { fabEl.setAttribute("aria-expanded", "false"); fabEl.textContent = "☰ Coppie"; }
    }
    currentSymbol = symbol.toUpperCase();
    alertTriggeredSymbols.delete(currentSymbol);
    activeHorizPrice = savedHorizPrices[currentSymbol] ?? null;
    rulerPrice = null;

    Object.keys(charts).forEach(id => resetAllSeries(id));

    const promises = Object.keys(customIntervals).map(id => createChart(id));
    await Promise.all(promises);
    syncHorizLines();

    Object.keys(charts).forEach(id => {
        const el = document.getElementById(id);
        if (charts[id] && el) charts[id].resize(el.clientWidth, el.clientHeight);
    });
}

// ==================== FULLSCREEN ====================
function openFullscreen(containerId, tfLabel) {
    const overlay = document.getElementById("fullscreen-overlay");
    const fsDiv = document.getElementById("fullscreen-chart");
    fsDiv.innerHTML = "";

    document.getElementById("fullscreen-title").querySelector('.title-text').textContent = `${currentSymbol} - ${tfLabel}`;

    const newChart = LightweightCharts.createChart(fsDiv, {
        layout: { background: { type: 'solid', color: '#0f1117' }, textColor: '#d1d4dc' },
        grid: { horzLines: { color: '#222' }, vertLines: { color: '#222' } },
        crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
        timeScale: { 
            timeVisible: true, 
            tickMarkFormatter: getTimeFormatter(customIntervals[containerId]),
            rightOffset: 5,
            barSpacing: 15 
        },
        rightPriceScale: { borderColor: '#222', borderVisible: false },
        width: window.innerWidth,
        height: window.innerHeight - 60
    });

    const newSeries = newChart.addCandlestickSeries(candleSeries[containerId].options());
    newSeries.setData(seriesData[containerId] || []);

    if (emaEnabled && emaSeries[containerId]) {
        emaSeries[containerId].forEach((e, i) => {
            const s = newChart.addLineSeries({ 
                color: EMA_COLORS[i], 
                lineWidth: 1.2, 
                priceLineVisible: false, 
                lastValueVisible: false 
            });
            s.setData(e.data);
        });
    }
    if (bbEnabled && bbSeries[containerId]) {
        ['middle','upper','lower'].forEach(key => {
            const s = newChart.addLineSeries({ 
                color: BB_COLORS[key], 
                lineWidth: key==='middle'?1.5:1,
                priceLineVisible: false, 
                lastValueVisible: false 
            });
            s.setData(bbSeries[containerId][key].data);
        });
    }

    updatePriceLineOnSeries(newSeries, "fullscreen");
    updateAlertLineOnSeries(newSeries, "fullscreen");
    if (rulerMode && rulerPrice !== null) updateRulerLineOnSeries(newSeries, "fullscreen");

    newChart.subscribeClick(p => {
        if (Date.now() < suppressClickUntil) return;
        if (p?.point) {
            const price = newSeries.coordinateToPrice(p.point.y);
            if (rulerMode) rulerPrice = price;
            else activeHorizPrice = price;
            syncHorizLines();
            if (!rulerMode) saveHorizIfFavorite();
        }
    });

    newChart.subscribeDblClick(() => {
        activeHorizPrice = null;
        syncHorizLines();
        saveHorizIfFavorite();
    });

    attachLineDragHandlers(fsDiv);

    applyBtcBandColor(btcColorClass);
    overlay.style.display = "block";
    tryLockLandscape();
    fullscreenActive = true;
    fullscreenChart = { chart: newChart, series: newSeries };
    fullscreenContainerId = containerId;
}

function closeFullscreen() {
    unlockOrientation();
    if (fullscreenChart) fullscreenChart.chart.remove();
    document.getElementById("fullscreen-overlay").style.display = "none";
    fullscreenActive = false;
    fullscreenChart = null;
    fullscreenContainerId = null;
    delete rulerLines["fullscreen"];
}

// ==================== FETCH KLINES ====================
async function fetchKlines(symbol, interval, limit = 500) {
    if (currentExchange === "hyperliquid") {
        try {
            return await fetchHyperliquidKlines(symbol, interval, limit);
        } catch (e) {
            console.error("Fetch Hyperliquid klines failed:", e);
            return [];
        }
    }
    let cleanInterval = interval;
    if (currentExchange === "binance") {
        if (interval === "D") cleanInterval = "1d";
        else if (interval === "240") cleanInterval = "4h";
        else if (interval === "60") cleanInterval = "1h";
        else if (!isNaN(parseInt(interval))) cleanInterval = interval + "m";
    }

    const upSymbol = symbol.toUpperCase();
    const baseUrl = currentExchange === "bybit" 
        ? `https://api.bybit.com/v5/market/kline?category=linear&symbol=${upSymbol}&interval=${interval}&limit=${limit}`
        : `https://fapi.binance.com/fapi/v1/klines?symbol=${upSymbol}&interval=${cleanInterval}&limit=${limit}`;

    try {
        const res = await fetch(baseUrl);
        if (!res.ok) return [];
        const data = await res.json();
        let raw = currentExchange === "bybit" ? (data.result?.list || []) : data;

        const formatted = raw.map(c => ({
            time: Number(c[0]) / 1000,
            open: Number(c[1]),
            high: Number(c[2]),
            low: Number(c[3]),
            close: Number(c[4])
        }));

        return currentExchange === "bybit" ? formatted.reverse() : formatted;
    } catch (e) {
        console.error("Klines error", e);
        return [];
    }
}

async function fetchLatestCandle(symbol, interval) {
    const key = `${symbol}_${interval}`;
    const now = Date.now();
    if (lastFetchTimes[key] && now - lastFetchTimes[key] < 1800) return null;
    lastFetchTimes[key] = now;
    const k = await fetchKlines(symbol, interval, 2);
    return k.length ? k[k.length-1] : null;
}

// ==================== FETCH PAIRS (BINANCE FIX + BYBIT) ====================
async function fetchPairs() {
    const listEl = document.getElementById('pairs-list');
    // Show "Loading" only on the very first load, while the list is still
    // empty. Rewriting it on every refresh (every 10s) is what made the
    // whole list flash.
    const firstLoad = !listEl.querySelector('.pair-item');
    if (firstLoad) listEl.innerHTML = "<div class='loading'>Loading active pairs...</div>";
    // If the exchange is unreachable, say so instead of leaving a stale
    // "Loading..." (or the previous exchange's rows) on screen.
    const showPairsError = () => {
        if (!listEl.querySelector('.pair-item')) {
            listEl.innerHTML = "<div class='loading'>Could not load pairs for " + currentExchange + ". Check your connection and try again.</div>";
        }
    };

    try {
        if (currentExchange === "hyperliquid") {
            const res = await fetch("https://api.hyperliquid.xyz/info", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ type: "metaAndAssetCtxs" })
            });
            if (!res.ok) { showPairsError(); return; }
            const [meta, ctxs] = await res.json();
            if (!meta || !Array.isArray(meta.universe) || !Array.isArray(ctxs)) { showPairsError(); return; }
            allPairsData = meta.universe
                .map((u, i) => ({ u, ctx: ctxs[i] || {} }))
                .filter(({ u }) => !u.isDelisted)
                .map(({ u, ctx }) => {
                    const mark = Number(ctx.markPx || ctx.midPx || 0);
                    const prev = Number(ctx.prevDayPx || 0);
                    return {
                        s: u.name + "USDT",
                        lp: mark || 0,
                        pc: prev ? ((mark - prev) / prev) * 100 : 0,
                        v: Number(ctx.dayNtlVlm || 0)
                    };
                })
                .filter(p => Number.isFinite(p.v) && p.v > 0);
            populateList(currentSort);
            return;
        }

        if (currentExchange === "bybit") {
            const res = await fetch("https://api.bybit.com/v5/market/tickers?category=linear");
            if (!res.ok) { showPairsError(); return; }
            const data = await res.json();
            const raw = data.result?.list || [];

            allPairsData = raw
                .filter(p => p.symbol && p.symbol.endsWith("USDT") && parseFloat(p.turnover24h || 0) > 0)
                .map(p => ({
                    s: p.symbol.toUpperCase(),
                    lp: parseFloat(p.lastPrice || 0),
                    pc: parseFloat(p.price24hPcnt || 0) * 100,
                    v: parseFloat(p.turnover24h || 0)
                }));

        } else { // BINANCE - VERSIONE CORRETTA
            // 1. Prendi solo simboli attivi da exchangeInfo
            const infoRes = await fetch("https://fapi.binance.com/fapi/v1/exchangeInfo");
            if (!infoRes.ok) { showPairsError(); return; }
            const info = await infoRes.json();

            const activeSymbols = new Set(
                info.symbols
                    .filter(s => 
                        s.status === "TRADING" && 
                        s.quoteAsset === "USDT" &&
                        s.contractType === "PERPETUAL"
                    )
                    .map(s => s.symbol)
            );

            // 2. Prendi dati prezzo e volume
            const tickerRes = await fetch("https://fapi.binance.com/fapi/v1/ticker/24hr");
            if (!tickerRes.ok) { showPairsError(); return; }
            const tickers = await tickerRes.json();

            allPairsData = tickers
                .filter(t => activeSymbols.has(t.symbol) && parseFloat(t.quoteVolume || 0) > 0)
                .map(t => ({
                    s: t.symbol,
                    lp: parseFloat(t.lastPrice || 0),
                    pc: parseFloat(t.priceChangePercent || 0),
                    v: parseFloat(t.quoteVolume || 0)
                }));
        }

        populateList(currentSort);
    } catch (e) {
        console.error("Fetch pairs error:", e);
        // Keep the old rows visible on a failed refresh — only show the
        // error state if the list is still empty.
        showPairsError();
        setTimeout(fetchPairs, 5000);
    }
}

function populateList(sortType) {
    // Differential update: rows are created ONCE and then updated in place.
    // Rebuilding the whole list with innerHTML on every refresh is what made
    // it flicker, jump and lose the scroll position. Now only price / %
    // text changes on existing rows; rows are added, removed or moved only
    // when the displayed symbol set or order really changes. Scroll position,
    // the active row and favourite stars are preserved.
    const list = document.getElementById('pairs-list');
    if (!list) return;
    if (allPairsData.length === 0) {
        if (!list.querySelector('.pair-item')) {
            list.innerHTML = "<div class='loading'>No pairs loaded</div>";
        }
        return;
    }
    const loadingEl = list.querySelector('.loading');
    if (loadingEl) loadingEl.remove();

    let sorted = [...allPairsData];
    // Live pair search: "P" shows every pair with a P, "PU" only those with
    // PU, and so on — the list filters as you type, favourites first.
    if (pairSearchQuery) sorted = sorted.filter(p => p.s.toUpperCase().includes(pairSearchQuery));
    if (sortType === "volume") sorted.sort((a, b) => b.v - a.v);
    else if (sortType === "gainers") sorted.sort((a, b) => b.pc - a.pc);
    else if (sortType === "losers") sorted.sort((a, b) => a.pc - b.pc);

    const favs = sorted.filter(p => favorites.includes(p.s));
    const others = sorted.filter(p => !favorites.includes(p.s));
    const final = [...favs, ...others.slice(0, 100)];
    if (final.length === 0 && pairSearchQuery) {
        list.innerHTML = "<div class='loading'>Nessuna coppia per \u201c" + pairSearchQuery + "\u201d</div>";
        pairNavOrder = [];
        return;
    }
    pairNavOrder = final.map(p => p.s);

    const existing = new Map();
    list.querySelectorAll('.pair-item').forEach(row => {
        if (row.dataset.symbol) existing.set(row.dataset.symbol, row);
    });

    const scrollTop = list.scrollTop;
    const wanted = new Set(final.map(p => p.s));

    existing.forEach((row, symbol) => {
        if (!wanted.has(symbol)) { row.remove(); existing.delete(symbol); }
    });

    final.forEach(p => {
        const isFav = favorites.includes(p.s);
        const change = parseFloat(p.pc || 0).toFixed(2);
        const color = change >= 0 ? "#00ff85" : "#ff3b3b";
        const display = getDisplaySymbol(p.s);
        const priceText = formatPrice(p.lp);
        const pctText = (change >= 0 ? '+' : '') + change + '%';

        let row = existing.get(p.s);
        if (!row) {
            row = document.createElement("div");
            row.className = "pair-item";
            row.dataset.symbol = p.s;
            row.innerHTML = `
                <div style="display:flex;flex-direction:column;">
                    <span class="pair-name" style="font-weight:bold;color:white;font-size:15px;"></span>
                    <span class="pair-price" style="color:#aaa;font-size:13px;"></span>
                </div>
                <div style="display:flex;align-items:center;gap:12px;">
                    <span class="pair-pct" style="font-weight:bold;font-size:14px;"></span>
                    <span class="star-icon"></span>
                </div>`;
            row.querySelector('.star-icon').addEventListener('click', (e) => {
                e.stopPropagation();
                toggleFavorite(p.s);
            });
            row.addEventListener('click', () => loadAllCharts(p.s));
            existing.set(p.s, row);
        }
        const nameEl = row.querySelector('.pair-name');
        const priceEl = row.querySelector('.pair-price');
        const pctEl = row.querySelector('.pair-pct');
        const starEl = row.querySelector('.star-icon');
        if (nameEl.textContent !== display) nameEl.textContent = display;
        if (priceEl.textContent !== priceText) priceEl.textContent = priceText;
        if (pctEl.textContent !== pctText) pctEl.textContent = pctText;
        if (pctEl.style.color !== color) pctEl.style.color = color;
        if (starEl.textContent !== (isFav ? '★' : '☆')) starEl.textContent = isFav ? '★' : '☆';
        starEl.classList.toggle('active', isFav);
        row.classList.toggle('active', p.s === currentSymbol);
        list.appendChild(row); // moves the row into place only if the order changed
    });

    list.scrollTop = scrollTop;
}

// ==================== ALERT SETUP ====================
// Current market price: last close of the 5m chart, falling back to any
// other timeframe. Never 0 — a 0 price would put the alert line off-chart
// and invisible.
function currentPrice() {
    for (const id of ["chart-5m", "chart-30m", "chart-4h", "chart-1d"]) {
        const c = seriesData[id]?.at(-1)?.close;
        if (c != null && Number.isFinite(c) && c > 0) return c;
    }
    return null;
}

// Round a price to a "nice" nearby level: BTC 48543 -> 48500, ETH 3207 -> 3210,
// SOL 213.4 -> 213, a 0.32 coin -> 0.32. The alert is a FIXED level: it is
// set once near the current price and never follows the live price.
function roundNicePrice(price) {
    if (price == null || !Number.isFinite(price) || price <= 0) return null;
    const step = price >= 10000 ? 100 : price >= 1000 ? 10 : price >= 100 ? 1
        : price >= 10 ? 0.1 : price >= 1 ? 0.01 : price >= 0.1 ? 0.001 : 0.0001;
    return Math.round(price / step) * step;
}

function upgradeHref(base) {
    const ref = encodeURIComponent(personalTGChatID || deviceId || "");
    return base + (base.includes("?") ? "&" : "?") + "client_reference_id=" + ref;
}

function showUpgradeModal(trialOver) {
    const linkM = document.getElementById('upgrade-link-monthly');
    if (linkM) linkM.href = upgradeHref(UPGRADE_URL_MONTHLY);
    const linkY = document.getElementById('upgrade-link-yearly');
    if (linkY) linkY.href = upgradeHref(UPGRADE_URL_YEARLY);
    const title = document.getElementById('upgrade-title');
    if (title) title.textContent = trialOver ? "You've used your 5 free alerts" : "Telegram Alerts — Pro";
    const sub = document.getElementById('upgrade-sub');
    if (sub) sub.textContent = trialOver ? "Upgrade to Pro to keep getting Telegram price alerts." : "Telegram price alerts are SRAZU's Pro feature.";
    const modal = document.getElementById('upgrade-modal');
    if (modal) { modal.style.display = "flex"; }
}

// The server is the authority on the trial: it records who used the
// free alerts (by Telegram chat ID, else device ID), so clearing the
// app's data cannot reset the trial. Sync the local count from it.
async function syncTrialStatus() {
    try {
        const q = new URLSearchParams({ chatId: personalTGChatID || "", device_id: deviceId || "" });
        const r = await fetch(`${SERVER_URL}/trial_status?${q}`);
        if (!r.ok) return;
        const d = await r.json();
        if (typeof d.trial_used === 'number') {
            freeAlertsUsed = Math.max(freeAlertsUsed, d.trial_used);
            localStorage.setItem('freeAlertsUsed', String(freeAlertsUsed));
        }
        if (typeof d.is_pro === 'boolean') {
            isProUser = d.is_pro;
            localStorage.setItem('isProUser', isProUser ? '1' : '0');
        }
    } catch (e) { /* server offline: the local count stands */ }
}

function openAlertSetup() {
    syncTrialStatus();
    if (typeof FREE_VERSION !== 'undefined' && FREE_VERSION && !isProUser && freeAlertsUsed >= FREE_ALERT_TRIAL) { showUpgradeModal(true); return; }
    const panel = document.getElementById('alert-setup');
    const input = document.getElementById('alert-price-input');
    panel.style.display = "block";
    // New users must see, before setting anything, that no alert can
    // arrive without a Telegram bot configured in Settings.
    const botWarn = document.getElementById('alert-bot-warning');
    if (botWarn) botWarn.style.display = botConfigured() ? "none" : "block";
    const trialNote = document.getElementById('trial-note');
    if (trialNote) {
        if (typeof FREE_VERSION !== 'undefined' && FREE_VERSION) {
            trialNote.style.display = "block";
            trialNote.textContent = isProUser
                ? "Pro active — unlimited alerts."
                : `Free trial: ${trialAlertsLeft()} of ${FREE_ALERT_TRIAL} free alerts left.`;
        } else trialNote.style.display = "none";
    }
    // The alert NEVER starts from the sync line: that price can be far away
    // and off-chart. It starts from the current price, rounded to a nice
    // nearby level, and stays fixed there until the user drags it.
    const start = roundNicePrice(currentPrice());
    input.value = start != null ? start.toFixed(symbolPricePrecision) : "";
    input.placeholder = "Empty = current price (rounded)";
}

document.getElementById('set-local-alert').onclick = () => {
    if (!botConfigured()) {
        // Never save an alert that cannot arrive: show the warning and
        // send the user to Settings, where the status says "Bot not set up".
        const w = document.getElementById('alert-bot-warning');
        if (w) w.style.display = "block";
        document.getElementById('alert-setup').style.display = "none";
        document.getElementById('settings-modal').style.display = "block";
        updateBotStatus();
        return;
    }
    // Empty input = current price, so the gold alert line always starts
    // visible in the middle of the chart instead of doing nothing (or
    // landing at price 0, off-chart and invisible).
    let val = parseFloat(document.getElementById('alert-price-input').value);
    if (isNaN(val)) val = roundNicePrice(currentPrice());
    if (val != null && val > 0) {
        document.getElementById('alert-price-input').value = val.toFixed(symbolPricePrecision);
        alertPrices[currentSymbol] = val;
        localStorage.setItem('alertPrices', JSON.stringify(alertPrices));
        if (typeof FREE_VERSION !== 'undefined' && FREE_VERSION) {
            freeAlertsUsed++;
            localStorage.setItem('freeAlertsUsed', String(freeAlertsUsed));
        }
        alertTriggeredSymbols.delete(currentSymbol);
        syncHorizLines();
        document.getElementById('alert-setup').style.display = "none";

        fetch(`${SERVER_URL}/set_alert`, {
            method: 'POST',
            headers: {'Content-Type':'application/json'},
            // FIX 2026-12-22: see above - server reads alert_price/sync_price.
            body: JSON.stringify({device_id:deviceId, exchange:currentExchange, symbol:currentSymbol, price:val, alert_price:val, sync_price: activeHorizPrice ?? val, token:personalTGToken, chatId:personalTGChatID, pro: isProBuild(), trial_use: true})
        }).then(async r => {
            if (r.status === 403) {
                // The server says the trial is used up (e.g. the count was
                // reset locally but the server remembers this Telegram user).
                freeAlertsUsed = FREE_ALERT_TRIAL;
                localStorage.setItem('freeAlertsUsed', String(freeAlertsUsed));
                showUpgradeModal(true);
            } else if (!r.ok) console.error("set_alert rejected:", r.status);
        }).catch(() => console.log("Server offline - alert locale salvato"));
    }
};

// ==================== UPDATE LIVE ====================
async function updateLive() {
    for (const id in customIntervals) {
        const chart = charts[id];
        const series = candleSeries[id];
        if (!chart || !series) continue;

        const currentRange = chart.timeScale().getVisibleLogicalRange();
        const latest = await fetchLatestCandle(currentSymbol, customIntervals[id]);
        if (!latest) continue;

        series.update(latest);

        if (!seriesData[id]) seriesData[id] = [];
        const idx = seriesData[id].findIndex(c => c.time === latest.time);
        if (idx >= 0) seriesData[id][idx] = {...latest};
        else seriesData[id].push(latest);

        if (latest.time > (lastCandleTime[id] || 0)) {
            lastCandleTime[id] = latest.time;

            if (emaEnabled && emaSeries[id]) {
                emaSeries[id].forEach(e => {
                    e.last = nextEMA(e.last, latest.close, e.period);
                    e.series.update({ time: latest.time, value: e.last });
                });
            }

            if (bbEnabled && bbSeries[id] && seriesData[id].length >= bbPeriod) {
                const slice = seriesData[id].slice(-bbPeriod);
                const closes = slice.map(c => c.close);
                const sma = closes.reduce((a,b)=>a+b,0)/bbPeriod;
                let variance = 0;
                for (let val of closes) variance += Math.pow(val-sma,2);
                const dev = Math.sqrt(variance/bbPeriod) * bbDev;
                bbSeries[id].middle.series.update({time:latest.time,value:sma});
                bbSeries[id].upper.series.update({time:latest.time,value:sma+dev});
                bbSeries[id].lower.series.update({time:latest.time,value:sma-dev});
            }

            const isUserAtRightEdge = currentRange && Math.abs(currentRange.to - seriesData[id].length) < 3;
            if (isUserAtRightEdge) chart.timeScale().scrollToRealTime();
        }
    }

    if (fullscreenActive && fullscreenChart && fullscreenContainerId) {
        const latest = seriesData[fullscreenContainerId]?.at(-1);
        if (latest) fullscreenChart.series.update(latest);
    }

    // Alert check on the 5m chart. The Telegram message itself is sent by the
    // Render server (set_alert); while the app is open you ALSO get a desktop
    // notification here as a fallback — never a second Telegram message.
    if (alertPrices[currentSymbol] && candleSeries["chart-5m"] && !alertTriggeredSymbols.has(currentSymbol)) {
        const data = candleSeries["chart-5m"].data();
        if (data.length >= 2) {
            const prev = data[data.length - 2];
            const last = data[data.length - 1];
            const alertPrice = alertPrices[currentSymbol];
            const crossedUp = prev.close < alertPrice && last.close >= alertPrice;
            const crossedDown = prev.close > alertPrice && last.close <= alertPrice;
            if (crossedUp || crossedDown) {
                alertTriggeredSymbols.add(currentSymbol);
                syncHorizLines(); // hides the gold line once triggered
                if (Notification.permission === "granted") {
                    new Notification("Price Alert!", {
                        body: `${currentSymbol} crossed ${alertPrice}\nCurrent price: ${last.close.toFixed(symbolPricePrecision)}`
                    });
                }
            }
        }
    }

    const btc = await fetchLatestCandle("BTCUSDT", "30");
    if (btc) {
        const cls = btc.close > btc.open ? "green" : (btc.close < btc.open ? "red" : "neutral");
        applyBtcBandColor(cls);
    }
};

// ==================== EVENT LISTENERS ====================
document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('exchange-select').addEventListener('change', async e => {
        currentExchange = e.target.value;
        localStorage.setItem('currentExchange', currentExchange);
        const oldSymbol = currentSymbol;
        allPairsData = [];
        await fetchPairs();
        if (allPairsData.length === 0) {
            // Exchange unreachable (no pairs at all): don't leave the previous
            // exchange's rows and titles on screen — say so clearly.
            document.getElementById('pairs-list').innerHTML =
                "<div class='loading'>Could not load pairs for " + currentExchange + ". Check your connection and try again.</div>";
            document.querySelectorAll('.chart-title .title-text').forEach(el => el.textContent = "No data");
        } else if (allPairsData.some(p => p.s === oldSymbol)) await loadAllCharts(oldSymbol);
        else if (allPairsData.some(p => p.s === "BTCUSDT")) await loadAllCharts("BTCUSDT");
        else if (allPairsData.length > 0) await loadAllCharts(allPairsData[0].s);
    });

    document.getElementById('sort-select').addEventListener('change', e => {
        currentSort = e.target.value;
        populateList(currentSort);
    });

    // Live pair search: the 🔍 button opens the field, typing filters the
    // list as you go (P -> all pairs with P, PU -> only PU...), Enter opens
    // the first match, Esc closes and restores the full list.
    const searchBtn = document.getElementById('pairs-search-btn');
    const searchRow = document.getElementById('pairs-search-row');
    const searchInput = document.getElementById('pairs-search-input');
    const closePairSearch = () => {
        pairSearchQuery = "";
        if (searchInput) searchInput.value = "";
        if (searchRow) searchRow.style.display = "none";
        populateList(currentSort);
    };
    if (searchBtn && searchRow && searchInput) {
        searchBtn.onclick = () => {
            const open = searchRow.style.display !== "block";
            searchRow.style.display = open ? "block" : "none";
            if (open) searchInput.focus();
            else closePairSearch();
        };
        searchInput.addEventListener('input', () => {
            pairSearchQuery = searchInput.value.trim().toUpperCase();
            populateList(currentSort);
        });
        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && pairNavOrder.length) {
                const first = pairNavOrder[0];
                closePairSearch();
                loadAllCharts(first);
            } else if (e.key === 'Escape') {
                closePairSearch();
            }
        });
    }

    const settingsModal = document.getElementById('settings-modal');
    const infoModal = document.getElementById('info-modal');
    document.getElementById('settings-btn').onclick = () => settingsModal.style.display = "block";
    document.getElementById('info-btn').onclick = () => infoModal.style.display = "block";

    document.querySelectorAll('.close').forEach(b => b.onclick = () => {
        settingsModal.style.display = "none";
        infoModal.style.display = "none";
    });

    window.onclick = e => {
        if (e.target === settingsModal) settingsModal.style.display = "none";
        if (e.target === infoModal) infoModal.style.display = "none";
    };

    document.getElementById('toggle-ema').onclick = function() {
        emaEnabled = !emaEnabled;
        this.textContent = emaEnabled ? "EMA: On" : "EMA: Off";
        this.classList.toggle("active", emaEnabled);
        document.getElementById("ema-periods-section").style.display = emaEnabled ? "block" : "none";
    };

    document.getElementById('toggle-bb').onclick = function() {
        bbEnabled = !bbEnabled;
        this.textContent = bbEnabled ? "Bollinger Bands: On" : "Bollinger Bands: Off";
        this.classList.toggle("active", bbEnabled);
        document.getElementById("bb-periods-section").style.display = bbEnabled ? "block" : "none";
    };

    document.getElementById('apply-settings').onclick = async () => {
        emaPeriods = [
            parseInt(document.getElementById('ema1').value)||5,
            parseInt(document.getElementById('ema2').value)||10,
            parseInt(document.getElementById('ema3').value)||60,
            parseInt(document.getElementById('ema4').value)||223
        ];
        bbPeriod = parseInt(document.getElementById('bb-period').value)||20;
        bbDev = parseFloat(document.getElementById('bb-dev').value)||2;

        customIntervals = {
            "chart-5m": document.getElementById('tf-chart-5m').value,
            "chart-30m": document.getElementById('tf-chart-30m').value,
            "chart-4h": document.getElementById('tf-chart-4h').value,
            "chart-1d": document.getElementById('tf-chart-1d').value
        };

        const horizInput = document.getElementById('horiz-price');
        const horizVal = horizInput ? horizInput.value : "";
        personalTGToken = document.getElementById('personal-tg-token').value.trim();
        personalTGChatID = document.getElementById('personal-tg-chatid').value.trim();

        localStorage.setItem('customIntervals', JSON.stringify(customIntervals));
        localStorage.setItem('personalTGToken', personalTGToken);
        localStorage.setItem('personalTGChatID', personalTGChatID);
        updateBotStatus();

        settingsModal.style.display = "none";
        await loadAllCharts(currentSymbol);
        // Apply a typed horizontal-line price (loadAllCharts restores the
        // saved line for favourites, so the typed value goes after it).
        if (horizVal === "" || isNaN(Number(horizVal))) {
            if (horizVal === "") { activeHorizPrice = null; syncHorizLines(); saveHorizIfFavorite(); }
        } else {
            activeHorizPrice = Number(horizVal);
            syncHorizLines();
            saveHorizIfFavorite();
        }
    };

    document.getElementById('open-botfather-btn').onclick = () => window.open('https://t.me/BotFather', '_blank');
    document.getElementById('close-alert-setup').onclick = () => document.getElementById('alert-setup').style.display = "none";
    const closeUpgrade = document.getElementById('close-upgrade');
    if (closeUpgrade) closeUpgrade.onclick = () => document.getElementById('upgrade-modal').style.display = "none";
    const upgradeModal = document.getElementById('upgrade-modal');
    if (upgradeModal) upgradeModal.onclick = (e) => { if (e.target === upgradeModal) upgradeModal.style.display = "none"; };

    document.getElementById('open-in-exchange').onclick = () => {
        window.open(exchangeTradeLink(currentSymbol), '_blank');
    };

    document.getElementById('remove-alert').onclick = () => {
        // Removes the alert locally. Note: an alert already registered on the
        // server cannot be deleted from here — set a new alert to replace it.
        delete alertPrices[currentSymbol];
        localStorage.setItem('alertPrices', JSON.stringify(alertPrices));
        alertTriggeredSymbols.delete(currentSymbol);
        syncHorizLines();
        document.getElementById('alert-setup').style.display = "none";
    };

    document.querySelectorAll('.title-trade').forEach(el => {
        el.onclick = () => window.open(exchangeTradeLink(currentSymbol), '_blank');
    });

    document.getElementById('test-telegram').onclick = async () => {
        if (typeof FREE_VERSION !== 'undefined' && FREE_VERSION && !isProUser && freeAlertsUsed >= FREE_ALERT_TRIAL) { showUpgradeModal(true); return; }
        const statusEl = document.getElementById('tg-status');
        personalTGToken = document.getElementById('personal-tg-token').value.trim();
        personalTGChatID = document.getElementById('personal-tg-chatid').value.trim();
        localStorage.setItem('personalTGToken', personalTGToken);
        localStorage.setItem('personalTGChatID', personalTGChatID);
        updateBotStatus();
        if (statusEl) statusEl.textContent = "Status: sending test message...";
        const result = await sendTelegramTestMessage();
        if (statusEl) {
            statusEl.textContent = result.ok
                ? "Status: test message sent! Check Telegram."
                : "Status: test failed — " + result.error + " Check the token and Chat ID.";
        }
    };

    const rotateDismiss = document.getElementById("rotate-dismiss");
    if (rotateDismiss) {
        rotateDismiss.onclick = () => {
            const hint = document.getElementById("rotate-hint");
            if (hint) hint.style.display = "none";
        };
    }
    tryLockLandscape();

    const pairsFab = document.getElementById("pairs-fab");
    if (pairsFab) {
        pairsFab.onclick = () => {
            const pairs = document.getElementById("pairs");
            const open = pairs.classList.toggle("open");
            pairsFab.setAttribute("aria-expanded", String(open));
            pairsFab.textContent = open ? "✕ Chiudi" : "☰ Coppie";
        };
    }

    document.querySelectorAll(".title-nav").forEach(el => {
        el.onclick = (e) => { e.stopPropagation(); goToPair(Number(el.dataset.dir)); };
    });
    document.addEventListener("keydown", (e) => {
        const tag = (e.target && e.target.tagName) || "";
        if (tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA") return;
        if (e.key === "ArrowLeft") goToPair(-1);
        else if (e.key === "ArrowRight") goToPair(1);
    });

    const pairsToggle = document.getElementById("pairs-toggle");
    if (pairsToggle) {
        pairsToggle.onclick = () => {
            const pairs = document.getElementById("pairs");
            const collapsed = pairs.classList.toggle("collapsed");
            pairsToggle.textContent = collapsed ? "Pairs ▸" : "Pairs ▾";
            pairsToggle.setAttribute("aria-expanded", String(!collapsed));
        };
    }

    document.getElementById('close-fullscreen').addEventListener('click', closeFullscreen);

    document.querySelectorAll('.title-bell').forEach(el => el.onclick = openAlertSetup);
    document.querySelectorAll('.title-ruler').forEach(el => el.onclick = toggleRulerMode);
    document.querySelectorAll('.title-fullscreen').forEach(el => {
        el.onclick = () => {
            const container = el.closest('.chart-wrapper').querySelector('.chart-container').id;
            const label = customLabels[customIntervals[container]] || customIntervals[container];
            openFullscreen(container, label);
        };
    });
});

// ==================== RESIZE ====================
window.addEventListener('resize', () => {
    setRealViewportHeight();
    Object.keys(charts).forEach(id => {
        const container = document.getElementById(id);
        if (charts[id] && container) charts[id].resize(container.clientWidth, container.clientHeight);
    });
    if (fullscreenActive && fullscreenChart) {
        fullscreenChart.chart.resize(window.innerWidth, window.innerHeight - 60);
    }
});

window.addEventListener('orientationchange', () => setTimeout(() => window.dispatchEvent(new Event('resize')), 300));

// ==================== ONLOAD ====================
window.onload = async () => {
    setRealViewportHeight();

    favorites = JSON.parse(localStorage.getItem('favoriteSymbols') || '[]');
    savedHorizPrices = JSON.parse(localStorage.getItem('favoriteHorizPrices') || '{}');
    alertPrices = JSON.parse(localStorage.getItem('alertPrices') || '{}');

    const savedInt = localStorage.getItem('customIntervals');
    if (savedInt) customIntervals = JSON.parse(savedInt);

    currentExchange = localStorage.getItem('currentExchange') || "bybit";
    document.getElementById("exchange-select").value = currentExchange;

    const tgTokenEl = document.getElementById('personal-tg-token');
    const tgChatEl = document.getElementById('personal-tg-chatid');
    if (tgTokenEl) tgTokenEl.value = personalTGToken;
    if (tgChatEl) tgChatEl.value = personalTGChatID;
    if (tgTokenEl) tgTokenEl.addEventListener('input', updateBotStatus);
    if (tgChatEl) tgChatEl.addEventListener('input', updateBotStatus);
    updateBotStatus();
    const botSettingsBtn = document.getElementById('alert-bot-settings');
    if (botSettingsBtn) botSettingsBtn.onclick = () => {
        document.getElementById('alert-setup').style.display = "none";
        document.getElementById('settings-modal').style.display = "block";
        updateBotStatus();
    };

    await loadAllCharts(currentSymbol);
    await fetchPairs();
    syncTrialStatus();

    tryLockLandscape();
    if (typeof Notification !== "undefined" && Notification.permission === "default") {
        Notification.requestPermission().catch(() => {});
    }

    setInterval(updateLive, 2000);
    setInterval(fetchPairs, 10000);
};

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => navigator.serviceWorker.register('sw.js'));
}
