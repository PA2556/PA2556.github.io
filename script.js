/* =============================================================================
   SAPT Analytics — script.js
   Semi-Automatic Precision Titrator · Full SPA logic
   ============================================================================= */

'use strict';

/* =============================================================================
   1. CONSTANTS AND CONFIG
   ============================================================================= */

const PKA_ACETIC  = 4.75;   // pKa of acetic acid (weak acid default)
const PKB_AMMONIA = 4.74;   // pKb of ammonia (weak base default)
const KW          = 1e-14;  // water autoionization constant at 25°C

const DEMO_RUNS = [
  { trial: 'Iteration 3', acid: 'HCl (0.1 M)', base: 'NaOH (0.1 M)', equivVol: '42.0', finalPH: '7.02', error: '16.0', status: 'Undershoot' },
  { trial: 'Iteration 4', acid: 'HCl (0.1 M)', base: 'NaOH (0.1 M)', equivVol: '55.0', finalPH: '7.14', error: '10.0', status: 'Overshoot' },
  { trial: 'Iteration 5', acid: 'HCl (0.1 M)', base: 'NaOH (0.1 M)', equivVol: '53.0', finalPH: '7.05', error: '6.0',  status: 'Near-target' },
  { trial: 'Iteration 7', acid: 'HCl (0.1 M)', base: 'NaOH (0.1 M)', equivVol: '50.0', finalPH: '7.00', error: '0.0',  status: 'Perfect' },
];

const ITERATION_DATA = {
  labels:  ['Iter 3', 'Iter 4', 'Iter 5', 'Iter 7'],
  volumes: [42, 55, 53, 50],
  errors:  [16, 10, 6, 0],
};

const SAPT_COST_BREAKDOWN = [
  { item: 'ELEGOO UNO R3 Board ATmega328P with USB Cable',                quantity: 1, cost: 14.99, category: 'Control System'        },
  { item: 'Peristaltic Liquid Pump with Silicone Tubing - 12V DC Power',  quantity: 1, cost: 24.95, category: 'Fluid Delivery'         },
  { item: 'L298N Motor Driver Board',                                      quantity: 1, cost:  9.83, category: 'Motor Control'          },
  { item: 'KY-040 Rotary Encoder Module with Knob Cap',                   quantity: 1, cost:  2.99, category: 'User Controls'          },
  { item: 'Teyleten pH Value Data Detection and Acquisition Sensor Module',quantity: 1, cost: 23.99, category: 'Sensing'                },
  { item: 'Breadboard Jumper Wires Male to Male 100-Pack',                 quantity: 1, cost:  9.99, category: 'Wiring'                 },
  { item: 'Smraza Double-Sided PCB Board Kit with Header Connectors',      quantity: 1, cost: 13.99, category: 'Prototype Assembly'     },
  { item: 'Seasider 12V 2600mAh Rechargeable Li-ion Battery Pack',         quantity: 1, cost: 20.99, category: 'Power'                  },
  { item: '20W Adjustable DC-DC Buck Converter with Digital Display',      quantity: 1, cost:  4.90, category: 'Power Regulation'       },
  { item: 'Würth Elektronik Rocker Switch',                                quantity: 1, cost:  5.42, category: 'User Controls'          },
  { item: 'HiLetgo ESP-WROOM-32 ESP32 Development Board',                  quantity: 1, cost:  9.99, category: 'Bluetooth Connectivity' },
];

const SAPT_TOTAL_PROTOTYPE_COST = 142.03;

/* =============================================================================
   2. STATE MANAGEMENT
   ============================================================================= */

const state = {
  theme:         'dark',
  activeSection: 'dashboard',

  titration: {
    running:       false,
    paused:        false,
    complete:      false,
    timer:         null,
    completeTimer: null,
    mode:          'sa-sb',
    analyteConc:   0.1,
    titrantConc:   0.1,
    analyteVol:    50,    // mL
    targetPH:      7.0,
    flowRate:      5,     // mL/min
    samplingInterval: 2,  // seconds
    currentVolume: 0,
    currentPH:     null,
    equivVolume:   50,    // mL (computed)
    pumpState:     'IDLE',
    pumpDirection: 'FWD',
    stableCount:   0,
    data:          [],    // {time, volume, pH, pumpDirection, pumpState}
  },

  calibration: null,
  analysisData: [],     // shared with live titration output
};

/* SAPT connection state — uses navigator.onLine; no Bluetooth, no device scanning
   connectionState: 'offline' | 'checking' | 'connected'                          */
const SAPTNetwork = {
  connectionState: 'offline',
  isOnline()    { return typeof navigator !== 'undefined' && navigator.onLine; },
  isConnected() { return this.connectionState === 'connected'; },
};

let bgAnimFrame = null; // background canvas rAF handle

/* =============================================================================
   3. NAVIGATION / SECTION SWITCHING
   ============================================================================= */

function navigate(sectionId) {
  // Hide all sections
  document.querySelectorAll('.section').forEach(s => s.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

  // Show target
  const section = document.getElementById('section-' + sectionId);
  if (section) section.classList.add('active');

  const navLink = document.querySelector(`.nav-item[data-section="${sectionId}"]`);
  if (navLink) navLink.classList.add('active');

  state.activeSection = sectionId;

  // Close mobile sidebar
  closeSidebar();

  // Lazy-initialize section charts
  if (sectionId === 'live-titration')    initLiveChart();
  if (sectionId === 'data-analysis')     initAnalysisCharts();
  if (sectionId === 'calibration')       initCalibrationChart();
  if (sectionId === 'testing-iterations') initIterationChart();
  if (sectionId === 'project-overview')  initProjectOverview();
}

function openSidebar() {
  const sidebar = document.getElementById('sidebar');
  sidebar.classList.add('sidebar-animate', 'open');
  document.getElementById('sidebarOverlay').classList.add('visible');
  document.getElementById('hamburgerBtn').classList.add('open');
}

function closeSidebar() {
  const sidebar = document.getElementById('sidebar');
  sidebar.classList.add('sidebar-animate');
  sidebar.classList.remove('open');
  document.getElementById('sidebarOverlay').classList.remove('visible');
  document.getElementById('hamburgerBtn').classList.remove('open');
  sidebar.addEventListener('transitionend', () => sidebar.classList.remove('sidebar-animate'), { once: true });
}

/* =============================================================================
   4. DASHBOARD FUNCTIONS
   ============================================================================= */

function seedRecentRuns() {
  const tbody = document.getElementById('recentRunsTbody');
  if (!tbody) return;

  tbody.innerHTML = DEMO_RUNS.map(run => {
    const errNum = parseFloat(run.error);
    const errClass = errNum === 0 ? 'pill-green' : errNum <= 6 ? 'pill-amber' : 'pill-red';
    const statClass = run.status === 'Perfect' ? 'pill-green' : run.status === 'Undershoot' ? 'pill-red' : 'pill-amber';
    return `<tr>
      <td><strong>${run.trial}</strong></td>
      <td>${run.acid} / ${run.base}</td>
      <td><strong>${run.equivVol} mL</strong></td>
      <td>${run.finalPH}</td>
      <td><span class="pill ${errClass}">${run.error}%</span></td>
      <td><span class="pill ${statClass}">${run.status}</span></td>
    </tr>`;
  }).join('');
}

function initDashChart() {
  const ctx = document.getElementById('dashChart');
  if (!ctx) return;

  // Generate S-curve demo data for Iter 7
  const pts = generateTheoreticalCurve('sa-sb', 0.1, 0.1, 50, 0, 70, 120);
  const labels = pts.map(p => p.v.toFixed(1));
  const data   = pts.map(p => p.pH);

  if (window._dashChart) window._dashChart.destroy();
  window._dashChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        label: 'pH',
        data,
        borderColor: '#d946ef',
        backgroundColor: 'rgba(217,70,239,0.08)',
        borderWidth: 2,
        pointRadius: 0,
        tension: 0.4,
        fill: true,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 600 },
      plugins: {
        legend: { display: false },
        tooltip: { mode: 'index', intersect: false },
      },
      scales: {
        x: {
          grid: { color: 'rgba(255,255,255,0.05)' },
          ticks: {
            color: '#64748b', maxTicksLimit: 7,
            callback: (val, i) => i % 20 === 0 ? labels[i] : '',
          },
          title: { display: true, text: 'Volume (mL)', color: '#64748b', font: { size: 10 } },
        },
        y: {
          grid: { color: 'rgba(255,255,255,0.05)' },
          ticks: { color: '#64748b' },
          min: 0, max: 14,
          title: { display: true, text: 'pH', color: '#64748b', font: { size: 10 } },
        }
      }
    }
  });

  // ResizeObserver — redraws chart correctly when the container changes size
  if (window.ResizeObserver && !window._dashChartRO) {
    const wrap = document.getElementById('dashChartWrap');
    if (wrap) {
      let _roRaf;
      window._dashChartRO = new ResizeObserver(() => {
        cancelAnimationFrame(_roRaf);
        _roRaf = requestAnimationFrame(() => {
          if (window._dashChart) window._dashChart.resize();
        });
      });
      window._dashChartRO.observe(wrap);
    }
  }
}

