import './style.css';
import {
  CHAIN_ITEMS,
  CHAIN_NAMES,
  CHAIN_ORDER,
  EXPANSION_WINGS,
  ITEMS,
  SYNERGIES,
  SYNERGY_MAP,
  t,
} from './game/data';
import { CloudboxEngine } from './game/engine';
import { loadAllSprites } from './game/sprites';

async function bootstrap(): Promise<void> {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  const appEl = document.getElementById('app')!;

  const coinCountEl = document.getElementById('coin-count')!;
  const starCountEl = document.getElementById('star-count')!;
  const synergyCountEl = document.getElementById('synergy-count')!;

  const orderCardEl = document.getElementById('order-card')!;
  const orderReqsEl = document.getElementById('order-reqs')!;
  const orderRewardsEl = document.getElementById('order-rewards')!;
  const btnClaimOrder = document.getElementById('btn-claim-order')!;

  const traySlotsEl = document.getElementById('tray-slots')!;
  const btnCapsule = document.getElementById('btn-capsule')!;
  const capsuleBadgeEl = document.getElementById('capsule-badge')!;
  const btnSell = document.getElementById('btn-sell')!;

  const btnTime = document.getElementById('btn-time')!;
  const btnBook = document.getElementById('btn-book')!;
  const bookBadgeEl = document.getElementById('book-badge')!;
  const btnSound = document.getElementById('btn-sound')!;
  const btnPhoto = document.getElementById('btn-photo')!;
  const btnExitPhoto = document.getElementById('btn-exit-photo')!;

  const bookModal = document.getElementById('book-modal')!;
  const bookTitleEl = document.getElementById('book-title')!;
  const btnLang = document.getElementById('btn-lang')!;
  const btnReset = document.getElementById('btn-reset')!;
  const btnCloseBook = document.getElementById('btn-close-book')!;
  const tabSynergies = document.getElementById('tab-synergies')!;
  const tabChains = document.getElementById('tab-chains')!;
  const bookContentEl = document.getElementById('book-content')!;

  const sprites = await loadAllSprites();

  let activeBookTab: 'synergies' | 'chains' = 'synergies';
  let engine!: CloudboxEngine;

  const renderBook = () => {
    const lang = engine.lang;
    bookTitleEl.textContent = t('bookTitle', lang);
    tabSynergies.textContent = t('tabSynergies', lang);
    tabChains.textContent = t('tabChains', lang);
    btnLang.textContent = lang.toUpperCase();
    tabSynergies.classList.toggle('active', activeBookTab === 'synergies');
    tabChains.classList.toggle('active', activeBookTab === 'chains');

    if (activeBookTab === 'synergies') {
      bookContentEl.innerHTML = SYNERGIES.map((syn) => {
        const discovered = engine.discoveredSynergies.has(syn.id);
        const itemA = ITEMS[syn.itemA[0]];
        const itemB = ITEMS[syn.itemB[0]];
        return `
          <div class="syn-row ${discovered ? '' : 'locked'}">
            <div class="syn-pair">
              <img src="./sprites/${itemA.sprite}.png" alt="${itemA.name[lang]}" />
              <span>+</span>
              <img src="./sprites/${itemB.sprite}.png" alt="${itemB.name[lang]}" />
            </div>
            <div class="syn-info">
              <div class="syn-name">
                ${syn.icon} ${syn.name[lang]}
                ${discovered ? `<span class="syn-badge">${t('discovered', lang)}</span>` : ''}
              </div>
              <div class="syn-desc">
                ${syn.desc[lang]} <strong>(+${syn.bonusIncomePerMin}${t('perMin', lang)})</strong>
              </div>
            </div>
          </div>
        `;
      }).join('');
    } else {
      bookContentEl.innerHTML = CHAIN_ORDER.map((chain) => {
        const meta = CHAIN_NAMES[chain];
        const itemsHtml = CHAIN_ITEMS[chain]
          .map((id) => {
            const def = ITEMS[id];
            const unlocked = engine.discoveredItems.has(id);
            return `
              <div class="chain-item ${unlocked ? '' : 'locked'}">
                <img src="./sprites/${def.sprite}.png" alt="${def.name[lang]}" />
                <div class="chain-item-name">${unlocked ? def.name[lang] : '???'}</div>
              </div>
            `;
          })
          .join('');
        return `
          <div class="chain-box">
            <div class="chain-title">${meta.icon} ${meta[lang]}</div>
            <div class="chain-grid">${itemsHtml}</div>
          </div>
        `;
      }).join('');
    }
  };

  const renderHud = () => {
    coinCountEl.textContent = String(engine.coins);
    starCountEl.textContent = String(engine.stars);
    synergyCountEl.textContent = String(engine.activeSynergies.length);

    const timeIcons = { day: '☀️', sunset: '🌇', night: '🌙' };
    btnTime.textContent = timeIcons[engine.timeOfDay];
    btnSound.textContent = engine.audio.enabled ? '🔊' : '🔇';
    bookBadgeEl.classList.toggle('hidden', !engine.unreadDiscovery);

    appEl.classList.toggle('photo-mode', engine.photoMode);
    btnExitPhoto.classList.toggle('hidden', !engine.photoMode);

    // Pure Icon-First Visual Order Pill!
    const order = engine.getCurrentOrder();
    const progress = engine.getRequirementProgress(order);
    const ready = progress.every((p) => p.met);

    orderCardEl.classList.toggle('ready', ready);
    btnClaimOrder.classList.toggle('hidden', !ready);

    orderReqsEl.innerHTML = order.reqs
      .map((req, idx) => {
        const pr = progress[idx];
        if (req.type === 'item' && req.itemId) {
          const def = ITEMS[req.itemId];
          return `
            <div class="req-visual ${pr.met ? 'met' : ''}">
              <img src="./sprites/${def.sprite}.png" alt="" />
              <span>${pr.met ? '✓' : `${pr.have}/${pr.need}`}</span>
            </div>
          `;
        } else if (req.type === 'synergy' && req.synergyId) {
          const syn = SYNERGY_MAP[req.synergyId];
          const a = ITEMS[syn.itemA[0]];
          const b = ITEMS[syn.itemB[0]];
          return `
            <div class="req-visual ${pr.met ? 'met' : ''}">
              <img src="./sprites/${a.sprite}.png" alt="" />
              <span class="req-plus">+</span>
              <img src="./sprites/${b.sprite}.png" alt="" />
              <span>${pr.met ? '✓' : '✨'}</span>
            </div>
          `;
        }
        return '';
      })
      .join('');

    // Show coin reward + side-wing expansion reward badge (`🏝️ +3`) visually!
    const nextWing =
      engine.unlockedWings < EXPANSION_WINGS.length ? EXPANSION_WINGS[engine.unlockedWings] : null;
    orderRewardsEl.innerHTML = `
      <span class="reward-tag">🪙 ${order.coinReward}</span>
      ${nextWing ? `<span class="reward-tag wing">🏝️ +${nextWing.tiles.length}</span>` : `<span class="reward-tag">⭐ +${order.starReward}</span>`}
    `;

    // Cloud Tray Slots (Zero text! Just toy sprites & subtle level dots)
    traySlotsEl.innerHTML = '';
    engine.tray.forEach((slot, idx) => {
      const div = document.createElement('div');
      div.className = 'tray-slot' + (slot ? (slot.isCrate ? ' crate' : '') : ' empty');
      if (slot) {
        const def = ITEMS[slot.itemId];
        if (slot.isCrate) {
          div.innerHTML = `<img src="./sprites/cloud_crate.png" alt="" />`;
          div.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            engine.openTrayCrate(idx);
          });
        } else {
          const dots = Array.from({ length: def.level }, () => '<span class="slot-dot"></span>').join('');
          div.innerHTML = `
            <img src="./sprites/${def.sprite}.png" alt="" />
            <div class="slot-dots">${dots}</div>
          `;
          div.addEventListener('pointerdown', (e) => {
            e.preventDefault();
            engine.startDragFromTray(idx, e.clientX, e.clientY);
          });
        }
      }
      traySlotsEl.appendChild(div);
    });

    // Capsule Drop Button Badge (Pure numeric/coin badge)
    if (engine.freeCapsules > 0) {
      capsuleBadgeEl.textContent = `+${engine.freeCapsules}`;
      capsuleBadgeEl.className = 'capsule-badge free';
    } else {
      capsuleBadgeEl.textContent = `🪙${engine.capsuleCost}`;
      capsuleBadgeEl.className = 'capsule-badge paid';
    }

    if (!bookModal.classList.contains('hidden')) {
      renderBook();
    }
  };

  engine = new CloudboxEngine(canvas, sprites, {
    onStateChange: renderHud,
    onHighlightOrder: () => {
      orderCardEl.classList.remove('nudge');
      void orderCardEl.offsetWidth;
      orderCardEl.classList.add('nudge');
    },
  });

  engine.setSellElement(btnSell);

  btnCapsule.addEventListener('click', () => engine.buyOrDropCapsule());
  btnClaimOrder.addEventListener('click', () => engine.claimCurrentOrder());
  btnTime.addEventListener('click', () => engine.cycleTimeOfDay());
  btnSound.addEventListener('click', () => engine.toggleSound());
  btnPhoto.addEventListener('click', () => engine.togglePhotoMode(true));
  btnExitPhoto.addEventListener('click', () => engine.togglePhotoMode(false));

  btnBook.addEventListener('click', () => {
    engine.unreadDiscovery = false;
    engine.audio.playPickup();
    bookModal.classList.remove('hidden');
    renderBook();
    renderHud();
  });
  btnCloseBook.addEventListener('click', () => bookModal.classList.add('hidden'));
  bookModal.addEventListener('click', (e) => {
    if (e.target === bookModal) bookModal.classList.add('hidden');
  });
  tabSynergies.addEventListener('click', () => {
    activeBookTab = 'synergies';
    engine.audio.playPickup();
    renderBook();
  });
  tabChains.addEventListener('click', () => {
    activeBookTab = 'chains';
    engine.audio.playPickup();
    renderBook();
  });
  btnLang.addEventListener('click', () => {
    engine.toggleLang();
    renderBook();
  });
  btnReset.addEventListener('click', () => {
    engine.resetIsland();
    bookModal.classList.add('hidden');
  });

  renderHud();
  engine.start();
}

bootstrap();
