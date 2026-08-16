/* ══════════════════════════════════════════════
   HALCYON — interaction layer
   ══════════════════════════════════════════════ */
(function () {
  'use strict';

  const $  = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const REDUCED = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ─────────────────────────────────────────────
     1 · CHROME
     ───────────────────────────────────────────── */
  const chrome = $('#chrome');
  const hint   = $('#scrollHint');

  function onScrollChrome() {
    const y = window.scrollY;
    chrome.classList.toggle('is-solid', y > 80);
    if (hint) hint.classList.toggle('is-gone', y > 260);
  }

  /* ─────────────────────────────────────────────
     2 · SCROLL-SCRUB CHAPTERS
     ───────────────────────────────────────────── */
  const chapters = $$('[data-scrub]').map((el) => {
    const run = parseFloat(el.dataset.run || '300');
    el.style.height = run + 'vh';
    const video = $('video.scrub', el);
    return {
      el, video,
      run,
      p: 0,
      target: 0,
      eased: 0,
      loaded: false,
      seeking: false,
      reveals: $$('[data-reveal]', el).map((n) => ({
        node: n,
        at: parseFloat(n.dataset.at || '0.04'),
      })),
      ticks: $$('[data-tick]', el).map((n) => ({
        node: n,
        at: parseFloat(n.dataset.tick),
      })),
    };
  });

  // Load a chapter's video when it comes within range.
  function considerLoad(ch) {
    if (ch.loaded) return;
    const r = ch.el.getBoundingClientRect();
    const vh = window.innerHeight;
    if (r.top < vh * 2.2 && r.bottom > -vh) {
      ch.loaded = true;
      ch.video.src = ch.video.dataset.src;
      ch.video.load();
    }
  }

  function measure(ch) {
    const r = ch.el.getBoundingClientRect();
    const scrollable = ch.el.offsetHeight - window.innerHeight;
    ch.p = scrollable > 0 ? clamp(-r.top / scrollable, 0, 1) : 0;
    ch.visible = r.top < window.innerHeight && r.bottom > 0;
  }

  function applyReveals(ch) {
    for (const r of ch.reveals) {
      r.node.classList.toggle('is-in', ch.p >= r.at);
    }
    if (ch.ticks.length) {
      let active = -1;
      ch.ticks.forEach((t, i) => { if (ch.p >= t.at) active = i; });
      ch.ticks.forEach((t, i) => t.node.classList.toggle('on', i === active));
    }
  }

  // Seek without queueing: only issue a new seek once the last one settled.
  function driveVideo(ch) {
    const v = ch.video;
    if (!ch.loaded || !v.duration || !isFinite(v.duration)) return;

    ch.target = ch.p * (v.duration - 0.06);

    if (REDUCED) {
      if (!ch.seeking) { ch.seeking = true; v.currentTime = ch.target; }
      return;
    }

    // inertial follow, so the scrub feels weighted rather than 1:1
    ch.eased += (ch.target - ch.eased) * 0.16;
    if (Math.abs(ch.target - ch.eased) < 0.004) ch.eased = ch.target;

    if (!ch.seeking && Math.abs(v.currentTime - ch.eased) > 1 / 60) {
      ch.seeking = true;
      try { v.currentTime = ch.eased; } catch (e) { ch.seeking = false; }
    }
  }

  chapters.forEach((ch) => {
    ch.video.addEventListener('seeked', () => { ch.seeking = false; });
    ch.video.addEventListener('error', () => { ch.seeking = false; });
    ch.video.addEventListener('loadedmetadata', () => {
      ch.eased = ch.p * ch.video.duration;
    });
  });

  /* ─────────────────────────────────────────────
     3 · RENDER LOOP
     ───────────────────────────────────────────── */
  // One continuous rAF. The per-frame cost is four rect reads and a few
  // class toggles; a self-cancelling loop was subtly racing its own
  // visibility state and leaving the easing mid-flight.
  function frame() {
    for (const ch of chapters) {
      considerLoad(ch);
      measure(ch);
      applyReveals(ch);
      if (ch.visible) driveVideo(ch);
    }
    requestAnimationFrame(frame);
  }

  window.addEventListener('scroll', onScrollChrome, { passive: true });
  window.addEventListener('resize', () => {
    chapters.forEach((ch) => { ch.el.style.height = ch.run + 'vh'; });
    sizeStudy();
  });

  onScrollChrome();
  requestAnimationFrame(frame);

  /* ─────────────────────────────────────────────
     4 · SECTION + ITEM REVEALS
     ───────────────────────────────────────────── */
  const io = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) {
        e.target.classList.add('is-in');
        io.unobserve(e.target);
      }
    });
  }, { threshold: 0.14, rootMargin: '0px 0px -8% 0px' });

  $$('.section').forEach((s) => io.observe(s));

  /* ─────────────────────────────────────────────
     5 · FACTS COUNTER
     ───────────────────────────────────────────── */
  const factIO = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      factIO.unobserve(e.target);
      const node = e.target;
      const end = parseFloat(node.dataset.count);
      const dec = (String(node.dataset.count).split('.')[1] || '').length;
      if (REDUCED) return;
      const dur = 1500;
      const t0 = performance.now();
      (function step(now) {
        const k = clamp((now - t0) / dur, 0, 1);
        const e2 = 1 - Math.pow(1 - k, 3);
        const val = end * e2;
        node.textContent = dec
          ? val.toFixed(dec)
          : Math.round(val).toLocaleString('en-US');
        if (k < 1) requestAnimationFrame(step);
      })(t0);
    });
  }, { threshold: 0.5 });

  $$('.fact-n').forEach((n) => factIO.observe(n));

  /* ─────────────────────────────────────────────
     6 · FLOOR SELECTOR
     ───────────────────────────────────────────── */
  const FLOORS = {
    '1': {
      num: '01',
      name: 'The Undercroft',
      area: '3,850',
      beds: 2, baths: 3,
      img: 'assets/floors/floor-1-undercroft.jpg',
      alt: 'Cutaway view of the Undercroft, the lower level of HALCYON',
      blurb: 'Cut into the rock. The cars, the water and the wine live down here, behind two feet of stone, where the sea is something you hear rather than something you look at.',
      rooms: ['Arrival court', 'Four-car gallery', '22-metre lap pool', 'Wellness suite & hammam', 'Cold plunge', 'Wine room — 1,800 bottles', 'Screening room', 'Guest suite I', 'Guest suite II', 'Staff quarters', 'Plant & service'],
    },
    '2': {
      num: '02',
      name: 'The Piano Nobile',
      area: '4,900',
      beds: 1, baths: 2,
      img: 'assets/floors/floor-2-piano-nobile.jpg',
      alt: 'Cutaway view of the Piano Nobile, the main level of HALCYON',
      blurb: 'The living plate. One uninterrupted room from the fireplace wall to the pool coping, with the water on three sides and nothing between you and it but low-iron glass.',
      rooms: ['Great room', 'Open hearth', "Chef's kitchen", 'Scullery & pantry', 'Formal dining — seats 14', 'Library & study', 'Ocean terrace', 'Cantilevered infinity pool', 'Guest suite III', 'Powder room', 'Bar & cellar stair'],
    },
    '3': {
      num: '03',
      name: 'The Crest',
      area: '2,650',
      beds: 3, baths: 3,
      img: 'assets/floors/floor-3-crest.jpg',
      alt: 'Cutaway view of the Crest, the upper level of HALCYON',
      blurb: 'The sleeping plate, set back from the edge and lifted clear of everything else. Three suites, each turned to the water, each with its own square of sky.',
      rooms: ['Primary suite', 'Dressing room — east', 'Dressing room — west', 'Primary bath — carved stone tub', 'Private terrace', 'Morning kitchen', 'Bedroom suite IV', 'Bedroom suite V', 'Roof deck & firepit', 'Linen & service'],
    },
  };

  const fTabs   = $$('.floor-tab');
  const fImg    = $('#floorImg');
  const fCap    = $('#floorCap');
  const fName   = $('#floorName');
  const fStats  = $('#floorStats');
  const fBlurb  = $('#floorBlurb');
  const fRooms  = $('#floorRooms');
  const fPlate  = $('.floor-plate');
  const fMeta   = $('.floor-meta');
  const fPanel  = $('#floor-panel');

  function paintFloor(key, animate) {
    const d = FLOORS[key];
    if (!d) return;

    const write = () => {
      fImg.src = d.img;
      fImg.alt = d.alt;
      fCap.textContent = `Level ${d.num} — ${d.name}`;
      fName.textContent = d.name;
      fStats.innerHTML =
        `<span><b>${d.area}</b> sq ft</span>` +
        `<span><b>${d.beds}</b> bedroom${d.beds === 1 ? '' : 's'}</span>` +
        `<span><b>${d.baths}</b> bath${d.baths === 1 ? '' : 's'}</span>`;
      fBlurb.textContent = d.blurb;
      fRooms.innerHTML = d.rooms.map((r) => `<li>${r}</li>`).join('');
      fPanel.setAttribute('aria-labelledby', 'tab-' + key);
    };

    if (!animate || REDUCED) { write(); return; }

    fPlate.classList.add('is-swapping');
    fMeta.classList.add('is-swapping');
    setTimeout(() => {
      write();
      requestAnimationFrame(() => {
        fPlate.classList.remove('is-swapping');
        fMeta.classList.remove('is-swapping');
      });
    }, 240);
  }

  fTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      if (tab.classList.contains('is-active')) return;
      fTabs.forEach((t) => {
        const on = t === tab;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      paintFloor(tab.dataset.floor, true);
    });
    tab.addEventListener('keydown', (e) => {
      const i = fTabs.indexOf(tab);
      let j = null;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') j = (i + 1) % fTabs.length;
      if (e.key === 'ArrowLeft'  || e.key === 'ArrowUp')   j = (i - 1 + fTabs.length) % fTabs.length;
      if (j === null) return;
      e.preventDefault();
      fTabs[j].focus();
      fTabs[j].click();
    });
  });

  paintFloor('2', false);

  /* ─────────────────────────────────────────────
     7 · GALLERY
     ───────────────────────────────────────────── */
  // Spans are ordered so the auto-placer fills every cell exactly:
  // 4+2 / 4+2 / 3+3 / 2+2+2 / 6
  const GALLERY = [
    { src: 'assets/img/01-arrival.jpg',  cap: 'The headland, golden hour',    cls: 's42' },
    { src: 'assets/gallery/g2.jpg',      cap: 'Approach from the water',      cls: 's21' },
    { src: 'assets/gallery/g1.jpg',      cap: 'Cliff elevation, south',       cls: 's21' },
    { src: 'assets/img/04-inside.jpg',   cap: 'The hearth wall at sunset',    cls: 's32' },
    { src: 'assets/gallery/g4.jpg',      cap: 'Detonation study — plate II',  cls: 's32' },
    { src: 'assets/gallery/g6.jpg',      cap: 'Levels, held apart',           cls: 's21' },
    { src: 'assets/gallery/g8.jpg',      cap: 'Great room, west glass',       cls: 's21' },
    { src: 'assets/gallery/g9.jpg',      cap: 'Travertine, coral light',      cls: 's21' },
    { src: 'assets/gallery/g5.jpg',      cap: 'Detonation study — plate III', cls: 's62' },
  ];

  const gGrid = $('#galleryGrid');
  gGrid.innerHTML = GALLERY.map((g, i) => `
    <figure class="gitem ${g.cls}" data-cap="${g.cap}" style="transition-delay:${(i % 3) * 90}ms">
      <img src="${g.src}" alt="${g.cap} — HALCYON, a fictional property" loading="lazy" decoding="async">
    </figure>`).join('');

  const gIO = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (e.isIntersecting) { e.target.classList.add('is-in'); gIO.unobserve(e.target); }
    });
  }, { threshold: 0.12 });
  $$('.gitem').forEach((n) => gIO.observe(n));

  /* ─────────────────────────────────────────────
     8 · DRAG-TO-TURN EXTERIOR STUDY
     ───────────────────────────────────────────── */
  const FRAME_COUNT = 48;
  const stage   = $('#studyStage');
  const canvas  = $('#studyCanvas');
  const loading = $('#studyLoading');
  const grabTag = $('#studyGrab');
  const bar     = $('#studyBar');
  const ctx     = canvas.getContext('2d');

  const frames = [];
  let framesReady = 0;
  let idx = 0;
  let dragging = false;
  let lastX = 0;
  let hasDragged = false;

  function pad(n) { return String(n).padStart(3, '0'); }

  for (let i = 1; i <= FRAME_COUNT; i++) {
    const im = new Image();
    im.decoding = 'async';
    im.src = `assets/study/f${pad(i)}.jpg`;
    im.onload = () => {
      framesReady++;
      if (framesReady === 1) { sizeStudy(); draw(); }
      if (framesReady === FRAME_COUNT) {
        loading.classList.add('is-gone');
        if (!hasDragged) nudge();
      }
    };
    im.onerror = () => { framesReady++; };
    frames.push(im);
  }

  function sizeStudy() {
    if (!canvas) return;
    const r = stage.getBoundingClientRect();
    if (!r.width) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width  = Math.round(r.width  * dpr);
    canvas.height = Math.round(r.height * dpr);
    draw();
  }

  function draw() {
    const im = frames[((idx % FRAME_COUNT) + FRAME_COUNT) % FRAME_COUNT];
    if (!im || !im.complete || !im.naturalWidth) return;
    const cw = canvas.width, chh = canvas.height;
    const s = Math.max(cw / im.naturalWidth, chh / im.naturalHeight);
    const w = im.naturalWidth * s, h = im.naturalHeight * s;
    ctx.clearRect(0, 0, cw, chh);
    ctx.drawImage(im, (cw - w) / 2, (chh - h) / 2, w, h);

    const pct = (((idx % FRAME_COUNT) + FRAME_COUNT) % FRAME_COUNT) / (FRAME_COUNT - 1);
    bar.style.width = (pct * 100).toFixed(2) + '%';
    stage.setAttribute('aria-valuenow', Math.round(pct * 100));
  }

  function setIdx(n) {
    const next = Math.round(n);
    if (next === idx) return;
    idx = next;
    draw();
  }

  function pointerX(e) {
    return e.touches && e.touches.length ? e.touches[0].clientX : e.clientX;
  }

  function down(e) {
    dragging = true;
    lastX = pointerX(e);
    stage.classList.add('is-dragging');
    if (!hasDragged) { hasDragged = true; grabTag.classList.add('is-gone'); }
  }

  function move(e) {
    if (!dragging) return;
    const x = pointerX(e);
    const dx = x - lastX;
    lastX = x;
    const perFrame = stage.getBoundingClientRect().width / FRAME_COUNT;
    if (!perFrame) return;
    setIdx(idx - dx / perFrame);
    if (e.cancelable && e.touches) e.preventDefault();
  }

  function up() {
    dragging = false;
    stage.classList.remove('is-dragging');
  }

  stage.addEventListener('mousedown', down);
  window.addEventListener('mousemove', move);
  window.addEventListener('mouseup', up);
  stage.addEventListener('touchstart', down, { passive: true });
  stage.addEventListener('touchmove', move, { passive: false });
  window.addEventListener('touchend', up);

  stage.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft')  { setIdx(idx - 1); e.preventDefault(); hasDragged = true; grabTag.classList.add('is-gone'); }
    if (e.key === 'ArrowRight') { setIdx(idx + 1); e.preventDefault(); hasDragged = true; grabTag.classList.add('is-gone'); }
  });

  // one gentle pass when it first becomes visible, so the affordance reads
  function nudge() {
    if (REDUCED) return;
    const nIO = new IntersectionObserver((entries) => {
      entries.forEach((en) => {
        if (!en.isIntersecting) return;
        nIO.disconnect();
        const from = idx, to = idx + 7, t0 = performance.now(), dur = 1600;
        (function step(now) {
          if (hasDragged) return;
          const k = clamp((now - t0) / dur, 0, 1);
          const e2 = k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
          setIdx(from + (to - from) * e2);
          if (k < 1) requestAnimationFrame(step);
        })(t0);
      });
    }, { threshold: 0.4 });
    nIO.observe(stage);
  }

  sizeStudy();

  /* ─────────────────────────────────────────────
     9 · MORTGAGE CALCULATOR
     ───────────────────────────────────────────── */
  const PRICE = 28500000;

  const sDown = $('#sDown'), sRate = $('#sRate'), sTerm = $('#sTerm');
  const oDown = $('#oDown'), oRate = $('#oRate'), oTerm = $('#oTerm');
  const oMonthly = $('#oMonthly'), oDownAmt = $('#oDownAmt'),
        oLoan = $('#oLoan'), oInterest = $('#oInterest'), oTotal = $('#oTotal');

  const usd0 = new Intl.NumberFormat('en-US', {
    style: 'currency', currency: 'USD', maximumFractionDigits: 0,
  });

  function calc() {
    const downPct = parseFloat(sDown.value);
    const ratePct = parseFloat(sRate.value);
    const years   = parseInt(sTerm.value, 10);

    const downAmt = PRICE * (downPct / 100);
    const loan    = PRICE - downAmt;
    const r       = ratePct / 100 / 12;
    const n       = years * 12;

    const monthly = r === 0 ? loan / n : (loan * r) / (1 - Math.pow(1 + r, -n));
    const totalPaid = monthly * n;
    const interest  = totalPaid - loan;

    oDown.textContent = `${downPct}% · ${usd0.format(downAmt)}`;
    oRate.textContent = `${ratePct.toFixed(2)}%`;
    oTerm.textContent = `${years} years`;

    oMonthly.textContent  = usd0.format(monthly);
    oDownAmt.textContent  = usd0.format(downAmt);
    oLoan.textContent     = usd0.format(loan);
    oInterest.textContent = usd0.format(interest);
    oTotal.textContent    = usd0.format(totalPaid + downAmt);
  }

  [sDown, sRate, sTerm].forEach((s) => s.addEventListener('input', calc));
  calc();

  /* ─────────────────────────────────────────────
     10 · PRIVATE VIEWING REQUEST
     ───────────────────────────────────────────── */
  const form      = $('#viewForm');
  const slotBtns  = $$('.slot');
  const slotGroup = $('#slotsGroup');
  const slotErr   = $('#slotError');
  const slotVal   = $('#vSlot');
  const submitBtn = $('#vSubmit');
  const done      = $('#viewDone');
  const doneMsg   = $('#viewDoneMsg');

  function syncBlocked() {
    const blocked = !slotVal.value;
    submitBtn.classList.toggle('is-blocked', blocked);
    submitBtn.setAttribute('aria-disabled', blocked ? 'true' : 'false');
  }

  slotBtns.forEach((b) => {
    b.addEventListener('click', () => {
      slotBtns.forEach((o) => {
        const on = o === b;
        o.classList.toggle('is-picked', on);
        o.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      slotVal.value = b.dataset.slot;
      slotErr.hidden = true;
      slotGroup.classList.remove('has-error');
      syncBlocked();
    });
  });

  syncBlocked();

  // sensible default date: two days out
  const dEl = $('#vDate');
  const d2 = new Date(Date.now() + 2 * 864e5);
  dEl.min = new Date().toISOString().slice(0, 10);
  dEl.value = d2.toISOString().slice(0, 10);

  form.addEventListener('submit', (e) => {
    e.preventDefault();

    // The slot gate: nothing proceeds until a window is chosen.
    if (!slotVal.value) {
      slotErr.hidden = false;
      slotGroup.classList.add('has-error');
      slotGroup.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'center' });
      slotBtns[0].focus();
      return;
    }

    let bad = null;
    [['#vName', 'name'], ['#vEmail', 'email'], ['#vDate', 'date']].forEach(([sel]) => {
      const el = $(sel);
      const ok = el.value.trim() !== '' && el.checkValidity();
      el.closest('.field').classList.toggle('has-error', !ok);
      if (!ok && !bad) bad = el;
    });
    if (bad) { bad.focus(); return; }

    const name = $('#vName').value.trim();
    const when = new Date($('#vDate').value + 'T00:00:00');
    const pretty = when.toLocaleDateString('en-US', {
      weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
    });

    doneMsg.textContent =
      `Thank you, ${name}. We have pencilled ${pretty}, ${slotVal.value}, for a private viewing of HALCYON. ` +
      `Because this is a design demonstration, nothing was actually sent — no message left this page, and no one is expecting you.`;

    form.hidden = true;
    done.hidden = false;
    done.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'center' });
  });

  $('#viewReset').addEventListener('click', () => {
    form.reset();
    slotBtns.forEach((o) => { o.classList.remove('is-picked'); o.setAttribute('aria-pressed', 'false'); });
    slotVal.value = '';
    dEl.value = d2.toISOString().slice(0, 10);
    $$('.field').forEach((f) => f.classList.remove('has-error'));
    syncBlocked();
    done.hidden = true;
    form.hidden = false;
    form.scrollIntoView({ behavior: REDUCED ? 'auto' : 'smooth', block: 'center' });
  });

  /* ─────────────────────────────────────────────
     11 · MISC
     ───────────────────────────────────────────── */
  $('#year').textContent = new Date().getFullYear();

  // The corner badge is a running disclosure; once the full disclaimer is
  // on screen it has nothing left to say, so it fades out of the way.
  const badge = $('.fiction-badge');
  const discl = $('.disclaimer');
  if (badge && discl) {
    new IntersectionObserver((entries) => {
      entries.forEach((e) => badge.classList.toggle('is-gone', e.isIntersecting));
    }, { threshold: 0.08 }).observe(discl);
  }
})();