function loadSampleTrial() {
  // Load iter-7 data into analysisData and analysis section
  const pts = generateTheoreticalCurve('sa-sb', 0.1, 0.1, 50, 0, 80, 200);
  state.analysisData = pts.map((p, i) => ({
    time: `00:${String(Math.floor(i * 2 / 60)).padStart(2,'0')}:${String((i * 2) % 60).padStart(2,'0')}`,
    volume: p.v.toFixed(2),
    pH: p.pH.toFixed(3),
    pumpDirection: p.v <= 50 ? 'FWD' : 'REV',
    pumpState: p.v <= 50 ? 'RUNNING' : 'STOPPED',
  }));

  // Update state with iteration 7 config
  state.titration.mode         = 'sa-sb';
  state.titration.analyteConc  = 0.1;
  state.titration.titrantConc  = 0.1;
  state.titration.analyteVol   = 50;
  state.titration.equivVolume  = 50;

  updateAnalysisResults();
  showToast('Sample trial (Iter-7) loaded into Data Analysis.', 'success');
}

/* =============================================================================
   5. TITRATION SIMULATION ENGINE
   ============================================================================= */

/**
 * Compute pH at a given volume of titrant added.
 * @param {string} mode - 'sa-sb' | 'wa-sb' | 'sa-wb' | 'ww'
 * @param {number} Ca   - Analyte concentration (mol/L)
 * @param {number} Cb   - Titrant concentration (mol/L)
 * @param {number} Va   - Analyte volume (L)
 * @param {number} Vb   - Titrant volume added (L)
 * @param {boolean} noise - Add sensor noise
 * @returns {number} pH
 */
function computePH(mode, Ca, Cb, Va, Vb, noise = false) {
  const Veq = (Ca * Va) / Cb;  // equivalence volume (L)
  const Vtotal = Va + Vb;

  let pH = 7.0;

  if (mode === 'sa-sb') {
    // Strong Acid + Strong Base
    const nAcid = Ca * Va;
    const nBase = Cb * Vb;
    const diff  = nAcid - nBase;

    if (Math.abs(diff) < 1e-9 * Math.max(nAcid, nBase)) {
      pH = 7.0;
    } else if (diff > 0) {
      const concH = diff / Vtotal;
      pH = -Math.log10(Math.max(concH, 1e-14));
    } else {
      const concOH = (-diff) / Vtotal;
      const pOH = -Math.log10(Math.max(concOH, 1e-14));
      pH = 14 - pOH;
    }

  } else if (mode === 'wa-sb') {
    // Weak Acid + Strong Base (pKa = 4.75, acetic acid)
    const pKa = PKA_ACETIC;
    const Ka  = Math.pow(10, -pKa);
    const nAcid = Ca * Va;
    const nBase = Cb * Vb;

    if (Vb <= 0) {
      // Initial pH of weak acid: pH ≈ 0.5 * (pKa - log[Ca])
      pH = 0.5 * (pKa - Math.log10(Math.max(Ca, 1e-14)));
    } else if (nBase < nAcid * 0.9995) {
      // Buffer region: Henderson-Hasselbalch
      const nHA     = nAcid - nBase;
      const nAminus = nBase;
      if (nHA < 1e-12) {
        // Very close to equivalence from below
        const concAminus = nAcid / Vtotal;
        const Kb  = KW / Ka;
        const concOH = Math.sqrt(Kb * concAminus);
        pH = 14 - (-Math.log10(Math.max(concOH, 1e-14)));
      } else {
        pH = pKa + Math.log10(nAminus / nHA);
      }
    } else if (nBase <= nAcid * 1.0005) {
      // At equivalence: A⁻ hydrolysis
      const concAminus = nAcid / Vtotal;
      const Kb  = KW / Ka;
      const concOH = Math.sqrt(Kb * Math.max(concAminus, 1e-14));
      const pOH = -Math.log10(Math.max(concOH, 1e-14));
      pH = 14 - pOH;
    } else {
      // After equivalence: excess OH⁻
      const concOH = (nBase - nAcid) / Vtotal;
      const pOH = -Math.log10(Math.max(concOH, 1e-14));
      pH = 14 - pOH;
    }

  } else if (mode === 'sa-wb') {
    // Strong Acid + Weak Base (pKb = 4.74, ammonia)
    const pKb    = PKB_AMMONIA;
    const Kb     = Math.pow(10, -pKb);
    const Ka_conj = KW / Kb;
    const pKa_conj = -Math.log10(Ka_conj);
    const nBase = Ca * Va;       // analyte is weak base
    const nAcid = Cb * Vb;      // titrant is strong acid

    if (Vb <= 0) {
      // Initial pH of weak base
      const pOH = 0.5 * (pKb - Math.log10(Math.max(Ca, 1e-14)));
      pH = 14 - pOH;
    } else if (nAcid < nBase * 0.9995) {
      // Buffer region
      const nB  = nBase - nAcid;
      const nBH = nAcid;
      if (nB < 1e-12) {
        const concBH = nBase / Vtotal;
        const concH  = Math.sqrt(Ka_conj * Math.max(concBH, 1e-14));
        pH = -Math.log10(Math.max(concH, 1e-14));
      } else {
        const pOH = pKb + Math.log10(nBH / nB);
        pH = 14 - pOH;
      }
    } else if (nAcid <= nBase * 1.0005) {
      // At equivalence: BH⁺ hydrolysis (acidic)
      const concBH = nBase / Vtotal;
      const concH  = Math.sqrt(Ka_conj * Math.max(concBH, 1e-14));
      pH = -Math.log10(Math.max(concH, 1e-14));
    } else {
      // After equivalence: excess H⁺
      const concH = (nAcid - nBase) / Vtotal;
      pH = -Math.log10(Math.max(concH, 1e-14));
    }

  } else {
    // Weak Acid + Weak Base: very gradual, minimal inflection
    const pKa = PKA_ACETIC;
    const Ka  = Math.pow(10, -pKa);
    const pKb = PKB_AMMONIA;
    const nAcid = Ca * Va;
    const nBase = Cb * Vb;

    if (Vb <= 0) {
      pH = 0.5 * (pKa - Math.log10(Math.max(Ca, 1e-14)));
    } else {
      const ratio = Vb / Veq;
      if (ratio < 0.02) {
        pH = 0.5 * (pKa - Math.log10(Math.max(Ca, 1e-14)));
      } else if (ratio < 0.98) {
        // Blend Henderson-Hasselbalch from both sides — very gradual
        const nHA     = Math.max(nAcid - nBase, 1e-12);
        const nAminus = Math.max(nBase, 1e-12);
        const bufferpH = pKa + Math.log10(nAminus / nHA);
        // Damp the swing — weak/weak has tiny jump
        const target = (14 + pKa - pKb) / 2; // ≈ 7 for symmetric
        const blend  = Math.min(ratio / 0.5, 1); // ramp toward neutral
        pH = bufferpH * (1 - blend * 0.4) + target * (blend * 0.4);
      } else if (ratio < 1.02) {
        pH = (14 + pKa - pKb) / 2;
      } else {
        // After: very slight base excess
        const concOH = (nBase - nAcid) / Vtotal;
        const pOH = -Math.log10(Math.max(concOH, 1e-14));
        pH = 14 - pOH;
      }
    }
  }

  // Clamp to valid range
  pH = Math.max(0.1, Math.min(13.9, pH));

  // Add sensor noise
  if (noise) {
    pH += (Math.random() - 0.5) * 0.10;
    pH = Math.max(0.1, Math.min(13.9, pH));
  }

  return pH;
}

/**
 * Pre-generate a smooth theoretical titration curve for charts/demo.
 */
function generateTheoreticalCurve(mode, Ca, Cb, Va_mL, startV_mL = 0, endV_mL = null, steps = 200) {
  const Va  = Va_mL / 1000;
  const Veq_mL = (Ca * Va * 1000) / Cb;
  const end = endV_mL !== null ? endV_mL : Veq_mL * 1.4;
  const pts = [];

  for (let i = 0; i <= steps; i++) {
    const v_mL = startV_mL + (end - startV_mL) * (i / steps);
    const Vb   = v_mL / 1000;
    const pH   = computePH(mode, Ca, Cb, Va, Vb, false);
    pts.push({ v: v_mL, pH: parseFloat(pH.toFixed(4)) });
  }
  return pts;
}

/**
 * Compute equivalence volume (mL) for current titration config.
 */
function computeEquivVolume() {
  const Ca = parseFloat(document.getElementById('analyteConc').value) || 0.1;
  const Cb = parseFloat(document.getElementById('titrantConc').value) || 0.1;
  const Va = parseFloat(document.getElementById('analyteVolume').value) || 50;
  return (Ca * Va) / Cb;
}

/* ── Simulation runner ───────────────────────────────────────────────── */

function startTitration() {
  if (state.titration.running) return;

  const mode = document.getElementById('titrationMode').value;
  const Ca   = parseFloat(document.getElementById('analyteConc').value);
  const Cb   = parseFloat(document.getElementById('titrantConc').value);
  const Va   = parseFloat(document.getElementById('analyteVolume').value);
  const flowRate = parseFloat(document.getElementById('flowRate').value);
  const interval = parseFloat(document.getElementById('samplingInterval').value);

  if ([Ca, Cb, Va, flowRate, interval].some(v => isNaN(v) || v <= 0)) {
    showToast('Please enter valid positive values for all parameters.', 'error');
    return;
  }

  const Veq = (Ca * Va) / Cb;

  Object.assign(state.titration, {
    running: true, paused: false, complete: false,
    mode, analyteConc: Ca, titrantConc: Cb, analyteVol: Va,
    flowRate, samplingInterval: interval,
    equivVolume: Veq,
    currentVolume: 0, currentPH: null,
    pumpState: 'RUNNING', pumpDirection: 'FWD',
    stableCount: 0, data: [],
  });

  updateLiveButtons();
  setEl('liveTitrationBadge', 'Running');
  setEl('liveChartBadge', 'Live');

  // Clear live chart
  if (window._liveChart) {
    window._liveChart.data.labels = [];
    window._liveChart.data.datasets[0].data = [];
    window._liveChart.update('none');
  }

  // Tick rate (real time condensed: 1 sim-second = 150ms real)
  const tickMs = Math.max(150, interval * 150);
  state.titration.timer = setInterval(simulationStep, tickMs);
}

