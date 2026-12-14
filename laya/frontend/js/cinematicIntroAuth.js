/**
 * Laya Cinematic Opening & Privacy Authentication Experience (Three.js + GSAP)
 *
 * Orchestrates the 6-stage opening sequence using LayaCharacter3D:
 *   Scene 1: Discovering the world (LookAround + golden-hour clearing)
 *   Scene 2: Four destinations (Mountains, Ocean, City, Forests world windows)
 *   Scene 3: Destination convergence (frames smoothly converge + warm particles)
 *   Scene 4: Character reveal (Turn -> Welcome)
 *   Scene 5: Character movement (Walk smoothly to right side of screen)
 *   Auth   : Left-side auth form + right-side character TurnAway -> CloseEyes -> PrivacyIdle
 *   Login  : OpenEyes -> Welcome -> smooth transition to dashboard + full WebGL disposal
 */
(function () {
  const DESTINATION_WINDOWS = [
    {
      id: "mountains",
      label: "Mountains",
      subtitle: "Highland Passes",
      url: "/static/assets/hero-travel.jpg",
      tint: 0x2c4a3e,
    },
    {
      id: "ocean",
      label: "Ocean & Beaches",
      subtitle: "Coastal Horizons",
      url: "/static/assets/dest-goa.jpg",
      tint: 0x204d54,
    },
    {
      id: "city",
      label: "Beautiful City",
      subtitle: "Living Heritage",
      url: "/static/assets/dest-jaipur.jpg",
      tint: 0x5d4632,
    },
    {
      id: "forests",
      label: "Forests & Nature",
      subtitle: "Emerald Valleys",
      url: "/static/assets/dest-munnar.jpg",
      tint: 0x1d3f2f,
    },
  ];

  let activeSession = null;

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  }

  function createPaintedWindowFallback(THREE, title, subtitle, tintHex) {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 440;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      const grad = ctx.createLinearGradient(0, 0, 0, 440);
      grad.addColorStop(0, "#1c3329");
      grad.addColorStop(0.55, `#${tintHex.toString(16).padStart(6, "0")}`);
      grad.addColorStop(1, "#0f1e18");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 640, 440);

      // Soft painted horizon silhouette
      ctx.fillStyle = "rgba(241, 234, 220, 0.14)";
      ctx.beginPath();
      ctx.arc(490, 120, 48, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "rgba(15, 29, 23, 0.72)";
      ctx.beginPath();
      ctx.moveTo(0, 340);
      ctx.lineTo(150, 220);
      ctx.lineTo(310, 300);
      ctx.lineTo(480, 195);
      ctx.lineTo(640, 285);
      ctx.lineTo(640, 440);
      ctx.lineTo(0, 440);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = "#f4efe4";
      ctx.font = "600 30px Georgia, serif";
      ctx.fillText(title, 34, 372);
      ctx.fillStyle = "#dec088";
      ctx.font = "500 18px system-ui, sans-serif";
      ctx.fillText(subtitle, 34, 404);
    }
    const tex = new THREE.CanvasTexture(canvas);
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return tex;
  }

  function loadWindowTexture(THREE, item, disposables) {
    const fallbackTex = createPaintedWindowFallback(THREE, item.label, item.subtitle, item.tint);
    disposables.push(fallbackTex);

    return new Promise((resolve) => {
      const loader = new THREE.TextureLoader();
      let settled = false;
      const done = (tex) => {
        if (settled) return;
        settled = true;
        resolve(tex);
      };
      loader.load(
        item.url,
        (tex) => {
          if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
          tex.needsUpdate = true;
          disposables.push(tex);
          done(tex);
        },
        undefined,
        () => done(fallbackTex)
      );
      window.setTimeout(() => done(fallbackTex), 1800);
    });
  }

  function buildTravelEnvironment(THREE, disposables) {
    const env = new THREE.Group();
    const track = (x) => {
      disposables.push(x);
      return x;
    };

    // Warm dusk clearing ground
    const groundGeo = track(new THREE.CircleGeometry(24, 48));
    const groundMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x171918,
        roughness: 0.94,
        metalness: 0.0,
      })
    );
    const ground = new THREE.Mesh(groundGeo, groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    env.add(ground);

    // Subtle warm sunlit clearing path disc
    const pathGeo = track(new THREE.CircleGeometry(3.2, 36));
    const pathMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x222521,
        roughness: 0.9,
        metalness: 0.0,
      })
    );
    const pathDisc = new THREE.Mesh(pathGeo, pathMat);
    pathDisc.rotation.x = -Math.PI / 2;
    pathDisc.position.y = 0.004;
    pathDisc.receiveShadow = true;
    env.add(pathDisc);

    // Distant layered mountain ridges in soft atmospheric depth
    const ridgeMatFar = track(
      new THREE.MeshStandardMaterial({
        color: 0x1a1d1c,
        roughness: 0.95,
        metalness: 0.0,
      })
    );
    const ridgeMatMid = track(
      new THREE.MeshStandardMaterial({
        color: 0x222724,
        roughness: 0.92,
        metalness: 0.0,
      })
    );
    const coneGeo = track(new THREE.ConeGeometry(3.4, 4.4, 7));

    const ridgeSpecs = [
      { x: -8.5, z: -11.5, sx: 1.5, sy: 1.25, mat: ridgeMatFar },
      { x: -3.2, z: -12.8, sx: 1.8, sy: 1.45, mat: ridgeMatFar },
      { x: 2.8, z: -13.2, sx: 1.9, sy: 1.55, mat: ridgeMatFar },
      { x: 8.6, z: -11.4, sx: 1.6, sy: 1.25, mat: ridgeMatFar },
      { x: -5.8, z: -8.8, sx: 1.2, sy: 0.9, mat: ridgeMatMid },
      { x: 5.5, z: -9.2, sx: 1.3, sy: 0.95, mat: ridgeMatMid },
    ];
    ridgeSpecs.forEach((s) => {
      const m = new THREE.Mesh(coneGeo, s.mat);
      m.position.set(s.x, (4.4 * s.sy) * 0.42, s.z);
      m.scale.set(s.sx, s.sy, 0.9);
      m.rotation.y = 0.35;
      env.add(m);
    });

    // Stylized pine trees framing the scenic horizon
    const trunkGeo = track(new THREE.CylinderGeometry(0.06, 0.09, 0.7, 8));
    const trunkMat = track(new THREE.MeshStandardMaterial({ color: 0x4b3426, roughness: 0.9 }));
    const foliageGeo = track(new THREE.ConeGeometry(0.45, 1.35, 10));
    const foliageMat = track(new THREE.MeshStandardMaterial({ color: 0x2b3a30, roughness: 0.88 }));

    const trees = [];
    const treePositions = [
      [-4.4, -4.6, 1.15],
      [-3.5, -5.8, 0.95],
      [3.9, -4.8, 1.1],
      [4.9, -5.6, 1.25],
      [-5.6, -3.4, 0.9],
      [5.8, -3.5, 0.95],
      [0.4, -7.2, 1.3],
      [-1.8, -6.9, 1.05],
    ];
    treePositions.forEach(([tx, tz, sc], idx) => {
      const tree = new THREE.Group();
      const trunk = new THREE.Mesh(trunkGeo, trunkMat);
      trunk.position.y = 0.35;
      const tier1 = new THREE.Mesh(foliageGeo, foliageMat);
      tier1.position.y = 1.15;
      tier1.castShadow = true;
      const tier2 = new THREE.Mesh(foliageGeo, foliageMat);
      tier2.scale.setScalar(0.75);
      tier2.position.y = 1.8;
      tier2.castShadow = true;
      tree.add(trunk, tier1, tier2);
      tree.position.set(tx, 0, tz);
      tree.scale.setScalar(sc);
      tree.userData.phase = idx * 0.9;
      env.add(tree);
      trees.push(tree);
    });

    // Warm horizon sun glow disc
    const sunGeo = track(new THREE.CircleGeometry(1.4, 32));
    const sunMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xf4cf8b,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      })
    );
    const sunGlow = new THREE.Mesh(sunGeo, sunMat);
    sunGlow.position.set(1.2, 3.2, -13.8);
    env.add(sunGlow);

    // Subtle warm golden atmospheric motes
    const moteCount = 95;
    const motePos = new Float32Array(moteCount * 3);
    const moteBaseY = new Float32Array(moteCount);
    for (let i = 0; i < moteCount; i++) {
      motePos[i * 3] = (Math.random() - 0.5) * 10;
      const y = 0.35 + Math.random() * 3.4;
      motePos[i * 3 + 1] = y;
      moteBaseY[i] = y;
      motePos[i * 3 + 2] = -5 + Math.random() * 6.5;
    }
    const moteGeo = track(new THREE.BufferGeometry());
    moteGeo.setAttribute("position", new THREE.BufferAttribute(motePos, 3));
    const moteMat = track(
      new THREE.PointsMaterial({
        color: 0xf3d194,
        size: 0.045,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
      })
    );
    const motes = new THREE.Points(moteGeo, moteMat);
    env.add(motes);

    return { env, trees, motes, moteGeo, moteBaseY, moteCount };
  }

  function buildDestinationWindows(THREE, loadedItems, isNarrow, disposables) {
    const group = new THREE.Group();
    const track = (x) => {
      disposables.push(x);
      return x;
    };

    const w = isNarrow ? 1.15 : 1.54;
    const h = isNarrow ? 0.8 : 1.06;

    const frameOuterGeo = track(new THREE.BoxGeometry(w + 0.14, h + 0.14, 0.045));
    const backingGeo = track(new THREE.BoxGeometry(w + 0.05, h + 0.05, 0.03));
    const photoGeo = track(new THREE.PlaneGeometry(w, h));
    const brassFrameMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xc8a463,
        roughness: 0.42,
        metalness: 0.45,
        transparent: true,
        opacity: 0,
      })
    );
    const creamInnerMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xf3ecde,
        roughness: 0.72,
        transparent: true,
        opacity: 0,
      })
    );

    const spreadSlots = isNarrow
      ? [
          { x: -1.12, y: 2.35, z: -0.75, ry: 0.18 },
          { x: 1.12, y: 2.35, z: -0.75, ry: -0.18 },
          { x: -1.16, y: 1.18, z: -0.55, ry: 0.2 },
          { x: 1.16, y: 1.18, z: -0.55, ry: -0.2 },
        ]
      : [
          { x: -2.42, y: 2.02, z: -0.95, ry: 0.24 },
          { x: -1.12, y: 2.48, z: -1.35, ry: 0.11 },
          { x: 1.12, y: 2.48, z: -1.35, ry: -0.11 },
          { x: 2.42, y: 2.02, z: -0.95, ry: -0.24 },
        ];

    const windows = loadedItems.map(({ item, tex }, idx) => {
      const card = new THREE.Group();

      const outerMat = brassFrameMat.clone();
      const innerMat = creamInnerMat.clone();
      const photoMat = track(
        new THREE.MeshBasicMaterial({
          map: tex,
          transparent: true,
          opacity: 0,
        })
      );
      track(outerMat);
      track(innerMat);

      const outer = new THREE.Mesh(frameOuterGeo, outerMat);
      outer.position.z = -0.02;
      const inner = new THREE.Mesh(backingGeo, innerMat);
      inner.position.z = -0.005;
      const photo = new THREE.Mesh(photoGeo, photoMat);
      photo.position.z = 0.015;

      card.add(outer, inner, photo);
      const slot = spreadSlots[idx];
      card.position.set(slot.x * 1.45, slot.y + 0.65, slot.z - 2.2);
      card.rotation.y = slot.ry;
      card.scale.setScalar(0.55);
      card.visible = false;
      group.add(card);

      return {
        item,
        card,
        slot,
        outerMat,
        innerMat,
        photoMat,
      };
    });

    // Subtle convergence dust burst particles
    const pCount = 260;
    const pPos = new Float32Array(pCount * 3);
    const pTarget = new Float32Array(pCount * 3);
    for (let i = 0; i < pCount; i++) {
      const win = windows[i % windows.length];
      pPos[i * 3] = win.slot.x + (Math.random() - 0.5) * 0.9;
      pPos[i * 3 + 1] = win.slot.y + (Math.random() - 0.5) * 0.6;
      pPos[i * 3 + 2] = win.slot.z + (Math.random() - 0.5) * 0.4;
      const ang = Math.random() * Math.PI * 2;
      const rad = 0.25 + Math.random() * 0.95;
      pTarget[i * 3] = Math.cos(ang) * rad;
      pTarget[i * 3 + 1] = 1.4 + (Math.random() - 0.5) * 0.85;
      pTarget[i * 3 + 2] = -0.35 + Math.sin(ang) * rad * 0.45;
    }
    const convGeo = track(new THREE.BufferGeometry());
    convGeo.setAttribute("position", new THREE.BufferAttribute(pPos, 3));
    const convMat = track(
      new THREE.PointsMaterial({
        color: 0xe7c582,
        size: 0.055,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      })
    );
    const convParticles = new THREE.Points(convGeo, convMat);
    convParticles.visible = false;
    group.add(convParticles);

    return { group, windows, convParticles, convGeo, convMat, pPos, pTarget, pCount };
  }

  function setCaption(eyebrow, title, subtitle, visible) {
    const wrap = document.getElementById("cinematic-auth-caption");
    const eyeEl = document.getElementById("cinematic-caption-eyebrow");
    const titleEl = document.getElementById("cinematic-caption-title");
    const subEl = document.getElementById("cinematic-caption-sub");
    if (!wrap) return;
    if (eyeEl && eyebrow !== undefined) eyeEl.textContent = eyebrow;
    if (titleEl && title !== undefined) titleEl.textContent = title;
    if (subEl && subtitle !== undefined) subEl.textContent = subtitle;
    wrap.classList.toggle("is-visible", Boolean(visible));
  }

  function updateStageStateUI(mode) {
    const authScreen = document.getElementById("auth-screen");
    const skipBtn = document.getElementById("cinematic-skip-btn");
    if (authScreen) {
      authScreen.classList.toggle("is-cinematic-playing", mode === "intro");
      authScreen.classList.toggle("is-auth-ready", mode === "auth");
    }
    if (skipBtn) skipBtn.hidden = mode !== "intro";
  }

  function activateFallbackAuth() {
    const authScreen = document.getElementById("auth-screen");
    const fallbackWrap = document.getElementById("auth-character-fallback");
    const fallbackImg = document.getElementById("auth-fallback-avatar");
    updateStageStateUI("auth");
    setCaption("", "", "", false);
    if (authScreen) authScreen.classList.add("is-fallback-mode");
    if (fallbackWrap && fallbackImg) {
      const snap = window.LayaCharacter3D?.renderAvatarSnapshot?.(280);
      if (snap) fallbackImg.src = snap;
      fallbackWrap.hidden = false;
    }
  }

  function mount(options = {}) {
    if (activeSession) {
      activeSession.cleanup();
      activeSession = null;
    }

    const canvasWrap = document.getElementById("cinematic-auth-canvas");
    const authScreen = document.getElementById("auth-screen");
    const skipBtn = document.getElementById("cinematic-skip-btn");
    const fallbackWrap = document.getElementById("auth-character-fallback");

    if (!authScreen || !canvasWrap || typeof window.THREE === "undefined" || !window.LayaCharacter3D) {
      activateFallbackAuth();
      return;
    }

    if (prefersReducedMotion()) {
      activateFallbackAuth();
      return;
    }

    const THREE = window.THREE;
    const gsapRef = window.gsap || null;
    const CharMod = window.LayaCharacter3D;
    const STATES = CharMod.STATES;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: "high-performance" });
    } catch (_err) {
      activateFallbackAuth();
      return;
    }

    if (fallbackWrap) fallbackWrap.hidden = true;
    authScreen.classList.remove("is-fallback-mode");

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
    canvasWrap.innerHTML = "";
    canvasWrap.appendChild(renderer.domElement);

    const disposables = [];
    let cancelled = false;
    let disposed = false;
    let rafId = 0;
    let masterTl = null;
    let resizeHandler = null;
    let skipHandler = null;
    let typingIdleTimer = 0;
    let authInputHandler = null;
    let authKeydownHandler = null;
    let authFocusOutHandler = null;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x131615);
    scene.fog = new THREE.FogExp2(0x131615, 0.048);

    const isNarrow = window.innerWidth < 900;
    const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 60);
    camera.position.set(0, 1.55, isNarrow ? 7.2 : 6.0);

    // Warm animated-film golden-hour lighting
    const hemiLight = new THREE.HemisphereLight(0xfff1dc, 0x162b21, 0.95);
    const sunLight = new THREE.DirectionalLight(0xffe4bc, 1.65);
    sunLight.position.set(3.8, 5.5, 4.2);
    sunLight.castShadow = true;
    sunLight.shadow.mapSize.width = 1024;
    sunLight.shadow.mapSize.height = 1024;
    sunLight.shadow.camera.near = 1;
    sunLight.shadow.camera.far = 20;
    sunLight.shadow.camera.left = -5;
    sunLight.shadow.camera.right = 5;
    sunLight.shadow.camera.top = 5;
    sunLight.shadow.camera.bottom = -2;
    const rimLight = new THREE.DirectionalLight(0x88c7aa, 0.55);
    rimLight.position.set(-4.0, 2.8, -3.5);
    scene.add(hemiLight, sunLight, rimLight);

    const envRig = buildTravelEnvironment(THREE, disposables);
    scene.add(envRig.env);

    const charRig = CharMod.createCharacterRig(THREE, disposables);
    const charCtrl = new CharMod.LayaCharacterController(charRig);
    charRig.root.position.set(0, 0, 0.25);
    scene.add(charRig.root);

    const authCharacterX = isNarrow ? 0.0 : 1.38;
    const authCharacterZ = isNarrow ? -0.35 : 0.45;
    const camState = {
      x: 0,
      y: 1.55,
      z: isNarrow ? 7.2 : 6.0,
      lookX: 0,
      lookY: 1.25,
      lookZ: 0.2,
      convProgress: 0,
    };

    const cleanup = () => {
      if (disposed) return;
      disposed = true;
      cancelled = true;
      if (rafId) cancelAnimationFrame(rafId);
      if (typingIdleTimer) {
        window.clearTimeout(typingIdleTimer);
        typingIdleTimer = 0;
      }
      if (masterTl) masterTl.kill();
      if (resizeHandler) window.removeEventListener("resize", resizeHandler);
      if (skipBtn && skipHandler) skipBtn.removeEventListener("click", skipHandler);
      if (authInputHandler) authScreen.removeEventListener("input", authInputHandler);
      if (authKeydownHandler) authScreen.removeEventListener("keydown", authKeydownHandler);
      if (authFocusOutHandler) authScreen.removeEventListener("focusout", authFocusOutHandler);
      disposables.forEach((item) => {
        if (item && typeof item.dispose === "function") item.dispose();
      });
      renderer.dispose();
      canvasWrap.innerHTML = "";
    };

    // Strict privacy gesture: only detects *whether* typing activity is happening inside
    // #auth-screen inputs (never reads .value, length, key names beyond non-typing control
    // filters, or cursor position). Closes eyes while typing; smiles openly when idle.
    const TYPING_IDLE_MS = 1100;
    const IGNORED_KEYS = new Set([
      "Tab",
      "Shift",
      "Control",
      "Alt",
      "Meta",
      "Escape",
      "CapsLock",
      "Enter",
    ]);

    const setAuthTyping = (isTyping) => {
      if (disposed || stageMode !== "auth") return;
      if (typingIdleTimer) {
        window.clearTimeout(typingIdleTimer);
        typingIdleTimer = 0;
      }
      if (isTyping) {
        charCtrl.setState(STATES.PRIVACY_IDLE);
        typingIdleTimer = window.setTimeout(() => {
          typingIdleTimer = 0;
          if (!disposed && stageMode === "auth") {
            charCtrl.setState(STATES.AUTH_SMILE);
          }
        }, TYPING_IDLE_MS);
      } else {
        charCtrl.setState(STATES.AUTH_SMILE);
      }
    };

    authInputHandler = (event) => {
      if (event.target && event.target.tagName === "INPUT") {
        setAuthTyping(true);
      }
    };

    authKeydownHandler = (event) => {
      if (
        event.target &&
        event.target.tagName === "INPUT" &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !IGNORED_KEYS.has(event.key)
      ) {
        setAuthTyping(true);
      }
    };

    authFocusOutHandler = (event) => {
      if (event.target && event.target.tagName === "INPUT") {
        setAuthTyping(false);
      }
    };

    authScreen.addEventListener("input", authInputHandler);
    authScreen.addEventListener("keydown", authKeydownHandler);
    authScreen.addEventListener("focusout", authFocusOutHandler);

    let windowRig = null;
    let stageMode = options.startAtAuth ? "auth" : "intro";

    const enterAuthScene = (instant = false) => {
      stageMode = "auth";
      if (masterTl) {
        masterTl.kill();
        masterTl = null;
      }
      if (windowRig) {
        windowRig.group.visible = false;
      }
      setCaption("", "", "", false);
      updateStageStateUI("auth");

      if (instant || !gsapRef) {
        charRig.root.position.set(authCharacterX, 0, authCharacterZ);
        charRig.root.rotation.y = 0;
        camState.x = isNarrow ? 0 : 0.1;
        camState.y = isNarrow ? 1.48 : 1.36;
        camState.z = isNarrow ? 5.6 : 4.25;
        camState.lookX = isNarrow ? 0 : 0.05;
        camState.lookY = isNarrow ? 1.12 : 1.22;
        camState.lookZ = 0.3;
        charCtrl.setState(STATES.AUTH_SMILE);
        return;
      }

      gsapRef.to(charRig.root.position, {
        x: authCharacterX,
        z: authCharacterZ,
        duration: 0.75,
        ease: "power2.out",
      });
      gsapRef.to(charRig.root.rotation, {
        y: 0,
        duration: 0.65,
        ease: "power2.out",
      });
      gsapRef.to(camState, {
        x: isNarrow ? 0 : 0.1,
        y: isNarrow ? 1.48 : 1.36,
        z: isNarrow ? 5.6 : 4.25,
        lookX: isNarrow ? 0 : 0.05,
        lookY: isNarrow ? 1.12 : 1.22,
        lookZ: 0.3,
        duration: 0.85,
        ease: "power2.inOut",
      });
      charCtrl.setState(STATES.AUTH_SMILE);
    };

    const startIntroSequence = (loadedItems) => {
      if (cancelled) return;
      windowRig = buildDestinationWindows(THREE, loadedItems, isNarrow, disposables);
      scene.add(windowRig.group);

      if (options.startAtAuth || !gsapRef) {
        enterAuthScene(true);
        return;
      }

      updateStageStateUI("intro");
      stageMode = "intro";

      masterTl = gsapRef.timeline({ defaults: { ease: "power2.inOut" } });

      // SCENE 1 (0.0s - 2.3s): Discovering the world
      masterTl.call(() => {
        charCtrl.setState(STATES.LOOK_AROUND);
        setCaption(
          "CHAPTER I · DISCOVERY",
          "A World Waiting to Be Explored",
          "Meet your travel companion — curious, warm, and ready for the journey ahead",
          true
        );
      }, null, 0.0);

      masterTl.to(camState, {
        x: 0.25,
        y: 1.42,
        z: isNarrow ? 6.1 : 4.95,
        lookY: 1.28,
        duration: 2.2,
        ease: "power2.out",
      }, 0.0);

      // SCENE 2 (2.2s - 4.7s): Four destination windows (Mountains, Ocean, City, Forests)
      masterTl.call(() => {
        setCaption(
          "FOUR HORIZONS",
          "Mountains · Ocean · City · Forests",
          "Four windows into the landscapes that shape every journey",
          true
        );
      }, null, 2.25);

      masterTl.to(camState, {
        x: 0,
        y: 1.56,
        z: isNarrow ? 6.6 : 5.45,
        lookY: 1.46,
        duration: 1.4,
      }, 2.25);

      windowRig.windows.forEach((win, idx) => {
        const at = 2.3 + idx * 0.16;
        masterTl.call(() => {
          win.card.visible = true;
        }, null, at);
        masterTl.to(win.card.position, {
          x: win.slot.x,
          y: win.slot.y,
          z: win.slot.z,
          duration: 0.95,
          ease: "power3.out",
        }, at);
        masterTl.to(win.card.scale, { x: 1, y: 1, z: 1, duration: 0.95, ease: "back.out(1.2)" }, at);
        masterTl.to([win.outerMat, win.innerMat, win.photoMat], { opacity: 1, duration: 0.65 }, at);
      });

      // SCENE 3 (4.7s - 6.3s): Destination convergence toward center
      masterTl.call(() => {
        setCaption(
          "CONVERGENCE",
          "Every Path Leads Here",
          "Bringing the world's finest corners into one personal guide",
          true
        );
        windowRig.convParticles.visible = true;
      }, null, 4.7);

      windowRig.windows.forEach((win) => {
        masterTl.to(win.card.position, {
          x: 0,
          y: 1.42,
          z: -0.4,
          duration: 1.25,
          ease: "power3.inOut",
        }, 4.75);
        masterTl.to(win.card.rotation, { y: 0, duration: 1.1 }, 4.75);
        masterTl.to(win.card.scale, { x: 0.12, y: 0.12, z: 0.12, duration: 1.15, ease: "power2.in" }, 4.9);
        masterTl.to([win.outerMat, win.innerMat, win.photoMat], { opacity: 0, duration: 0.65 }, 5.3);
      });
      masterTl.to(windowRig.convMat, { opacity: 0.9, duration: 0.4 }, 4.95);
      masterTl.to(camState, { convProgress: 1, duration: 1.25, ease: "power2.inOut" }, 4.9);
      masterTl.to(windowRig.convMat, { opacity: 0, duration: 0.45 }, 5.85);

      // SCENE 4 (6.3s - 7.7s): Character reveal + welcoming expression
      masterTl.call(() => {
        if (windowRig) windowRig.group.visible = false;
        charCtrl.setState(STATES.TURN);
        setCaption(
          "WELCOME TO LAYA",
          "Your Personal Travel Companion",
          "Ready to plan real journeys across India and the world",
          true
        );
      }, null, 6.25);

      masterTl.to(camState, {
        x: 0,
        y: 1.38,
        z: isNarrow ? 5.2 : 4.05,
        lookY: 1.28,
        duration: 1.1,
        ease: "power2.out",
      }, 6.25);

      masterTl.call(() => {
        charCtrl.setState(STATES.WELCOME);
      }, null, 6.55);

      // SCENE 5 (7.7s - 9.4s): Natural walking transition to right side
      masterTl.call(() => {
        charCtrl.setState(STATES.WALK);
        setCaption("", "", "", false);
      }, null, 7.75);

      masterTl.to(charRig.root.rotation, { y: isNarrow ? 0 : 0.48, duration: 0.35 }, 7.75);
      masterTl.to(charRig.root.position, {
        x: authCharacterX,
        z: authCharacterZ,
        duration: 1.45,
        ease: "power1.inOut",
      }, 7.75);
      masterTl.to(camState, {
        x: isNarrow ? 0 : 0.1,
        y: isNarrow ? 1.48 : 1.36,
        z: isNarrow ? 5.6 : 4.25,
        lookX: isNarrow ? 0 : 0.05,
        lookY: isNarrow ? 1.12 : 1.22,
        lookZ: 0.3,
        duration: 1.45,
        ease: "power2.inOut",
      }, 7.75);

      // AUTH SCENE (9.2s+): Settle into welcoming smile + Reveal left-side Auth Form
      // (closes eyes whenever the user types; returns to smiling when idle)
      masterTl.call(() => {
        charRig.root.rotation.y = 0;
        charCtrl.setState(STATES.AUTH_SMILE);
        updateStageStateUI("auth");
      }, null, 9.2);

      masterTl.call(() => {
        stageMode = "auth";
        if (!disposed) {
          charCtrl.setState(STATES.AUTH_SMILE);
        }
      }, null, 9.55);
    };

    Promise.all(DESTINATION_WINDOWS.map((item) => loadWindowTexture(THREE, item, disposables).then((tex) => ({ item, tex }))))
      .then(startIntroSequence);

    skipHandler = () => enterAuthScene(false);
    skipBtn?.addEventListener("click", skipHandler);

    resizeHandler = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener("resize", resizeHandler);

    let lastNow = performance.now();
    function tick(now) {
      if (disposed) return;
      const dt = Math.min((now - lastNow) / 1000, 0.05);
      lastNow = now;
      const t = now / 1000;

      charCtrl.update(dt);

      // Gentle pine breeze sway
      envRig.trees.forEach((tree) => {
        tree.rotation.z = Math.sin(t * 0.8 + tree.userData.phase) * 0.02;
      });

      // Soft ambient golden motes float
      const mPos = envRig.moteGeo.attributes.position;
      for (let i = 0; i < envRig.moteCount; i++) {
        mPos.setY(i, envRig.moteBaseY[i] + Math.sin(t * 0.75 + i) * 0.14);
      }
      mPos.needsUpdate = true;

      // Convergence burst interpolation in Scene 3
      if (windowRig && windowRig.convParticles.visible) {
        const cAttr = windowRig.convGeo.attributes.position;
        const k = camState.convProgress;
        for (let i = 0; i < windowRig.pCount; i++) {
          const sx = windowRig.pPos[i * 3];
          const sy = windowRig.pPos[i * 3 + 1];
          const sz = windowRig.pPos[i * 3 + 2];
          const tx = windowRig.pTarget[i * 3];
          const ty = windowRig.pTarget[i * 3 + 1];
          const tz = windowRig.pTarget[i * 3 + 2];
          cAttr.setXYZ(i, sx + (tx - sx) * k, sy + (ty - sy) * k, sz + (tz - sz) * k);
        }
        cAttr.needsUpdate = true;
      }

      camera.position.set(camState.x, camState.y, camState.z);
      camera.lookAt(camState.lookX, camState.lookY, camState.lookZ);

      renderer.render(scene, camera);
      rafId = requestAnimationFrame(tick);
    }
    rafId = requestAnimationFrame(tick);

    function playLoginSuccessTransition(onComplete) {
      if (disposed) {
        if (typeof onComplete === "function") onComplete();
        return;
      }
      stageMode = "success";
      if (typingIdleTimer) {
        window.clearTimeout(typingIdleTimer);
        typingIdleTimer = 0;
      }
      charCtrl.setState(STATES.OPEN_EYES);

      window.setTimeout(() => {
        if (!disposed) charCtrl.setState(STATES.WELCOME);
      }, 280);

      if (gsapRef) {
        gsapRef.to(charRig.root.rotation, { y: 0, duration: 0.45, ease: "power2.out" });
        gsapRef.to(authScreen, {
          opacity: 0,
          duration: 0.55,
          delay: 0.72,
          ease: "power2.inOut",
          onComplete: () => {
            cleanup();
            activeSession = null;
            authScreen.style.opacity = "";
            if (typeof onComplete === "function") onComplete();
          },
        });
      } else {
        window.setTimeout(() => {
          cleanup();
          activeSession = null;
          if (typeof onComplete === "function") onComplete();
        }, 900);
      }
    }

    activeSession = {
      cleanup,
      playLoginSuccessTransition,
      skipToAuth: () => enterAuthScene(false),
    };
  }

  function playLoginSuccessTransition(onComplete) {
    if (activeSession) {
      activeSession.playLoginSuccessTransition(onComplete);
    } else if (typeof onComplete === "function") {
      onComplete();
    }
  }

  function unmount() {
    if (activeSession) {
      activeSession.cleanup();
      activeSession = null;
    }
  }

  window.LayaCinematicAuth = {
    mount,
    unmount,
    playLoginSuccessTransition,
    skipToAuth: () => activeSession?.skipToAuth?.(),
  };
})();
