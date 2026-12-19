"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const {decks, scenes} = tourData;
  const viewport = $("window"), cube = $("cube"), viewer = $("viewer");
  const plan = $("plan"), stops = $("stops"), choice = $("deckChoice");
  const jump = $("jump"), spot = $("hotspot"), status = $("loading");
  const deg = Math.PI / 180;
  const limit = (x, lo, hi) => Math.max(lo, Math.min(x, hi));
  const number = i => String(i + 1).padStart(2, "0");
  const faces = { f:"rotateY(0deg)", r:"rotateY(-90deg)", b:"rotateY(180deg)",
                  l:"rotateY(90deg)", u:"rotateX(-90deg)", d:"rotateX(90deg)" };
  let index = 0, generation = 0, yaw, pitch, zoom, focal, drag, distance = 0;
  let ready = false, running = false, previousTime = 0, animation;
  const scene = () => scenes[index];
  const deck = () => decks.find(d => d.id === scene().deck);
  const on = (id, fn) => $(id).addEventListener("click", fn);
  const icon = (id, ref) => $(id).querySelector("use").setAttribute("href", "#" + ref);

  function draw() {
    const w = viewport.clientWidth, h = viewport.clientHeight;
    focal = Math.max(w * .47, h * .52) * zoom;
    // Project each face separately to avoid clipping at intersecting 3D layers.
    const camera = `perspective(${focal}px) translateZ(${focal}px) rotateX(${-pitch}deg) rotateY(${yaw}deg)`;
    for (const img of cube.children) img.style.transform = camera + " " + img.dataset.face;
    $("in").disabled = zoom >= 3;
    $("out").disabled = zoom <= .75;
    // Black pole patches are part of the saved images. Keep the originals intact.
    const downGap = pitch >= 65 && scene().id !== 5;
    const upGap = pitch <= -65 && [46, 55, 61].includes(scene().id);
    const offset = Math.tan((90 - Math.abs(pitch)) * deg) * focal;
    $("gap").hidden = !ready || !(upGap || downGap) || offset > h/2 - 78;
    $("gap").style.top = h/2 + Math.sign(pitch)*offset + "px";
    spot.hidden = true;
    if (!ready || scene().id !== 43) return;
    // Hotspot 30. Estimate its direction from the original image coordinates.
    const a = (3995 / 4557 * 360 - yaw) * deg;
    const b = ((1226 / 2095 - .5) * 165.5 - 7.24) * deg;
    const p = pitch * deg;
    const x = Math.sin(a) * Math.cos(b), y = Math.sin(b), z = Math.cos(a) * Math.cos(b);
    const depth = z * Math.cos(p) + y * Math.sin(p);
    if (depth <= 0) return;
    const left = w/2 + focal * x / depth;
    const top = h/2 + focal * (y * Math.cos(p) - z * Math.sin(p)) / depth;
    if (left < 24 || left > w-24 || top < 75 || top > h-72) return;
    spot.style.left = left + "px";
    spot.style.top = top + "px";
    spot.hidden = false;
  }
  function reset() {
    yaw = scene().yaw;
    pitch = scene().pitch;
    zoom = 1;
    distance = 0;
    draw();
  }
  function playing(active) {
    running = active;
    cancelAnimationFrame(animation);
    icon("auto", active ? "pause" : "play");
    $("auto").querySelector("span").textContent = active ? "Pause tour" : "Play tour";
    previousTime = 0;
    if (running) animation = requestAnimationFrame(tick);
  }
  function pause() { if (running) playing(false); }
  function tick(t) {
    if (!running) return;
    if (ready && previousTime && !document.hidden) {
      const step = Math.min((t - previousTime) * .012, 1.2, 360 - distance);
      distance += step;
      yaw += step;
      draw();
      if (distance >= 360) {
        if (index === scenes.length - 1) { distance = 0; pause(); return; }
        show(index + 1, true);
      }
    }
    previousTime = t;
    animation = requestAnimationFrame(tick);
  }
  function button(i, pin) {
    const s = scenes[i], btn = document.createElement("button");
    btn.dataset.stop = i;
    btn.title = s.name;
    btn.setAttribute("aria-label", `${i+1}. ${s.name}`);
    btn.className = pin ? "pin" : "stop";
    if (pin) {
      btn.textContent = i + 1;
      btn.style.left = 100 * s.x / deck().width + "%";
      btn.style.top = 100 * s.y / deck().height + "%";
    } else {
      const badge = document.createElement("span");
      badge.textContent = i + 1;
      btn.append(badge, s.name);
    }
    btn.addEventListener("click", () => {
      if ($("sheet").open) $("sheet").close();
      show(i);
      reveal();
    });
    return btn;
  }
  function reveal() {
    if (window.matchMedia("(max-width: 780px)").matches && viewer.getBoundingClientRect().top < 0)
      viewer.scrollIntoView({block:"start"});
  }
  function updatePlan() {
    const d = deck();
    choice.value = d.id;
    jump.value = index;
    if (plan.dataset.deck !== String(d.id)) {
      plan.dataset.deck = d.id;
      stops.replaceChildren();
      for (const box of [plan, $("bigPlan")]) {
        const img = new Image();
        img.alt = d.name + " layout. Numbered locations are also listed under Viewpoints.";
        img.src = "media/" + d.file;
        box.replaceChildren(img);
      }
      scenes.forEach((s, i) => {
        if (s.deck !== d.id) return;
        plan.append(button(i, true));
        $("bigPlan").append(button(i, true));
        stops.append(button(i, false));
      });
      $("total").textContent = stops.childElementCount + " on this deck";
      $("planTitle").textContent = d.name;
    }
    for (const btn of document.querySelectorAll("[data-stop]")) {
      if (+btn.dataset.stop === index) btn.setAttribute("aria-current","location");
      else btn.removeAttribute("aria-current");
    }
  }
  async function show(i, auto = false) {
    if (!auto) pause();
    drag = null;
    index = (i + scenes.length) % scenes.length;
    const current = ++generation, s = scene();
    ready = false;
    cube.replaceChildren();
    status.hidden = false;
    status.textContent = "Loading panorama";
    $("level").textContent = deck().name;
    $("title").textContent = s.name;
    $("description").textContent = s.description;
    $("counter").textContent = number(index) + " / " + scenes.length;
    $("more").hidden = s.id !== 43;
    updatePlan();
    reset();
    const images = Object.entries(faces).map(([code, rotation]) => {
      const img = new Image();
      img.alt = "";
      img.draggable = false;
      img.src = `media/res-0-${s.id}-${code}-hq.jpg`;
      img.dataset.face = rotation + " translateZ(-512px)";
      return img;
    });
    try {
      await Promise.all(images.map(img => img.decode()));
      if (generation !== current) return;
      cube.replaceChildren(...images);
      cube.dataset.resource = s.id;
      ready = true;
      status.hidden = true;
      $("announce").textContent = `View ${index+1} of ${scenes.length}. ${deck().name}. ${s.name}. ${s.description}`;
      draw();
    } catch {
      if (generation !== current) return;
      pause();
      status.textContent = "Image unavailable. Check the media folder or choose another viewpoint.";
    }
  }
  for (const d of decks) choice.add(new Option(d.name, d.id));
  scenes.forEach((s, i) => jump.add(new Option(number(i) + "   " + s.name, i)));
  choice.addEventListener("change", () => { show(scenes.findIndex(s => s.deck === +choice.value)); reveal(); });
  jump.addEventListener("change", () => { show(+jump.value); reveal(); });
  for (const id of ["back","fsBack"]) on(id, () => show(index - 1));
  for (const id of ["forward","fsForward"]) on(id, () => show(index + 1));
  on("auto", () => { if (ready) playing(!running); });
  on("reset", () => { pause(); reset(); });
  function magnify(ratio) { pause(); zoom = limit(zoom * ratio, .75, 3); draw(); }
  on("out", () => magnify(1/1.2));
  on("in", () => magnify(1.2));
  viewport.addEventListener("pointerdown", e => {
    if (!e.isPrimary || e.button !== 0) return;
    pause();
    viewport.focus({preventScroll:true});
    viewport.setPointerCapture(e.pointerId);
    drag = {id:e.pointerId, x:e.clientX, y:e.clientY, az:yaw, el:pitch};
  });
  viewport.addEventListener("pointermove", e => {
    if (!drag || drag.id !== e.pointerId) return;
    yaw = drag.az - (e.clientX-drag.x)/focal/deg;
    pitch = limit(drag.el - (e.clientY-drag.y)/focal/deg,-90,90);
    distance = 0;
    draw();
  });
  viewport.addEventListener("lostpointercapture", () => { drag = null; });
  viewport.addEventListener("wheel", e => {
    if (document.activeElement !== viewport || e.ctrlKey) return;
    e.preventDefault();
    magnify(e.deltaY < 0 ? 1.1 : 1/1.1);
  }, {passive:false});
  viewport.addEventListener("keydown", e => {
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    switch (e.key) {
      case "ArrowLeft": yaw -= 10; break;
      case "ArrowRight": yaw += 10; break;
      case "ArrowUp": pitch = Math.max(-90,pitch-10); break;
      case "ArrowDown": pitch = Math.min(90,pitch+10); break;
      case "+": case "=": magnify(1.2); break;
      case "-": magnify(1/1.2); break;
      case "Home": reset(); break;
      case "PageDown": show(index+1); break;
      case "PageUp": show(index-1); break;
      default: return;
    }
    pause(); distance = 0; e.preventDefault(); draw();
  });
  function fullLabel() {
    const active = !!document.fullscreenElement || viewer.classList.contains("wide");
    for (const el of document.querySelectorAll("header,.heading,.panel,.below,footer"))
      el.inert = active;
    const label = active ? "Exit full screen" : "Full screen";
    $("full").title = label;
    $("full").setAttribute("aria-label",label);
    icon("full",active ? "restore" : "expand");
    draw();
  }
  on("full", async () => {
    pause();
    if (document.fullscreenElement) await document.exitFullscreen();
    else if (viewer.classList.contains("wide")) viewer.classList.remove("wide");
    else {
      try { await viewer.requestFullscreen(); }
      catch { viewer.classList.add("wide"); }
    }
    fullLabel();
    viewport.focus({preventScroll:true});
  });
  document.addEventListener("fullscreenchange",fullLabel);
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && viewer.classList.contains("wide") && !$("sonar").open) {
      viewer.classList.remove("wide"); fullLabel();
    }
  });
  for (const [id,target] of Object.entries({about:"guide",enlarge:"sheet",hotspot:"sonar",more:"sonar"}))
    on(id, () => { pause(); $(target).showModal();
      if (target === "sheet") {
        const panel = $("bigPlan").parentElement;
        panel.scrollLeft = $("bigPlan").querySelector("[aria-current]").offsetLeft - panel.clientWidth / 2;
      } });
  for (const b of document.querySelectorAll(".dismiss"))
    b.addEventListener("click", () => b.closest("dialog").close());
  new ResizeObserver(draw).observe(viewport);
  show(0);
})();