function simulationStep() {
  if (!state.titration.running || state.titration.paused) return;

  const t = state.titration;
  const dV_perStep = t.flowRate * (t.samplingInterval / 60); // mL per step

  // Slow down near equivalence point (50–105% of Veq)
  const ratio = t.currentVolume / t.equivVolume;
  let dV = dV_perStep;
  if (ratio > 0.85 && ratio < 1.05) {
    dV = dV_perStep * 0.25;
  } else if (ratio > 0.75) {
    dV = dV_perStep * 0.55;
  }

  const newVolume = t.currentVolume + dV;
  const Va = t.analyteVol / 1000;
  const Vb = newVolume / 1000;
  const pH = computePH(t.mode, t.analyteConc, t.titrantConc, Va, Vb, true);

  t.currentVolume = newVolume;
  t.currentPH = pH;

  const now = new Date();
  const timeStr = `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}:${String(now.getSeconds()).padStart(2,'0')}`;

  const point = {
    time: timeStr,
    volume: newVolume.toFixed(2),
    pH: pH.toFixed(3),
    pumpDirection: 'FWD',
    pumpState: 'RUNNING',
  };
  t.data.push(point);
  state.analysisData.push(point);

  updateLiveUI(point);
  appendLiveChartPoint(newVolume, pH);

  // Check for equivalence point
  const targetPH = parseFloat(document.getElementById('targetPH').value) || 7.0;
  const tolerance = t.mode === 'ww' ? 0.4 : 0.15;
  if (Math.abs(pH - targetPH) <= tolerance) {
    t.stableCount++;
  } else {
    t.stableCount = 0;
  }

  // Auto-stop after 3 stable readings at equivalence, or after 1.1× Veq
  if (t.stableCount >= 3 || newVolume >= t.equivVolume * 1.08) {
    completeTitration();
  }
}

function completeTitration() {
  clearInterval(state.titration.timer);
  state.titration.running = false;
  state.titration.complete = true;
  state.titration.pumpState = 'REVERSING';
  state.titration.pumpDirection = 'REV';

  setEl('livePumpState', 'REVERSING');
  setEl('livePumpSub',  'Overshoot correction...');
  setEl('liveTitrationBadge', 'Complete');
  setEl('liveChartBadge', 'Complete');
  updateLiveButtons();

  showToast('Equivalence point reached! Reverse pump active.', 'success');

  // Simulate reverse pulse (0.5 s equivalent) — store ref so resetTitration can cancel
  state.titration.completeTimer = setTimeout(() => {
    state.titration.pumpState = 'STOPPED';
    state.titration.pumpDirection = 'FWD';
    setEl('livePumpState', 'STOPPED');
    setEl('livePumpSub', 'Titration complete');
    updateAnalysisResults();
    showToast('Titration complete. Data available in Data Analysis.', 'info');
  }, 1800);
}

function pauseTitration() {
  if (!state.titration.running || state.titration.paused) return;
  state.titration.paused = true;
  state.titration.pumpState = 'PAUSED';
  setEl('livePumpState', 'PAUSED');
  setEl('livePumpSub', 'User paused');
  updateLiveButtons();
  showToast('Titration paused.', 'warn');
}

function resumeTitration() {
  if (!state.titration.running || !state.titration.paused) return;
  state.titration.paused = false;
  state.titration.pumpState = 'RUNNING';
  setEl('livePumpState', 'RUNNING');
  setEl('livePumpSub', 'Pump active');
  updateLiveButtons();
  showToast('Titration resumed.', 'info');
}

function stopTitration() {
  clearInterval(state.titration.timer);
  clearTimeout(state.titration.completeTimer);
  state.titration.completeTimer = null;
  state.titration.running = false;
  state.titration.paused  = false;
  state.titration.pumpState = 'STOPPED';
  setEl('livePumpState', 'STOPPED');
  setEl('livePumpSub', 'Manually stopped');
  setEl('liveTitrationBadge', 'Stopped');
  setEl('liveChartBadge', 'Stopped');
  updateLiveButtons();
  showToast('Titration stopped.', 'warn');
  updateAnalysisResults();
}

function reverseManual() {
  if (!state.titration.running) {
    showToast('Start a titration first.', 'warn');
    return;
  }
  const cur = state.titration.pumpDirection;
  state.titration.pumpDirection = cur === 'FWD' ? 'REV' : 'FWD';
  setEl('livePumpState', state.titration.pumpDirection === 'REV' ? 'REVERSE' : 'FORWARD');
  showToast(`Pump direction: ${state.titration.pumpDirection}`, 'info');
}

function resetTitration() {
  clearInterval(state.titration.timer);
  clearTimeout(state.titration.completeTimer);
  Object.assign(state.titration, {
    running: false, paused: false, complete: false,
    completeTimer: null,
    currentVolume: 0, currentPH: null,
    pumpState: 'IDLE', pumpDirection: 'FWD',
    stableCount: 0, data: [],
  });
  state.analysisData = [];

  setEl('livePH', '—');
  setEl('livePHSub', 'Awaiting start');
  setEl('liveVolume', '0.0 <span class="unit">mL</span>');
  setEl('liveVolumePercent', '0% of equiv.');
  setEl('livePumpState', 'IDLE');
  setEl('livePumpSub', 'No flow');
  setEl('liveTitrationBadge', 'Ready');
  setEl('liveChartBadge', 'Idle');
  updateLiveButtons();

  if (window._liveChart) {
    window._liveChart.data.labels = [];
    window._liveChart.data.datasets[0].data = [];
    window._liveChart.update('none');
  }
  showToast('Trial reset.', 'info');
}

function updateLiveUI(point) {
  setEl('livePH', parseFloat(point.pH).toFixed(2));
  setEl('livePHSub', getPHDescription(parseFloat(point.pH)));
  const vol = parseFloat(point.volume);
  setEl('liveVolume', `${vol.toFixed(1)} <span class="unit">mL</span>`);
  const pct = state.titration.equivVolume > 0
    ? Math.min(100, (vol / state.titration.equivVolume * 100)).toFixed(0)
    : 0;
  setEl('liveVolumePercent', `${pct}% of equiv.`);
  setEl('livePumpState', state.titration.pumpState);
  setEl('livePumpSub', state.titration.pumpDirection === 'FWD' ? 'Forward flow' : 'Reverse flow');
}

function updateLiveButtons() {
  const t = state.titration;
  const { running, paused, complete } = t;
  setBtnDisabled('btnStart',   running || complete);
  setBtnDisabled('btnPause',   !running || paused);
  setBtnDisabled('btnResume',  !running || !paused);
  setBtnDisabled('btnStop',    !running);
  setBtnDisabled('btnReverse', !running);
  updateStatusBadge();
}

function getPHDescription(pH) {
  if (pH < 3)   return 'Strongly acidic';
  if (pH < 5)   return 'Acidic';
  if (pH < 6.5) return 'Mildly acidic';
  if (pH < 7.5) return 'Near neutral';
  if (pH < 9)   return 'Mildly basic';
  if (pH < 11)  return 'Basic';
  return 'Strongly basic';
}

