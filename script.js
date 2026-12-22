(() => {
  // ============ RÉGLAGES À MODIFIER ============
  const FRAME_COUNT = 234;                          // total d'images (affiché par extract.sh)
  const SCENE_STARTS = [1, 40, 79, 118, 157, 196];  // début de chaque scène (scenes.txt)
  const SCROLL_PER_FRAME = 18;                      // pixels de scroll par image : plus grand = plus lent
  const FADE = 3;                                   // images de fondu entre deux scènes
  const SMOOTHING = 0.16;                           // 0.05 = très doux, 1 = aucun lissage
  const FOLDER_DESKTOP = 'frames_1280';
  const FOLDER_MOBILE = 'frames_720';
  const MOBILE_MAX = 768;                           // largeur d'écran considérée comme mobile
  const WHATSAPP_NUMBER = '237600000000';           // à remplacer : indicatif pays + numéro, sans + ni espaces
  // =============================================

  const STARTS = SCENE_STARTS.map(n => n - 1);      // en base 0
  const LAST = FRAME_COUNT - 1;
  const folder = window.matchMedia(`(max-width: ${MOBILE_MAX}px)`).matches ? FOLDER_MOBILE : FOLDER_DESKTOP;
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const src = i => `${folder}/frame_${String(i + 1).padStart(4, '0')}.webp`;
  const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

  const $ = id => document.getElementById(id);
  const canvas = $('screen');
  const ctx = canvas.getContext('2d');
  const stage = $('stage');
  const header = $('site-header');
  const captions = [...document.querySelectorAll('[data-caption]')];
  const gauge = $('gauge');
  const gaugeItems = [...document.querySelectorAll('#gauge-list li')];

  const images = new Array(FRAME_COUNT);
  let vw = window.innerWidth;
  let vh = window.innerHeight;
  let current = 0;          // position affichée (peut être décimale, lissée)
  let running = false;
  let inView = true;
  let uiKey = '';

  // ---------- Chargement progressif ----------
  function load(i) {
    return new Promise(resolve => {
      if (images[i]) return resolve();
      const img = new Image();
      img.onload = () => { images[i] = img; resolve(); };
      img.onerror = () => resolve();
      img.src = src(i);
    });
  }

  async function pool(list, limit, onEach) {
    let next = 0, done = 0;
    const worker = async () => {
      while (next < list.length) {
        await load(list[next++]);
        done++;
        if (onEach) onEach(done);
      }
    };
    await Promise.all(Array.from({ length: limit }, worker));
  }

  function nearest(i) {
    for (let d = 0; d < FRAME_COUNT; d++) {
      if (images[i - d]) return i - d;
      if (images[i + d]) return i + d;
    }
    return -1;
  }

  // ---------- Dessin ----------
  function cover(img, alpha) {
    const cw = canvas.width, ch = canvas.height;
    const r = Math.max(cw / img.width, ch / img.height);
    const w = img.width * r, h = img.height * r;
    ctx.globalAlpha = alpha;
    ctx.drawImage(img, (cw - w) / 2, (ch - h) / 2, w, h);
    ctx.globalAlpha = 1;
  }

  function draw(pos) {
    const i = Math.floor(pos);
    const f = pos - i;
    const base = nearest(i);
    if (base < 0) return;
    cover(images[base], 1);

    // mélange avec l'image suivante : le mouvement paraît continu (sauf à un changement de scène)
    if (f > 0.03 && i + 1 <= LAST && !STARTS.includes(i + 1)) {
      const n = nearest(i + 1);
      if (n >= 0 && n !== base) cover(images[n], f);
    }

    // fondu entre deux scènes
    const r = Math.round(pos);
    for (const b of STARTS.slice(1)) {
      if (r >= b - FADE && r < b) {
        const o = nearest(b);
        if (o >= 0) cover(images[o], 0.5 * (r - (b - FADE) + 1) / FADE);
      } else if (r >= b && r < b + FADE) {
        const o = nearest(b - 1);
        if (o >= 0) cover(images[o], 0.5 * (1 - (r - b + 1) / FADE));
      }
    }
  }

  // ---------- Interface liée au défilement ----------
  function sceneOf(r) {
    let s = 0;
    STARTS.forEach((a, k) => { if (r >= a) s = k; });
    return s;
  }

  function updateUI(pos) {
    const r = Math.round(pos);
    const s = sceneOf(r);
    const end = (STARTS[s + 1] ?? FRAME_COUNT) - 1;
    const show = (s === 0 || r >= STARTS[s] + FADE) && (s === STARTS.length - 1 || r <= end - FADE);
    gauge.style.setProperty('--p', (pos / LAST).toFixed(4));
    const key = `${s}-${show}`;
    if (key === uiKey) return;
    uiKey = key;
    captions.forEach((c, k) => c.classList.toggle('visible', k === s && show));
    gaugeItems.forEach((li, k) => li.classList.toggle('is-active', k === s));
  }

  function targetPos() {
    const range = stage.offsetHeight - vh;
    if (range <= 0) return 0;
    const y = clamp(-stage.getBoundingClientRect().top, 0, range);
    return (y / range) * LAST;
  }

  function loop() {
    const target = targetPos();
    const diff = target - current;
    current = (reduceMotion || Math.abs(diff) < 0.004) ? target : current + diff * SMOOTHING;
    draw(current);
    updateUI(current);
    if (Math.abs(target - current) > 0.004) requestAnimationFrame(loop);
    else running = false;
  }

  function kick() {
    if (running || !inView) return;
    running = true;
    requestAnimationFrame(loop);
  }

  // ---------- Mise en page ----------
  function layout() {
    stage.style.height = `${vh + LAST * SCROLL_PER_FRAME}px`;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(vw * dpr);
    canvas.height = Math.round(vh * dpr);
    gaugeItems.forEach((li, k) => { li.style.top = `${(STARTS[k] / LAST) * 100}%`; });
    current = targetPos();
    draw(current);
    updateUI(current);
  }

  let scrollTick = false;
  window.addEventListener('scroll', () => {
    if (scrollTick) return;
    scrollTick = true;
    requestAnimationFrame(() => {
      scrollTick = false;
      header.classList.toggle('is-solid', stage.getBoundingClientRect().bottom < 80);
      kick();
    });
  }, { passive: true });

  window.addEventListener('resize', () => {
    // sur mobile, la barre d'adresse change la hauteur : on ignore ces petits changements
    if (window.innerWidth === vw && Math.abs(window.innerHeight - vh) < 150) return;
    vw = window.innerWidth;
    vh = window.innerHeight;
    layout();
  });

  new IntersectionObserver(entries => {
    inView = entries[0].isIntersecting;
    document.body.classList.toggle('in-stage', inView);
    if (inView) kick();
  }, { threshold: 0 }).observe(stage);

  // ---------- Aller à une scène (règle, menu) ----------
  function goTo(k) {
    const range = stage.offsetHeight - vh;
    const top = k === 0 ? 0 : stage.offsetTop + ((STARTS[k] + FADE + 2) / LAST) * range;
    window.scrollTo({ top, behavior: reduceMotion ? 'auto' : 'smooth' });
  }

  // ---------- Menu plein écran ----------
  const menu = $('menu');
  const menuBtn = $('menu-btn');

  function setMenu(open) {
    menu.classList.toggle('open', open);
    menu.toggleAttribute('inert', !open);
    menu.setAttribute('aria-hidden', String(!open));
    menuBtn.setAttribute('aria-expanded', String(open));
    menuBtn.textContent = open ? 'Close' : 'Menu';
    document.body.classList.toggle('menu-open', open);
    if (open) menu.querySelector('button, a').focus();
  }

  menuBtn.addEventListener('click', () => setMenu(!menu.classList.contains('open')));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menu.classList.contains('open')) { setMenu(false); menuBtn.focus(); }
  });
  menu.querySelectorAll('a').forEach(a => a.addEventListener('click', () => setMenu(false)));

  document.querySelectorAll('[data-goto]').forEach(b => {
    b.addEventListener('click', () => {
      const wasOpen = menu.classList.contains('open');
      if (wasOpen) setMenu(false);
      goTo(Number(b.dataset.goto));
    });
  });

  // ---------- Galerie ----------
  const strip = $('strip');
  const step = () => Math.min(strip.clientWidth * 0.8, 560);
  $('gal-prev').addEventListener('click', () => strip.scrollBy({ left: -step(), behavior: 'smooth' }));
  $('gal-next').addEventListener('click', () => strip.scrollBy({ left: step(), behavior: 'smooth' }));

  // ---------- Formulaire : message WhatsApp prêt à envoyer ----------
  const form = $('booking');
  const err = $('form-error');
  const arrive = $('arrive');
  const depart = $('depart');
  const today = new Date();
  const iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  arrive.min = iso(today);
  depart.min = iso(today);
  arrive.addEventListener('change', () => { if (arrive.value) depart.min = arrive.value; });

  const nice = v => new Date(`${v}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

  form.addEventListener('submit', e => {
    e.preventDefault();
    const name = $('name').value.trim();
    if (!arrive.value || !depart.value) { err.textContent = 'Choose an arrival and a departure date.'; return; }
    if (depart.value <= arrive.value) { err.textContent = 'The departure date must be after the arrival date.'; return; }
    if (!name) { err.textContent = 'Enter your name so the hotel knows who to answer.'; return; }
    err.textContent = '';
    const guests = $('guests').value;
    const text = `Hello Atlantis Kribi, I would like to request a stay from ${nice(arrive.value)} to ${nice(depart.value)} for ${guests} guest${guests === '1' ? '' : 's'}. My name is ${name}.`;
    window.open(`https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
  });

  // ---------- Démarrage ----------
  layout();

  const water = $('water');
  const pct = $('loader-pct');
  const all = Array.from({ length: FRAME_COUNT }, (_, i) => i);
  const phase1 = [...new Set([0, ...STARTS, ...STARTS.map(b => b - 1), LAST, ...all.filter(i => i % 4 === 0)])]
    .filter(i => i >= 0 && i <= LAST);
  const phase2 = all.filter(i => !phase1.includes(i));

  load(0).then(() => { draw(current); updateUI(current); });
  pool(phase1, 6, done => {
    const p = Math.round((done / phase1.length) * 100);
    pct.textContent = p;
    water.style.height = `${p}%`;
  }).then(() => {
    document.body.classList.remove('loading');
    kick();
    draw(current);
    pool(phase2, 4, () => { if (!running) draw(current); });
  });
})();