/* ── Export CSV ──────────────────────────────────────────────────────────── */
function exportCSV(data) {
  if (!data || data.length === 0) {
    showToast('No data to export. Run a titration first.', 'warn');
    return;
  }
  const header = 'Timestamp,Volume (mL),pH,Pump Direction,Pump State\n';
  const rows = data.map(d => `${d.time},${d.volume},${d.pH},${d.pumpDirection},${d.pumpState}`).join('\n');
  const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = `sapt-titration-${Date.now()}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('CSV exported successfully.', 'success');
}

/* =============================================================================
   6. DATA ANALYSIS CALCULATIONS
   ============================================================================= */

function updateAnalysisResults() {
  const data = state.analysisData;
  if (!data || data.length < 2) return;

  const t = state.titration;

  // Equivalence volume and pH: max derivative point
  const equivIdx = findMaxDerivativeIndex(data);
  const equivVol = parseFloat(data[equivIdx]?.volume || t.equivVolume || 50);
  const equivPH  = parseFloat(data[equivIdx]?.pH || 7.0);

  setEl('resultEquivVol', equivVol.toFixed(1) + ' mL');
  setEl('resultEquivPH', 'pH ' + equivPH.toFixed(2));

  // Half-equivalence
  const halfVol = equivVol / 2;
  const halfPH  = interpolatePH(data, halfVol);
  setEl('resultHalfEquiv', halfVol.toFixed(1) + ' mL');
  setEl('resultHalfEquivPH', 'pH ' + halfPH.toFixed(2));

  // pKa / pKb estimate
  if (t.mode === 'wa-sb') {
    setEl('resultPKa', halfPH.toFixed(2));
    setEl('resultPKaSub', 'pKa ≈ pH at half-equiv (acetic acid ≈ 4.75)');
    setEl('resultBufferRange', (halfVol * 0.2).toFixed(1) + '–' + (halfVol * 1.8).toFixed(1) + ' mL');
  } else if (t.mode === 'sa-wb') {
    const pKa_conj = 14 - PKB_AMMONIA;
    setEl('resultPKa', pKa_conj.toFixed(2));
    setEl('resultPKaSub', 'pKa of conjugate acid (BH⁺)');
    setEl('resultBufferRange', (halfVol * 0.2).toFixed(1) + '–' + (halfVol * 1.8).toFixed(1) + ' mL');
  } else if (t.mode === 'ww') {
    setEl('resultPKa', '~' + PKA_ACETIC.toFixed(2));
    setEl('resultPKaSub', 'Weak/weak — estimate less reliable');
    setEl('resultBufferRange', (halfVol * 0.1).toFixed(1) + '–' + (halfVol * 1.9).toFixed(1) + ' mL');
  } else {
    setEl('resultPKa', 'N/A');
    setEl('resultPKaSub', 'Strong/strong — no buffer region');
    setEl('resultBufferRange', 'None (strong acid/base)');
  }

  // Moles
  const molesTitrant = (t.titrantConc || 0.1) * (equivVol / 1000);
  const molesAnalyte = (t.analyteConc || 0.1) * ((t.analyteVol || 50) / 1000);
  setEl('resultMolesTitrant', molesTitrant.toFixed(5) + ' mol');
  setEl('resultMolesTitrantSub', 'at equiv. point');
  setEl('resultMolesAnalyte', molesAnalyte.toFixed(5) + ' mol');

  // Estimated molarity
  const estMolarity = molesTitrant / ((t.analyteVol || 50) / 1000);
  setEl('resultMolarity', estMolarity.toFixed(4) + ' M');
  setEl('resultMolaritySub', 'n(titrant) / V(analyte)');

  // Total volume
  const lastPt = data[data.length - 1];
  setEl('resultTotalVol', parseFloat(lastPt?.volume || equivVol).toFixed(1) + ' mL');

  // Update table and charts
  updateDataTable(data);
  updateAnalysisChartData(data);
  setEl('dataTableCount', data.length + ' points');
}

function findMaxDerivativeIndex(data) {
  if (data.length < 3) return Math.floor(data.length / 2);
  let maxDeriv = -Infinity, maxIdx = 0;
  for (let i = 1; i < data.length - 1; i++) {
    const dPH = parseFloat(data[i+1].pH) - parseFloat(data[i-1].pH);
    const dV  = parseFloat(data[i+1].volume) - parseFloat(data[i-1].volume);
    if (dV > 0) {
      const deriv = Math.abs(dPH / dV);
      if (deriv > maxDeriv) { maxDeriv = deriv; maxIdx = i; }
    }
  }
  return maxIdx;
}

function interpolatePH(data, targetVol) {
  for (let i = 0; i < data.length - 1; i++) {
    const v0 = parseFloat(data[i].volume);
    const v1 = parseFloat(data[i+1].volume);
    if (targetVol >= v0 && targetVol <= v1) {
      const t = (targetVol - v0) / (v1 - v0);
      return parseFloat(data[i].pH) + t * (parseFloat(data[i+1].pH) - parseFloat(data[i].pH));
    }
  }
  return data.length ? parseFloat(data[0].pH) : 7.0;
}

function updateDataTable(data) {
  const tbody = document.getElementById('analysisDataTbody');
  if (!tbody) return;
  if (!data || data.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" class="empty-row">No data — start a titration or load example data.</td></tr>';
    return;
  }
  // Show up to 200 rows
  const display = data.slice(-200);
  tbody.innerHTML = display.map(d => `
    <tr>
      <td>${d.time}</td>
      <td>${d.volume}</td>
      <td>${d.pH}</td>
      <td>${d.pumpDirection}</td>
      <td>${d.pumpState}</td>
    </tr>`).join('');
}

/* Percent error */
function calcPercentError() {
  const exp = parseFloat(document.getElementById('expValue').value);
  const theo = parseFloat(document.getElementById('theValue').value);
  const el = document.getElementById('errorResult');

  if (isNaN(exp) || isNaN(theo)) {
    el.innerHTML = '<span class="formula-text">% Error = |exp − theo| / |theo| × 100%</span><br>Enter both values.';
    return;
  }
  if (theo === 0) {
    el.textContent = 'Error: Theoretical value cannot be zero.';
    return;
  }
  const error = Math.abs((exp - theo) / theo) * 100;
  el.innerHTML = `
    <strong style="color:var(--accent-blue);font-size:1.1rem">${error.toFixed(2)}%</strong><br>
    <span class="formula-text">|${exp} − ${theo}| / |${theo}| × 100 = ${error.toFixed(2)}%</span>`;
}

/* pH at given volume */
function calcPHAtVol() {
  const vol = parseFloat(document.getElementById('phAtVolInput').value);
  const el  = document.getElementById('phAtVolResult');

  if (isNaN(vol) || vol < 0) {
    el.textContent = 'Enter a valid non-negative volume.';
    return;
  }

  if (state.analysisData.length > 2) {
    const pH = interpolatePH(state.analysisData, vol);
    el.innerHTML = `At <strong>${vol} mL</strong> titrant added: pH = <strong style="color:var(--accent-blue)">${pH.toFixed(3)}</strong> (interpolated from data)`;
    return;
  }

  // Fall back to theoretical
  const { mode, analyteConc: Ca, titrantConc: Cb, analyteVol } = state.titration;
  const Va = (analyteVol || 50) / 1000;
  const Vb = vol / 1000;
  const pH = computePH(mode || 'sa-sb', Ca || 0.1, Cb || 0.1, Va, Vb, false);
  el.innerHTML = `At <strong>${vol} mL</strong>: pH = <strong style="color:var(--accent-blue)">${pH.toFixed(3)}</strong> (theoretical — run titration for measured data)`;
}

/* Molar mass calculator */
function calcMolarMass() {
  const grams = parseFloat(document.getElementById('analyteGrams').value);
  const el    = document.getElementById('molarMassResult');

  if (isNaN(grams) || grams <= 0) {
    el.textContent = 'Enter a valid positive mass in grams.';
    return;
  }

  const { titrantConc: Cb, equivVolume } = state.titration;
  // moles of analyte = moles of titrant at equivalence (1:1 stoichiometry)
  const Veq_L = (equivVolume || 50) / 1000;
  const moles  = (Cb || 0.1) * Veq_L;

  if (moles <= 0) {
    el.textContent = 'Run a titration to determine moles of analyte.';
    return;
  }

  const MM = grams / moles;
  el.innerHTML = `
    <strong style="color:var(--accent-teal);font-size:1.1rem">${MM.toFixed(2)} g/mol</strong><br>
    <span class="formula-text">MM = ${grams} g ÷ ${moles.toFixed(5)} mol = ${MM.toFixed(2)} g/mol</span>`;
}

/* Linear regression */
function runRegression() {
  const start = parseFloat(document.getElementById('regStart').value);
  const end   = parseFloat(document.getElementById('regEnd').value);
  const el    = document.getElementById('regressionResults');

  if (isNaN(start) || isNaN(end) || start >= end) {
    el.textContent = 'Enter a valid range with start < end.';
    return;
  }

  const data = state.analysisData;
  if (data.length < 3) {
    el.textContent = 'Load data or run a titration first, then retry.';
    return;
  }

  const subset = data.filter(d => {
    const v = parseFloat(d.volume);
    return v >= start && v <= end;
  });

  if (subset.length < 2) {
    el.textContent = 'No data points in that range. Widen the selection.';
    return;
  }

  const xs = subset.map(d => parseFloat(d.volume));
  const ys = subset.map(d => parseFloat(d.pH));
  const n  = xs.length;
  const sumX  = xs.reduce((a, v) => a + v, 0);
  const sumY  = ys.reduce((a, v) => a + v, 0);
  const sumXY = xs.reduce((a, v, i) => a + v * ys[i], 0);
  const sumX2 = xs.reduce((a, v) => a + v * v, 0);
  const meanX = sumX / n;
  const meanY = sumY / n;

  const denom = sumX2 - n * meanX * meanX;
  if (Math.abs(denom) < 1e-12) {
    el.textContent = 'All selected points have the same volume — cannot compute slope. Widen the range.';
    return;
  }
  const slope = (sumXY - n * meanX * meanY) / denom;
  const intercept = meanY - slope * meanX;

  const ssRes = ys.reduce((a, y, i) => a + Math.pow(y - (slope * xs[i] + intercept), 2), 0);
  const ssTot = ys.reduce((a, y) => a + Math.pow(y - meanY, 2), 0);
  const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 1;

  const slopeSign = slope >= 0 ? '+' : '';
  el.innerHTML = `
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:10px;margin-bottom:12px">
      <div style="text-align:center"><div style="font-size:0.7rem;color:var(--text-muted);text-transform:uppercase;margin-bottom:3px">Slope (ΔpH/ΔmL)</div><strong style="color:var(--accent-blue)">${slope.toFixed(4)}</strong></div>
      <div style="text-align:center"><div style="font-size:0.7rem;color:var(--text-muted);text-transform:uppercase;margin-bottom:3px">Intercept</div><strong style="color:var(--accent-teal)">${intercept.toFixed(4)}</strong></div>
      <div style="text-align:center"><div style="font-size:0.7rem;color:var(--text-muted);text-transform:uppercase;margin-bottom:3px">R²</div><strong style="color:${r2 > 0.95 ? 'var(--accent-green)' : 'var(--accent-amber)'}">${r2.toFixed(4)}</strong></div>
    </div>
    <div style="font-family:monospace;font-size:0.8rem;color:var(--text-secondary);margin-bottom:8px">pH = ${slope.toFixed(4)} × V ${slopeSign}${intercept.toFixed(4)}</div>
    <div style="font-size:0.82rem;color:var(--text-secondary)">
      <strong>Interpretation:</strong> Over ${start}–${end} mL, pH changes at ${(slope).toFixed(3)} pH units per mL.
      ${Math.abs(slope) > 0.5 ? ' This steep slope indicates proximity to the equivalence point.' : ' This gradual slope is typical of the buffer region.'}
      R² = ${r2.toFixed(4)} indicates ${r2 > 0.98 ? 'excellent' : r2 > 0.90 ? 'good' : 'moderate'} linearity in this range.
      ${n} data points used.
    </div>`;
}

/* =============================================================================
   7. CHART INITIALIZATION AND UPDATE FUNCTIONS
   ============================================================================= */

let chartsInitialized = { analysis: false, calibration: false, iterations: false };

/* ── Live Chart ────────────────────────────────────────────────────────── */
function initLiveChart() {
  const ctx = document.getElementById('liveChart');
  if (!ctx) return;
  if (window._liveChart) return;

  window._liveChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [{
        label: 'pH',
        data: [],
        borderColor: '#d946ef',
        backgroundColor: 'rgba(217,70,239,0.07)',
        borderWidth: 2.5,
        pointRadius: 2,
        pointBackgroundColor: '#d946ef',
        tension: 0.3,
        fill: true,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 0 },
      plugins: {
        legend: { display: false },
        tooltip: {
          mode: 'index', intersect: false,
          callbacks: { label: ctx => ` pH: ${ctx.raw.toFixed(3)}` }
        },
      },
      scales: {
        x: {
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#64748b', maxTicksLimit: 8 },
          title: { display: true, text: 'Volume Added (mL)', color: '#64748b', font: { size: 11 } },
        },
        y: {
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#64748b' },
          min: 0, max: 14,
          title: { display: true, text: 'pH', color: '#64748b', font: { size: 11 } },
        }
      }
    }
  });
}

function appendLiveChartPoint(volume, pH) {
  if (!window._liveChart) return;
  window._liveChart.data.labels.push(volume.toFixed(1));
  window._liveChart.data.datasets[0].data.push(parseFloat(pH.toFixed(3)));
  window._liveChart.update('none');
}

/* ── Analysis Charts ───────────────────────────────────────────────────── */
function initAnalysisCharts() {
  if (chartsInitialized.analysis) {
    updateAnalysisChartData(state.analysisData);
    return;
  }
  chartsInitialized.analysis = true;

  // Main titration curve
  const ctx1 = document.getElementById('analysisChart');
  if (ctx1) {
    window._analysisChart = new Chart(ctx1, {
      type: 'line',
      data: {
        labels: [],
        datasets: [
          {
            label: 'pH',
            data: [],
            borderColor: '#d946ef',
            backgroundColor: 'rgba(217,70,239,0.08)',
            borderWidth: 2.5,
            pointRadius: 2,
            pointBackgroundColor: '#d946ef',
            tension: 0.35,
            fill: true,
            order: 1,
          },
          {
            label: 'Equiv. Point',
            data: [],
            borderColor: '#10b981',
            backgroundColor: 'rgba(16,185,129,0.15)',
            borderWidth: 0,
            pointRadius: 7,
            pointBackgroundColor: '#10b981',
            pointBorderColor: '#fff',
            pointBorderWidth: 2,
            type: 'scatter',
            order: 0,
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: true, labels: { color: '#94a3b8', boxWidth: 14, font: { size: 11 } } },
          tooltip: {
            mode: 'index', intersect: false,
            callbacks: { label: ctx => {
                const val = (ctx.raw !== null && typeof ctx.raw === 'object') ? ctx.raw.y : ctx.raw;
                return ` ${ctx.dataset.label}: ${parseFloat(val).toFixed(3)}`;
              } },
          },
        },
        scales: {
          x: {
            grid: { color: 'rgba(255,255,255,0.04)' },
            ticks: { color: '#64748b', maxTicksLimit: 10 },
            title: { display: true, text: 'Volume Added (mL)', color: '#64748b', font: { size: 11 } },
          },
          y: {
            grid: { color: 'rgba(255,255,255,0.04)' },
            ticks: { color: '#64748b' },
            min: 0, max: 14,
            title: { display: true, text: 'pH', color: '#64748b', font: { size: 11 } },
          }
        }
      }
    });
  }

  // Derivative chart
  const ctx2 = document.getElementById('derivativeChart');
  if (ctx2) {
    window._derivChart = new Chart(ctx2, {
      type: 'line',
      data: {
        labels: [],
        datasets: [{
          label: 'ΔpH/ΔV',
          data: [],
          borderColor: '#f59e0b',
          backgroundColor: 'rgba(245,158,11,0.1)',
          borderWidth: 2,
          pointRadius: 1.5,
          pointBackgroundColor: '#f59e0b',
          tension: 0.3,
          fill: true,
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: { mode: 'index', intersect: false },
        },
        scales: {
          x: {
            grid: { color: 'rgba(255,255,255,0.04)' },
            ticks: { color: '#64748b', maxTicksLimit: 8 },
            title: { display: true, text: 'Volume (mL)', color: '#64748b', font: { size: 11 } },
          },
          y: {
            grid: { color: 'rgba(255,255,255,0.04)' },
            ticks: { color: '#64748b' },
            title: { display: true, text: 'ΔpH / ΔV', color: '#64748b', font: { size: 11 } },
          }
        }
      }
    });
  }

  // Seed with example if no data
  if (state.analysisData.length < 2) {
    const pts = generateTheoreticalCurve('sa-sb', 0.1, 0.1, 50, 0, 80, 200);
    state.analysisData = pts.map((p, i) => ({
      time: `00:${String(Math.floor(i/30)).padStart(2,'0')}:${String((i*2)%60).padStart(2,'0')}`,
      volume: p.v.toFixed(2),
      pH: p.pH.toFixed(3),
      pumpDirection: p.v <= 50 ? 'FWD' : 'STOPPED',
      pumpState: p.v <= 50 ? 'RUNNING' : 'STOPPED',
    }));
    state.titration.mode         = 'sa-sb';
    state.titration.analyteConc  = 0.1;
    state.titration.titrantConc  = 0.1;
    state.titration.analyteVol   = 50;
    state.titration.equivVolume  = 50;
    updateAnalysisResults();
  } else {
    updateAnalysisChartData(state.analysisData);
  }
}

function updateAnalysisChartData(data) {
  if (!window._analysisChart || !window._derivChart) return;
  if (!data || data.length < 2) return;

  const vols = data.map(d => parseFloat(d.volume));
  const pHs  = data.map(d => parseFloat(d.pH));
  const labels = vols.map(v => v.toFixed(1));

  // Equivalence point — x must match the category label string, not a raw float
  const eqIdx = findMaxDerivativeIndex(data);
  const equivPt = { x: labels[eqIdx], y: pHs[eqIdx] };

  window._analysisChart.data.labels = labels;
  window._analysisChart.data.datasets[0].data = pHs;
  window._analysisChart.data.datasets[1].data = [equivPt];
  window._analysisChart.update();

  // Derivative
  const derivLabels = [], derivValues = [];
  for (let i = 1; i < data.length; i++) {
    const dV = vols[i] - vols[i-1];
    const dPH = pHs[i] - pHs[i-1];
    if (dV > 0) {
      derivLabels.push(((vols[i] + vols[i-1]) / 2).toFixed(1));
      derivValues.push(parseFloat((dPH / dV).toFixed(4)));
    }
  }
  window._derivChart.data.labels = derivLabels;
  window._derivChart.data.datasets[0].data = derivValues;
  window._derivChart.update();
}

function loadExampleDataset() {
  state.titration.mode         = 'wa-sb';
  state.titration.analyteConc  = 0.1;
  state.titration.titrantConc  = 0.1;
  state.titration.analyteVol   = 50;
  state.titration.equivVolume  = 50;

  const pts = generateTheoreticalCurve('wa-sb', 0.1, 0.1, 50, 0, 75, 200);
  state.analysisData = pts.map((p, i) => ({
    time: `00:${String(Math.floor(i/30)).padStart(2,'0')}:${String((i*2)%60).padStart(2,'0')}`,
    volume: p.v.toFixed(2),
    pH: p.pH.toFixed(3),
    pumpDirection: p.v <= 50 ? 'FWD' : 'STOPPED',
    pumpState: p.v <= 50 ? 'RUNNING' : 'STOPPED',
  }));
  updateAnalysisResults();
  updateAnalysisChartData(state.analysisData);
  showToast('Weak acid + strong base example dataset loaded.', 'success');
}

function clearAnalysisData() {
  state.analysisData = [];
  updateDataTable([]);
  if (window._analysisChart) {
    window._analysisChart.data.labels = [];
    window._analysisChart.data.datasets.forEach(d => d.data = []);
    window._analysisChart.update();
  }
  if (window._derivChart) {
    window._derivChart.data.labels = [];
    window._derivChart.data.datasets[0].data = [];
    window._derivChart.update();
  }
  setEl('dataTableCount', '0 points');
  showToast('Data cleared.', 'info');
}

/* ── Calibration Chart ─────────────────────────────────────────────────── */
function initCalibrationChart() {
  if (chartsInitialized.calibration) return;
  chartsInitialized.calibration = true;

  const ctx = document.getElementById('calibrationChart');
  if (!ctx) return;

  const idealPH    = [4, 7, 10];
  const measuredPH = [
    parseFloat(document.getElementById('calPH4')?.value || 4.02),
    parseFloat(document.getElementById('calPH7')?.value || 7.01),
    parseFloat(document.getElementById('calPH10')?.value || 9.98),
  ];

  window._calChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: idealPH,
      datasets: [
        {
          label: 'Ideal (1:1)',
          data: [4, 7, 10],
          borderColor: 'rgba(100,116,139,0.5)',
          borderDash: [5, 5],
          borderWidth: 1.5,
          pointRadius: 0,
          tension: 0,
          fill: false,
        },
        {
          label: 'Measured',
          data: measuredPH,
          borderColor: '#d946ef',
          backgroundColor: 'rgba(217,70,239,0.2)',
          borderWidth: 2.5,
          pointRadius: 7,
          pointBackgroundColor: '#d946ef',
          pointBorderColor: '#fff',
          pointBorderWidth: 2,
          tension: 0,
          fill: false,
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: true, labels: { color: '#94a3b8', boxWidth: 14 } },
        tooltip: {
          callbacks: {
            label: ctx => ` ${ctx.dataset.label}: ${parseFloat(ctx.raw).toFixed(2)}`
          }
        }
      },
      scales: {
        x: {
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#64748b' },
          title: { display: true, text: 'Ideal pH', color: '#64748b', font: { size: 11 } },
        },
        y: {
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#64748b' },
          title: { display: true, text: 'Measured pH', color: '#64748b', font: { size: 11 } },
        }
      }
    }
  });
}

function updateCalibrationChart() {
  if (!window._calChart) return;
  const measuredPH = [
    parseFloat(document.getElementById('calPH4')?.value || 4.02),
    parseFloat(document.getElementById('calPH7')?.value || 7.01),
    parseFloat(document.getElementById('calPH10')?.value || 9.98),
  ];
  window._calChart.data.datasets[1].data = measuredPH;
  window._calChart.update();
}

/* ── Iteration Chart ───────────────────────────────────────────────────── */
function initIterationChart() {
  if (chartsInitialized.iterations) return;
  chartsInitialized.iterations = true;

  const ctx = document.getElementById('iterationChart');
  if (!ctx) return;

  window._iterChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: ITERATION_DATA.labels,
      datasets: [
        {
          label: 'Equiv. Volume (mL)',
          data: ITERATION_DATA.volumes,
          backgroundColor: [
            'rgba(217,70,239,0.65)',
            'rgba(217,70,239,0.65)',
            'rgba(217,70,239,0.65)',
            'rgba(16,185,129,0.7)',
          ],
          borderColor: [
            '#d946ef','#d946ef','#d946ef','#10b981',
          ],
          borderWidth: 2,
          borderRadius: 6,
          yAxisID: 'y',
        },
        {
          label: '% Error',
          data: ITERATION_DATA.errors,
          type: 'line',
          borderColor: '#f59e0b',
          backgroundColor: 'rgba(245,158,11,0.1)',
          borderWidth: 2.5,
          pointRadius: 6,
          pointBackgroundColor: '#f59e0b',
          pointBorderColor: '#fff',
          pointBorderWidth: 2,
          tension: 0.3,
          fill: true,
          yAxisID: 'y2',
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: true, labels: { color: '#94a3b8', boxWidth: 14 } },
        tooltip: {
          mode: 'index', intersect: false,
          callbacks: {
            label: ctx => {
              if (ctx.dataset.label === '% Error') return ` Error: ${ctx.raw}%`;
              return ` Volume: ${ctx.raw} mL (theoretical: 50 mL)`;
            }
          }
        }
      },
      scales: {
        x: {
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#94a3b8' },
          title: { display: true, text: 'Iteration', color: '#64748b', font: { size: 11 } },
        },
        y: {
          position: 'left',
          grid: { color: 'rgba(255,255,255,0.04)' },
          ticks: { color: '#64748b' },
          min: 0, max: 70,
          title: { display: true, text: 'Volume (mL)', color: '#64748b', font: { size: 11 } },
        },
        y2: {
          position: 'right',
          grid: { display: false },
          ticks: { color: '#f59e0b', callback: v => v + '%' },
          min: 0, max: 25,
          title: { display: true, text: '% Error', color: '#f59e0b', font: { size: 11 } },
        }
      }
    }
  });
}

/* ── Project Overview — Cost Table & Chart ─────────────────────────────── */

function initProjectOverview() {
  populateCostTable();
  initCostChart();
}

function populateCostTable() {
  const tbody = document.getElementById('costTableTbody');
  if (!tbody || tbody.dataset.populated) return;
  tbody.dataset.populated = '1';

  const fmt = v => '$' + v.toFixed(2);

  const rows = SAPT_COST_BREAKDOWN.map(item => `
    <tr>
      <td>${item.item}</td>
      <td class="hide-xs"><span class="pill pill-blue" style="font-size:0.68rem;padding:2px 7px">${item.category}</span></td>
      <td style="text-align:center">${item.quantity}</td>
      <td style="text-align:right;font-weight:600">${fmt(item.cost)}</td>
    </tr>`).join('');

  const total = `
    <tr style="border-top:2px solid var(--border-color)">
      <td colspan="2"><strong>Grand Total Before Tax</strong></td>
      <td style="text-align:center">&mdash;</td>
      <td style="text-align:right;font-weight:800;color:var(--accent-green)"><strong>${fmt(SAPT_TOTAL_PROTOTYPE_COST)}</strong></td>
    </tr>`;

  tbody.innerHTML = rows + total;
}

function initCostChart() {
  if (window._costChart) return;
  const ctx = document.getElementById('costChart');
  if (!ctx) return;

  // Aggregate costs by category
  const categoryTotals = {};
  SAPT_COST_BREAKDOWN.forEach(item => {
    categoryTotals[item.category] = parseFloat(
      ((categoryTotals[item.category] || 0) + item.cost).toFixed(2)
    );
  });
  const categories = Object.keys(categoryTotals);
  const amounts    = categories.map(c => categoryTotals[c]);

  const palette = [
    '#06b6d4', '#d946ef', '#f59e0b', '#10b981',
    '#3b82f6', '#ef4444', '#8b5cf6', '#ec4899',
    '#14b8a6', '#f97316',
  ];

  window._costChart = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: categories,
      datasets: [{
        data: amounts,
        backgroundColor: palette.slice(0, categories.length).map(c => c + 'bb'),
        borderColor:     palette.slice(0, categories.length),
        borderWidth: 2,
        hoverOffset: 10,
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          display: true,
          position: 'bottom',
          labels: { color: '#94a3b8', boxWidth: 12, font: { size: 11 }, padding: 10 },
        },
        tooltip: {
          callbacks: {
            label: ctx => {
              const val = ctx.raw;
              const pct = ((val / SAPT_TOTAL_PROTOTYPE_COST) * 100).toFixed(1);
              return ` ${ctx.label}: $${val.toFixed(2)} (${pct}%)`;
            }
          }
        }
      }
    }
  });
}

/* =============================================================================
   8. CALIBRATION FUNCTIONS
   ============================================================================= */

function calculateCalibration() {
  const v4  = parseFloat(document.getElementById('calVoltage4')?.value);
  const v7  = parseFloat(document.getElementById('calVoltage7')?.value);
  const v10 = parseFloat(document.getElementById('calVoltage10')?.value);
  const p4  = parseFloat(document.getElementById('calPH4')?.value);
  const p7  = parseFloat(document.getElementById('calPH7')?.value);
  const p10 = parseFloat(document.getElementById('calPH10')?.value);

  if ([v4, v7, v10, p4, p7, p10].some(isNaN)) {
    showToast('Please fill in all calibration values.', 'error');
    return;
  }

  // Linear regression: pH = slope * voltage + intercept
  const xs = [v4, v7, v10];
  const ys = [p4, p7, p10];
  const n  = 3;
  const sumX  = xs.reduce((a, v) => a + v, 0);
  const sumY  = ys.reduce((a, v) => a + v, 0);
  const sumXY = xs.reduce((a, v, i) => a + v * ys[i], 0);
  const sumX2 = xs.reduce((a, v) => a + v * v, 0);
  const meanX = sumX / n;
  const meanY = sumY / n;

  const slope = (sumXY - n * meanX * meanY) / (sumX2 - n * meanX * meanX);
  const intercept = meanY - slope * meanX;

  // R²
  const ssRes = ys.reduce((a, y, i) => a + Math.pow(y - (slope * xs[i] + intercept), 2), 0);
  const ssTot = ys.reduce((a, y) => a + Math.pow(y - meanY, 2), 0);
  const r2 = ssTot > 0 ? 1 - ssRes / ssTot : 1;

  // Stability assessment
  const stability = r2 > 0.999 ? 'Excellent' : r2 > 0.995 ? 'Good' : r2 > 0.98 ? 'Acceptable' : 'Poor — recalibrate';
  const stabColor  = r2 > 0.999 ? 'var(--accent-green)' : r2 > 0.98 ? 'var(--accent-amber)' : 'var(--accent-red)';

  setEl('calSlope',    slope.toFixed(3) + ' pH/V');
  setEl('calOffset',   intercept.toFixed(3));
  setEl('calR2',       r2.toFixed(5));
  document.getElementById('calStability').innerHTML = `<span style="color:${stabColor}">${stability}</span>`;

  state.calibration = { slope, intercept, r2, v4, v7, v10, p4, p7, p10, ts: Date.now() };

  updateCalibrationChart();
  showToast('Calibration calculated. R² = ' + r2.toFixed(5), r2 > 0.98 ? 'success' : 'warn');
}

/* =============================================================================
   9. DEVICE SETUP FUNCTIONS
   ============================================================================= */
// Device setup is static HTML — no runtime logic needed beyond the wiring diagram SVG.

/* =============================================================================
   10. LOCALSTORAGE PERSISTENCE
   ============================================================================= */

function saveCalibration() {
  if (!state.calibration) {
    showToast('No calibration to save. Calculate first.', 'warn');
    return;
  }
  try {
    localStorage.setItem('sapt_calibration', JSON.stringify(state.calibration));
    showToast('Calibration profile saved.', 'success');
  } catch (e) {
    showToast('Could not save — localStorage unavailable.', 'error');
  }
}

function loadCalibration() {
  try {
    const raw = localStorage.getItem('sapt_calibration');
    if (!raw) { showToast('No saved calibration found.', 'warn'); return; }
    const cal = JSON.parse(raw);
    state.calibration = cal;

    // Repopulate fields
    if (cal.v4  !== undefined) document.getElementById('calVoltage4').value = cal.v4;
    if (cal.v7  !== undefined) document.getElementById('calVoltage7').value = cal.v7;
    if (cal.v10 !== undefined) document.getElementById('calVoltage10').value = cal.v10;
    if (cal.p4  !== undefined) document.getElementById('calPH4').value = cal.p4;
    if (cal.p7  !== undefined) document.getElementById('calPH7').value = cal.p7;
    if (cal.p10 !== undefined) document.getElementById('calPH10').value = cal.p10;

    setEl('calSlope',    (cal.slope || 0).toFixed(3) + ' pH/V');
    setEl('calOffset',   (cal.intercept || 0).toFixed(3));
    setEl('calR2',       (cal.r2 || 0).toFixed(5));
    document.getElementById('calStability').innerHTML = `<span style="color:var(--accent-green)">Loaded from storage</span>`;
    updateCalibrationChart();
    showToast('Calibration profile loaded.', 'success');
  } catch (e) {
    showToast('Could not load calibration data.', 'error');
  }
}

function saveTheme(theme) {
  try { localStorage.setItem('sapt_theme', theme); } catch (_) {}
}

function loadTheme() {
  try { return localStorage.getItem('sapt_theme') || 'dark'; } catch (_) { return 'dark'; }
}

/* =============================================================================
   11. UI UTILITIES — THEME, TOASTS, HELPERS
   ============================================================================= */

function toggleTheme() {
  const html  = document.documentElement;
  const isDark = html.getAttribute('data-theme') === 'dark';
  const next   = isDark ? 'light' : 'dark';
  html.setAttribute('data-theme', next);
  state.theme = next;
  saveTheme(next);
  updateThemeIcons(next);
  updateChartColors(next);
}

function updateThemeIcons(theme) {
  const icon  = theme === 'dark' ? '&#9790;' : '&#9788;';
  const label = theme === 'dark' ? 'Dark Mode' : 'Light Mode';
  setEl('themeIcon', icon);
  setEl('themeLabel', label);
  setEl('themeIconMobile', icon);
}

function updateChartColors(theme) {
  const gridColor  = theme === 'dark' ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
  const tickColor  = theme === 'dark' ? '#64748b' : '#94a3b8';
  const charts = [window._dashChart, window._liveChart, window._analysisChart,
                  window._derivChart, window._calChart, window._iterChart, window._costChart];
  charts.forEach(ch => {
    if (!ch) return;
    Object.values(ch.options.scales || {}).forEach(scale => {
      if (scale.grid) scale.grid.color = gridColor;
      if (scale.ticks) scale.ticks.color = tickColor;
    });
    ch.update();
  });
}

/* Toast notifications */
function showToast(message, type = 'info', duration = 3500) {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const icons = { success: '✓', error: '✕', info: 'ℹ', warn: '!' };
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<span style="font-weight:700;font-size:0.95rem">${icons[type] || '•'}</span> ${message}`;
  container.appendChild(toast);

  setTimeout(() => {
    toast.classList.add('out');
    setTimeout(() => toast.remove(), 350);
  }, duration);
}

/* DOM helpers */
function setEl(id, html) {
  const el = document.getElementById(id);
  if (el) el.innerHTML = html;
}

function setBtnDisabled(id, disabled) {
  const btn = document.getElementById(id);
  if (btn) btn.disabled = disabled;
}

/* =============================================================================
   12A. ANIMATED SCIENTIFIC BACKGROUND
   ============================================================================= */

function initBackground() {
  const canvas = document.getElementById('bgCanvas');
  if (!canvas) return;
  const ctx     = canvas.getContext('2d');
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let W, H, particles;

  function resize() {
    W = canvas.width  = window.innerWidth;
    H = canvas.height = window.innerHeight;
    if (!reduced) spawnParticles();
    else          drawStatic();
  }

  function spawnParticles() {
    const count = Math.max(25, Math.min(55, Math.floor((W * H) / 18000)));
    particles = Array.from({ length: count }, () => ({
      x:  Math.random() * W,
      y:  Math.random() * H,
      r:  Math.random() * 1.4 + 0.4,
      vx: (Math.random() - 0.5) * 0.28,
      vy: (Math.random() - 0.5) * 0.28,
      a:  Math.random() * 0.32 + 0.08,
    }));
  }

  function drawStatic() {
    ctx.clearRect(0, 0, W, H);
    [[W * 0.15, H * 0.25, W * 0.42, 'rgba(217,70,239,0.08)'],
     [W * 0.85, H * 0.75, W * 0.38, 'rgba(192,38,211,0.06)']].forEach(([x,y,r,c]) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, c); g.addColorStop(1, 'transparent');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    });
  }

  function drawFrame(t) {
    if (document.hidden) { bgAnimFrame = null; return; }
    ctx.clearRect(0, 0, W, H);

    // Slowly drifting radial gradient orbs — scientific aurora effect
    const ox = Math.sin(t * 0.00024) * W * 0.055;
    const oy = Math.cos(t * 0.00017) * H * 0.055;
    [
      [W * 0.12 + ox,        H * 0.22 + oy,        W * 0.44, 'rgba(217,70,239,0.07)'  ],
      [W * 0.88 - ox * 0.7,  H * 0.78 - oy * 0.5,  W * 0.38, 'rgba(192,38,211,0.055)' ],
      [W * 0.5  + ox * 0.4,  H * 0.5  - oy * 0.3,  W * 0.32, 'rgba(168,85,247,0.042)' ],
      [W * 0.75 - ox * 0.3,  H * 0.15 + oy * 0.55, W * 0.27, 'rgba(236,72,153,0.034)' ],
    ].forEach(([x, y, r, c]) => {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, c); g.addColorStop(1, 'transparent');
      ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    });

    if (!particles) { bgAnimFrame = requestAnimationFrame(drawFrame); return; }

    // Connecting lines between nearby particles — scientific node network
    const linkDist = 165;
    for (let i = 0; i < particles.length; i++) {
      const pi = particles[i];
      for (let j = i + 1; j < particles.length; j++) {
        const pj = particles[j];
        const dx = pi.x - pj.x, dy = pi.y - pj.y;
        const d2 = dx * dx + dy * dy;
        if (d2 < linkDist * linkDist) {
          const fade = 1 - Math.sqrt(d2) / linkDist;
          ctx.beginPath();
          ctx.moveTo(pi.x, pi.y); ctx.lineTo(pj.x, pj.y);
          ctx.strokeStyle = `rgba(217,70,239,${0.08 * fade})`;
          ctx.lineWidth = 0.6;
          ctx.stroke();
        }
      }
    }

    // Drift and wrap particles
    particles.forEach(p => {
      p.x += p.vx; p.y += p.vy;
      if (p.x < -4) p.x = W + 4; else if (p.x > W + 4) p.x = -4;
      if (p.y < -4) p.y = H + 4; else if (p.y > H + 4) p.y = -4;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(217,70,239,${p.a})`;
      ctx.fill();
    });

    bgAnimFrame = requestAnimationFrame(drawFrame);
  }

  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !reduced && bgAnimFrame === null) {
      bgAnimFrame = requestAnimationFrame(drawFrame);
    }
  });

  resize();
  if (!reduced) bgAnimFrame = requestAnimationFrame(drawFrame);
}

/* =============================================================================
   12B. SAPT NETWORK CONNECTION
   Uses navigator.onLine to simulate instrument connection.
   No Bluetooth, no device scanning, no external requests.
   ============================================================================= */

function openConnectionModal() {
  // Ignore taps while check is in progress
  if (SAPTNetwork.connectionState === 'checking') return;

  // Already connected → show compact status modal
  if (SAPTNetwork.connectionState === 'connected') {
    showSaptModal('status');
    return;
  }

  // Begin the checking sequence
  SAPTNetwork.connectionState = 'checking';
  updateConnectionUI();
  showSaptModal('checking');

  // 900–1300 ms realistic delay, then evaluate navigator.onLine
  const delay = 900 + Math.random() * 400;
  setTimeout(() => {
    if (SAPTNetwork.isOnline()) {
      showSaptModal('connected');
    } else {
      SAPTNetwork.connectionState = 'offline';
      updateConnectionUI();
      showSaptModal('error');
    }
  }, delay);
}

function showSaptModal(phase) {
  const overlay = document.getElementById('saptModal');
  if (!overlay) return;
  overlay.style.display = 'flex';
  requestAnimationFrame(() => overlay.classList.add('visible'));

  ['modalChecking', 'modalError', 'modalConnected', 'modalStatus'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });

  const phaseMap = {
    checking:  'modalChecking',
    error:     'modalError',
    connected: 'modalConnected',
    status:    'modalStatus',
  };
  const target = document.getElementById(phaseMap[phase]);
  if (target) {
    target.style.display = 'flex';
    const focusable = target.querySelector('button, [tabindex]');
    if (focusable) setTimeout(() => focusable.focus(), 50);
  }
}

function closeSaptModal() {
  const overlay = document.getElementById('saptModal');
  if (!overlay) return;
  overlay.classList.remove('visible');
  setTimeout(() => { overlay.style.display = 'none'; }, 260);
}

function completeConnection() {
  SAPTNetwork.connectionState = 'connected';
  closeSaptModal();
  updateConnectionUI();
  showToast('SAPT-01 connection ready.', 'success');
}

function resetConnection(opts) {
  SAPTNetwork.connectionState = 'offline';
  updateConnectionUI();
  if (opts && opts.toast) showToast(opts.toast, opts.toastType || 'info');
}

function disconnectSapt() {
  closeSaptModal();
  resetConnection({ toast: 'SAPT connection cleared.', toastType: 'info' });
}

function handleDeviceOnline() {
  // Network restored — user must still press Connect; just refresh badge text
  updateStatusBadge();
}

function handleDeviceOffline() {
  // Network lost — drop connection state back to offline
  if (SAPTNetwork.connectionState !== 'offline') {
    closeSaptModal();
    resetConnection({ toast: 'Network lost. SAPT connection cleared.', toastType: 'warning' });
  }
}

function updateConnectionUI() {
  const btn     = document.getElementById('btnBluetooth');
  const btnText = document.getElementById('btnBluetoothText');
  if (!btn || !btnText) return;

  btn.disabled = false;
  btn.classList.remove('btn-teal', 'btn-success');

  if (SAPTNetwork.connectionState === 'connected') {
    btn.classList.add('btn-teal');
    btnText.textContent = 'SAPT Connected';
  } else if (SAPTNetwork.connectionState === 'checking') {
    btn.classList.add('btn-success');
    btn.disabled = true;
    btnText.textContent = 'Checking Connection…';
  } else {
    btn.classList.add('btn-success');
    btnText.textContent = 'Connect to SAPT';
  }

  updateStatusBadge();
}

function updateStatusBadge() {
  const badge      = document.getElementById('connectionStatusBadge');
  const statusText = document.getElementById('connectionStatusText');
  const simBadge   = document.getElementById('simActiveBadge');
  if (!badge || !statusText) return;

  const demoRunning = state.titration.running;
  const cs          = SAPTNetwork.connectionState;

  if (cs === 'connected' && demoRunning) {
    badge.className        = 'connection-status-badge badge-connected';
    statusText.textContent = 'SAPT Ready · Demonstration Running';
  } else if (cs === 'connected') {
    badge.className        = 'connection-status-badge badge-connected';
    statusText.textContent = 'SAPT Connection Ready';
  } else if (cs === 'checking') {
    badge.className        = 'connection-status-badge badge-demo';
    statusText.textContent = 'Checking SAPT Connection…';
  } else if (demoRunning) {
    badge.className        = 'connection-status-badge badge-demo';
    statusText.textContent = 'Demonstration Running';
  } else {
    badge.className        = 'connection-status-badge badge-offline';
    statusText.textContent = 'SAPT Offline';
  }

  if (simBadge) simBadge.style.display = demoRunning ? '' : 'none';
}


/* =============================================================================
   12. EVENT LISTENER REGISTRATION
   ============================================================================= */

document.addEventListener('DOMContentLoaded', () => {

  // ── Theme setup ──────────────────────────────────────────────────────────
  const savedTheme = loadTheme();
  document.documentElement.setAttribute('data-theme', savedTheme);
  state.theme = savedTheme;
  updateThemeIcons(savedTheme);

  // ── Navigation ────────────────────────────────────────────────────────────
  document.querySelectorAll('.nav-item').forEach(link => {
    link.addEventListener('click', e => {
      e.preventDefault();
      const section = link.getAttribute('data-section');
      if (section) navigate(section);
    });
  });

  // ── Mobile hamburger ──────────────────────────────────────────────────────
  document.getElementById('hamburgerBtn')?.addEventListener('click', () => {
    const sidebar = document.getElementById('sidebar');
    if (!sidebar) return;
    if (sidebar.classList.contains('open')) closeSidebar();
    else openSidebar();
  });

  document.getElementById('sidebarOverlay')?.addEventListener('click', closeSidebar);

  // ── Theme toggles ─────────────────────────────────────────────────────────
  document.getElementById('themeToggle')?.addEventListener('click', toggleTheme);
  document.getElementById('themeToggleMobile')?.addEventListener('click', toggleTheme);

  // ── Dashboard ─────────────────────────────────────────────────────────────
  seedRecentRuns();
  initDashChart();

  document.getElementById('btnStartNew')?.addEventListener('click', () => navigate('live-titration'));
  document.getElementById('btnLoadSample')?.addEventListener('click', () => {
    loadSampleTrial();
    navigate('data-analysis');
  });

  // ── Live Titration controls ───────────────────────────────────────────────
  // (liveChart initialized lazily in navigate() to avoid 0-px sizing in hidden section)

  document.getElementById('btnStart')?.addEventListener('click', startTitration);
  document.getElementById('btnPause')?.addEventListener('click', pauseTitration);
  document.getElementById('btnResume')?.addEventListener('click', resumeTitration);
  document.getElementById('btnStop')?.addEventListener('click', stopTitration);
  document.getElementById('btnReverse')?.addEventListener('click', reverseManual);
  document.getElementById('btnReset')?.addEventListener('click', resetTitration);
  document.getElementById('btnExportLive')?.addEventListener('click', () => exportCSV(state.titration.data));

  // Titration mode changes analyte/titrant type defaults
  document.getElementById('titrationMode')?.addEventListener('change', e => {
    const mode = e.target.value;
    const analyteEl  = document.getElementById('analyteType');
    const titrantEl  = document.getElementById('titrantType');
    const targetPHEl = document.getElementById('targetPH');
    const modeMap = {
      'sa-sb': { analyte: 'HCl',  titrant: 'NaOH', pH: '7.0' },
      'wa-sb': { analyte: 'AcOH', titrant: 'NaOH', pH: '8.8' },
      'sa-wb': { analyte: 'HCl',  titrant: 'NH3',  pH: '5.1' },
      'ww':    { analyte: 'AcOH', titrant: 'NH3',  pH: '7.0' },
    };
    const m = modeMap[mode];
    if (m && analyteEl) analyteEl.value  = m.analyte;
    if (m && titrantEl) titrantEl.value  = m.titrant;
    if (m && targetPHEl) targetPHEl.value = m.pH;
  });

  // ── Data Analysis controls ────────────────────────────────────────────────
  document.getElementById('btnLoadExample')?.addEventListener('click', loadExampleDataset);
  document.getElementById('btnExportCSV')?.addEventListener('click', () => exportCSV(state.analysisData));
  document.getElementById('btnClearData')?.addEventListener('click', clearAnalysisData);
  document.getElementById('btnCalcPHAtVol')?.addEventListener('click', calcPHAtVol);
  document.getElementById('btnCalcMolarMass')?.addEventListener('click', calcMolarMass);
  document.getElementById('btnCalcError')?.addEventListener('click', calcPercentError);
  document.getElementById('btnRunRegression')?.addEventListener('click', runRegression);

  // Chart display toggles
  document.getElementById('toggleRawPoints')?.addEventListener('change', e => {
    if (!window._analysisChart) return;
    window._analysisChart.data.datasets[0].pointRadius = e.target.checked ? 2 : 0;
    window._analysisChart.update();
  });
  document.getElementById('toggleBufferRegion')?.addEventListener('change', e => {
    if (!window._analysisChart) return;
    window._analysisChart.data.datasets[0].fill = e.target.checked;
    window._analysisChart.update();
  });
  document.getElementById('toggleDerivative')?.addEventListener('change', e => {
    const derivCard = document.getElementById('derivativeChart')?.closest('.card');
    const grid = document.querySelector('.analysis-charts-grid');
    if (derivCard) derivCard.style.display = e.target.checked ? '' : 'none';
    if (grid) grid.style.gridTemplateColumns = e.target.checked ? '' : '1fr';
  });

  // ── Calibration controls ─────────────────────────────────────────────────
  document.getElementById('btnCalculateCal')?.addEventListener('click', calculateCalibration);
  document.getElementById('btnSaveCal')?.addEventListener('click', saveCalibration);
  document.getElementById('btnLoadCal')?.addEventListener('click', loadCalibration);

  // Calibration checklist auto-checks
  document.querySelectorAll('.checklist-item input').forEach(cb => {
    cb.addEventListener('change', () => {
      const allChecked = [...document.querySelectorAll('.checklist-item input')].every(c => c.checked);
      if (allChecked) showToast('All calibration steps complete!', 'success');
    });
  });

  // Keyboard navigation
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      const overlay = document.getElementById('saptModal');
      if (overlay && overlay.style.display !== 'none') {
        // Don't close while the network check is in progress
        if (SAPTNetwork.connectionState !== 'checking') closeSaptModal();
      } else {
        closeSidebar();
      }
    }
  });

  // ── Animated background ───────────────────────────────────────────────────
  initBackground();

  // ── SAPT network connection modal ─────────────────────────────────────────
  updateConnectionUI(); // sets initial button text and "SAPT Offline" badge

  document.getElementById('btnBluetooth')?.addEventListener('click', openConnectionModal);
  document.getElementById('btnContinueDash')?.addEventListener('click', completeConnection);
  document.getElementById('btnCloseError')?.addEventListener('click', closeSaptModal);
  document.getElementById('btnDisconnect')?.addEventListener('click', disconnectSapt);
  document.getElementById('saptModalClose')?.addEventListener('click', closeSaptModal);
  document.getElementById('saptModal')?.addEventListener('click', e => {
    if (e.target.id === 'saptModal') {
      // Prevent closing while the network check is still running
      if (SAPTNetwork.connectionState !== 'checking') closeSaptModal();
    }
  });

  // React to the browser going online/offline while the app is open
  window.addEventListener('online',  handleDeviceOnline);
  window.addEventListener('offline', handleDeviceOffline);

  // Welcome toast
  setTimeout(() => {
    showToast('SAPT Analytics loaded. Demo data active.', 'info', 3000);
  }, 600);

});
