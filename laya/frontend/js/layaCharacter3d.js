/**
 * Laya 3D Stylized Animated-Film Travel Companion & State-Based Animation Controller
 *
 * Single consistent character model used across:
 *   1. Cinematic Intro (LookAround -> Turn -> Welcome -> Walk)
 *   2. Authentication Privacy Scene (TurnAway -> CloseEyes -> PrivacyIdle -> OpenEyes -> Welcome)
 *   3. AI Chat Header, Assistant Messages & Empty-State Portrait (ChatIdle snapshot render)
 *
 * Design: Warm, human, curious animated-film traveler in an olive-green jacket,
 * cream henley, warm terracotta scarf, and small leather-and-canvas travel backpack.
 */
(function () {
  const STATES = Object.freeze({
    IDLE: "Idle",
    WALK: "Walk",
    TURN: "Turn",
    LOOK_AROUND: "LookAround",
    WELCOME: "Welcome",
    TURN_AWAY: "TurnAway",
    CLOSE_EYES: "CloseEyes",
    PRIVACY_IDLE: "PrivacyIdle",
    OPEN_EYES: "OpenEyes",
    AUTH_SMILE: "AuthSmile",
    CHAT_IDLE: "ChatIdle",
  });

  function damp(current, target, lambda, dt) {
    return current + (target - current) * (1 - Math.exp(-lambda * Math.min(dt, 0.08)));
  }

  function createCharacterRig(THREE, disposables) {
    const track = (item) => {
      if (disposables && item) disposables.push(item);
      return item;
    };

    // Warm, natural human & travel-fabric materials (non-metallic, zero neon)
    const skinMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xe6b595,
        roughness: 0.66,
        metalness: 0.02,
      })
    );
    const cheekMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xdc8c72,
        roughness: 0.78,
        metalness: 0.0,
        transparent: true,
        opacity: 0.42,
      })
    );
    const hairMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x3b261c,
        roughness: 0.76,
        metalness: 0.04,
      })
    );
    const oliveJacketMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x4b6344,
        roughness: 0.8,
        metalness: 0.04,
      })
    );
    const oliveDarkMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x374b32,
        roughness: 0.84,
        metalness: 0.03,
      })
    );
    const creamShirtMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xf1eadc,
        roughness: 0.86,
        metalness: 0.02,
      })
    );
    const scarfMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xc57b45,
        roughness: 0.85,
        metalness: 0.02,
      })
    );
    const trouserMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x383d3a,
        roughness: 0.84,
        metalness: 0.03,
      })
    );
    const leatherMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x6f472c,
        roughness: 0.65,
        metalness: 0.08,
      })
    );
    const canvasPackMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x9c825e,
        roughness: 0.85,
        metalness: 0.02,
      })
    );
    const brassMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xc8a463,
        roughness: 0.38,
        metalness: 0.62,
      })
    );
    const scleraMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xf9f6ef,
        roughness: 0.25,
        metalness: 0.0,
      })
    );
    const irisMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x5d3d26,
        roughness: 0.22,
        metalness: 0.05,
      })
    );
    const pupilMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x16100c,
        roughness: 0.15,
        metalness: 0.0,
      })
    );
    const catchlightMat = track(
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
      })
    );
    const lipMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xb96c59,
        roughness: 0.6,
        metalness: 0.02,
      })
    );
    const closedLashMat = track(
      new THREE.MeshStandardMaterial({
        color: 0x2a1b14,
        roughness: 0.7,
        metalness: 0.0,
      })
    );

    const root = new THREE.Group();
    const pelvis = new THREE.Group();
    pelvis.position.set(0, 0.84, 0);
    root.add(pelvis);

    // Subtle ground contact shadow disc
    const shadowGeo = track(new THREE.CircleGeometry(0.42, 28));
    const shadowMat = track(
      new THREE.MeshBasicMaterial({
        color: 0x07120d,
        transparent: true,
        opacity: 0.38,
        depthWrite: false,
      })
    );
    const contactShadow = new THREE.Mesh(shadowGeo, shadowMat);
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.01;
    root.add(contactShadow);

    // Legs & Hiking Boots (continuous trouser silhouette)
    const thighGeo = track(new THREE.CapsuleGeometry(0.086, 0.28, 10, 18));
    const shinGeo = track(new THREE.CapsuleGeometry(0.078, 0.28, 10, 18));
    const bootBaseGeo = track(new THREE.CapsuleGeometry(0.074, 0.11, 8, 14));
    const soleGeo = track(new THREE.BoxGeometry(0.145, 0.036, 0.24));

    function buildLeg(sideSign) {
      const hip = new THREE.Group();
      hip.position.set(sideSign * 0.108, -0.02, 0);

      const thigh = new THREE.Mesh(thighGeo, trouserMat);
      thigh.position.y = -0.2;
      thigh.castShadow = true;
      hip.add(thigh);

      const knee = new THREE.Group();
      knee.position.set(0, -0.39, 0);
      hip.add(knee);

      const shin = new THREE.Mesh(shinGeo, trouserMat);
      shin.position.y = -0.19;
      shin.castShadow = true;
      knee.add(shin);

      const ankle = new THREE.Group();
      ankle.position.set(0, -0.39, 0.01);
      knee.add(ankle);

      const boot = new THREE.Mesh(bootBaseGeo, leatherMat);
      boot.rotation.x = Math.PI / 2;
      boot.position.set(0, -0.01, 0.045);
      boot.castShadow = true;

      const sole = new THREE.Mesh(soleGeo, oliveDarkMat);
      sole.position.set(0, -0.055, 0.045);

      ankle.add(boot, sole);
      return { hip, knee, ankle };
    }

    const leftLeg = buildLeg(-1);
    const rightLeg = buildLeg(1);
    pelvis.add(leftLeg.hip, rightLeg.hip);

    // Torso, Olive-Green Jacket, Cream Henley, Scarf & Small Travel Backpack
    const torso = new THREE.Group();
    torso.position.set(0, 0.02, 0);
    pelvis.add(torso);

    const hipTrimGeo = track(new THREE.CylinderGeometry(0.175, 0.195, 0.14, 18));
    const hipTrim = new THREE.Mesh(hipTrimGeo, trouserMat);
    hipTrim.position.y = 0.04;
    torso.add(hipTrim);

    // Cream henley base chest
    const shirtGeo = track(new THREE.CapsuleGeometry(0.175, 0.28, 10, 20));
    const shirt = new THREE.Mesh(shirtGeo, creamShirtMat);
    shirt.scale.set(1.02, 1.0, 0.78);
    shirt.position.set(0, 0.31, 0.012);
    shirt.castShadow = true;
    torso.add(shirt);

    // Olive-green travel jacket (back + left/right open front panels + collar)
    const jacketBackGeo = track(new THREE.CylinderGeometry(0.195, 0.188, 0.44, 20, 1, false, Math.PI * 0.22, Math.PI * 1.56));
    const jacketBack = new THREE.Mesh(jacketBackGeo, oliveJacketMat);
    jacketBack.scale.set(1.06, 1.0, 0.82);
    jacketBack.position.set(0, 0.30, -0.01);
    jacketBack.rotation.y = Math.PI;
    jacketBack.castShadow = true;
    torso.add(jacketBack);

    const panelGeo = track(new THREE.CapsuleGeometry(0.088, 0.32, 8, 16));
    [-1, 1].forEach((side) => {
      const panel = new THREE.Mesh(panelGeo, oliveJacketMat);
      panel.scale.set(1.08, 1.0, 0.78);
      panel.position.set(side * 0.115, 0.29, 0.068);
      panel.rotation.z = side * -0.05;
      panel.castShadow = true;
      torso.add(panel);
    });

    // Jacket collar & lapels
    const collarGeo = track(new THREE.TorusGeometry(0.125, 0.036, 10, 22, Math.PI * 1.35));
    const collar = new THREE.Mesh(collarGeo, oliveDarkMat);
    collar.rotation.x = Math.PI / 2 + 0.18;
    collar.rotation.z = -Math.PI * 0.175;
    collar.position.set(0, 0.515, -0.01);
    torso.add(collar);

    // Warm terracotta travel scarf
    const scarfLoopGeo = track(new THREE.TorusGeometry(0.112, 0.038, 10, 22));
    const scarfLoop = new THREE.Mesh(scarfLoopGeo, scarfMat);
    scarfLoop.rotation.x = Math.PI / 2 + 0.12;
    scarfLoop.position.set(0, 0.535, 0.018);
    torso.add(scarfLoop);

    const scarfTailGeo = track(new THREE.CapsuleGeometry(0.032, 0.12, 6, 12));
    const scarfTail = new THREE.Mesh(scarfTailGeo, scarfMat);
    scarfTail.position.set(-0.045, 0.43, 0.135);
    scarfTail.rotation.set(-0.18, 0.1, 0.16);
    torso.add(scarfTail);

    // Small Travel Backpack (brown leather + canvas top flap + brass buckles + straps)
    const backpackGroup = new THREE.Group();
    backpackGroup.position.set(0, 0.31, -0.185);

    const packBodyGeo = track(new THREE.CapsuleGeometry(0.145, 0.18, 8, 18));
    const packBody = new THREE.Mesh(packBodyGeo, leatherMat);
    packBody.scale.set(1.12, 1.0, 0.66);
    packBody.castShadow = true;
    backpackGroup.add(packBody);

    const packFlapGeo = track(new THREE.CapsuleGeometry(0.135, 0.11, 8, 16));
    const packFlap = new THREE.Mesh(packFlapGeo, canvasPackMat);
    packFlap.scale.set(1.16, 0.65, 0.72);
    packFlap.position.set(0, 0.115, -0.005);
    backpackGroup.add(packFlap);

    const rollGeo = track(new THREE.CylinderGeometry(0.045, 0.045, 0.28, 14));
    rollGeo.rotateZ(Math.PI / 2);
    const bedroll = new THREE.Mesh(rollGeo, oliveDarkMat);
    bedroll.position.set(0, 0.215, 0.01);
    backpackGroup.add(bedroll);

    const buckleGeo = track(new THREE.BoxGeometry(0.03, 0.024, 0.015));
    [-0.065, 0.065].forEach((bx) => {
      const buckle = new THREE.Mesh(buckleGeo, brassMat);
      buckle.position.set(bx, 0.04, -0.095);
      backpackGroup.add(buckle);
    });
    torso.add(backpackGroup);

    // Backpack shoulder straps over chest
    const strapGeo = track(new THREE.TorusGeometry(0.145, 0.018, 8, 22, Math.PI * 1.15));
    [-0.125, 0.125].forEach((sx) => {
      const strap = new THREE.Mesh(strapGeo, leatherMat);
      strap.rotation.y = Math.PI / 2;
      strap.rotation.z = 0.38;
      strap.position.set(sx, 0.38, -0.015);
      strap.scale.set(1.0, 1.25, 0.85);
      torso.add(strap);
    });

    // Arms & Hands (continuous sleeve silhouette)
    const upperArmGeo = track(new THREE.CapsuleGeometry(0.062, 0.23, 10, 16));
    const forearmGeo = track(new THREE.CapsuleGeometry(0.056, 0.20, 10, 16));
    const cuffGeo = track(new THREE.TorusGeometry(0.053, 0.014, 8, 16));
    const handGeo = track(new THREE.SphereGeometry(0.048, 12, 12));

    function buildArm(sideSign) {
      const shoulder = new THREE.Group();
      shoulder.position.set(sideSign * 0.235, 0.485, 0.0);

      const upper = new THREE.Mesh(upperArmGeo, oliveJacketMat);
      upper.position.y = -0.14;
      upper.castShadow = true;
      shoulder.add(upper);

      const elbow = new THREE.Group();
      elbow.position.set(0, -0.275, 0);
      shoulder.add(elbow);

      const forearm = new THREE.Mesh(forearmGeo, oliveJacketMat);
      forearm.position.y = -0.12;
      forearm.castShadow = true;
      elbow.add(forearm);

      const cuff = new THREE.Mesh(cuffGeo, oliveDarkMat);
      cuff.rotation.x = Math.PI / 2;
      cuff.position.y = -0.21;
      elbow.add(cuff);

      const hand = new THREE.Mesh(handGeo, skinMat);
      hand.scale.set(0.88, 1.12, 0.72);
      hand.position.y = -0.255;
      elbow.add(hand);

      return { shoulder, elbow, hand };
    }

    const leftArm = buildArm(-1);
    const rightArm = buildArm(1);
    torso.add(leftArm.shoulder, rightArm.shoulder);

    // Neck & Expressive Stylized Head
    const neckGeo = track(new THREE.CylinderGeometry(0.068, 0.078, 0.12, 16));
    const neck = new THREE.Mesh(neckGeo, skinMat);
    neck.position.set(0, 0.565, 0.01);
    torso.add(neck);

    const headGroup = new THREE.Group();
    headGroup.position.set(0, 0.62, 0.015);
    torso.add(headGroup);

    // Cranium + sculpted gentle jawline
    const craniumGeo = track(new THREE.SphereGeometry(0.205, 28, 24));
    const cranium = new THREE.Mesh(craniumGeo, skinMat);
    cranium.scale.set(0.94, 1.06, 0.96);
    cranium.position.set(0, 0.18, 0);
    cranium.castShadow = true;
    headGroup.add(cranium);

    const jawGeo = track(new THREE.SphereGeometry(0.145, 22, 18));
    const jaw = new THREE.Mesh(jawGeo, skinMat);
    jaw.scale.set(0.95, 0.92, 0.88);
    jaw.position.set(0, 0.08, 0.035);
    headGroup.add(jaw);

    // Ears
    const earGeo = track(new THREE.SphereGeometry(0.038, 12, 12));
    [-1, 1].forEach((side) => {
      const ear = new THREE.Mesh(earGeo, skinMat);
      ear.scale.set(0.55, 1.15, 0.75);
      ear.position.set(side * 0.192, 0.165, -0.01);
      headGroup.add(ear);
    });

    // Subtle warm cheek glow
    const cheekGeo = track(new THREE.SphereGeometry(0.042, 12, 10));
    [-1, 1].forEach((side) => {
      const cheek = new THREE.Mesh(cheekGeo, cheekMat);
      cheek.scale.set(1.2, 0.75, 0.45);
      cheek.position.set(side * 0.098, 0.128, 0.158);
      headGroup.add(cheek);
    });

    // Rounded friendly nose
    const noseGeo = track(new THREE.CapsuleGeometry(0.02, 0.028, 6, 12));
    const nose = new THREE.Mesh(noseGeo, skinMat);
    nose.position.set(0, 0.155, 0.198);
    nose.rotation.x = -0.35;
    headGroup.add(nose);

    // Expressive Natural Human Eyes + Flush Articulated Eyelids
    const eyeSocketGeo = track(new THREE.SphereGeometry(0.035, 18, 16));
    const irisGeo = track(new THREE.SphereGeometry(0.021, 16, 14));
    const pupilGeo = track(new THREE.SphereGeometry(0.012, 12, 12));
    const catchGeo = track(new THREE.SphereGeometry(0.005, 8, 8));
    const upperLidGeo = track(new THREE.SphereGeometry(0.0365, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.52));
    const lashArcGeo = track(new THREE.TorusGeometry(0.0355, 0.0038, 8, 18, Math.PI * 0.85));

    function buildEye(sideSign) {
      const eyeGroup = new THREE.Group();
      eyeGroup.position.set(sideSign * 0.066, 0.192, 0.155);
      eyeGroup.rotation.y = sideSign * 0.14;

      const eyeball = new THREE.Mesh(eyeSocketGeo, scleraMat);
      eyeball.scale.set(1.0, 1.05, 0.78);
      eyeGroup.add(eyeball);

      const iris = new THREE.Mesh(irisGeo, irisMat);
      iris.scale.set(1.0, 1.0, 0.55);
      iris.position.set(0, 0, 0.022);
      eyeGroup.add(iris);

      const pupil = new THREE.Mesh(pupilGeo, pupilMat);
      pupil.scale.set(1.0, 1.0, 0.5);
      pupil.position.set(0, 0, 0.031);
      eyeGroup.add(pupil);

      const catchlight = new THREE.Mesh(catchGeo, catchlightMat);
      catchlight.position.set(0.008, 0.009, 0.036);
      eyeGroup.add(catchlight);

      // Upper eyelid pivots down cleanly over the eyeball to blink or close for privacy
      const lidPivot = new THREE.Group();
      const upperLid = new THREE.Mesh(upperLidGeo, skinMat);
      upperLid.scale.set(1.02, 1.06, 0.84);
      lidPivot.add(upperLid);

      const lashLine = new THREE.Mesh(lashArcGeo, closedLashMat);
      lashLine.rotation.x = Math.PI / 2;
      lashLine.rotation.z = Math.PI * 0.075;
      lashLine.position.set(0, -0.002, 0.004);
      lidPivot.add(lashLine);

      // Open angle: -1.12 rad (tucked behind brow), Closed angle: +0.26 rad (covers eye softly)
      lidPivot.rotation.x = -1.12;
      eyeGroup.add(lidPivot);

      return { eyeGroup, lidPivot, iris, pupil };
    }

    const leftEye = buildEye(-1);
    const rightEye = buildEye(1);
    headGroup.add(leftEye.eyeGroup, rightEye.eyeGroup);

    // Expressive Eyebrows
    const browGeo = track(new THREE.CapsuleGeometry(0.011, 0.048, 6, 10));
    browGeo.rotateZ(Math.PI / 2);
    const leftBrow = new THREE.Mesh(browGeo, hairMat);
    leftBrow.position.set(-0.068, 0.248, 0.178);
    leftBrow.rotation.z = 0.08;
    const rightBrow = new THREE.Mesh(browGeo, hairMat);
    rightBrow.position.set(0.068, 0.248, 0.178);
    rightBrow.rotation.z = -0.08;
    headGroup.add(leftBrow, rightBrow);

    // Friendly Curved Smile Mouth
    const mouthCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.044, 0.012, 0.0),
      new THREE.Vector3(-0.02, 0.001, 0.008),
      new THREE.Vector3(0.0, -0.002, 0.011),
      new THREE.Vector3(0.02, 0.001, 0.008),
      new THREE.Vector3(0.044, 0.012, 0.0),
    ]);
    const mouthGeo = track(new THREE.TubeGeometry(mouthCurve, 16, 0.0085, 8, false));
    const mouth = new THREE.Mesh(mouthGeo, lipMat);
    mouth.position.set(0, 0.086, 0.176);
    headGroup.add(mouth);

    // Smooth Sculpted Travel Hairstyle (clean contour, no bumpy protrusions)
    const hairGroup = new THREE.Group();
    const hairCrownGeo = track(new THREE.SphereGeometry(0.214, 30, 24));
    const hairCrown = new THREE.Mesh(hairCrownGeo, hairMat);
    hairCrown.scale.set(0.98, 1.03, 1.02);
    hairCrown.position.set(0, 0.215, -0.022);
    hairCrown.rotation.x = -0.18;
    hairCrown.castShadow = true;
    hairGroup.add(hairCrown);

    // Swept forehead wave + side tapers hugging the head smoothly
    const fringeGeo = track(new THREE.SphereGeometry(0.145, 24, 18));
    const fringeWave = new THREE.Mesh(fringeGeo, hairMat);
    fringeWave.scale.set(1.22, 0.52, 0.72);
    fringeWave.position.set(0.02, 0.345, 0.088);
    fringeWave.rotation.set(0.38, 0.08, -0.18);
    fringeWave.castShadow = true;
    hairGroup.add(fringeWave);

    const sideSweepGeo = track(new THREE.SphereGeometry(0.095, 18, 14));
    [-1, 1].forEach((side) => {
      const sideLock = new THREE.Mesh(sideSweepGeo, hairMat);
      sideLock.scale.set(0.68, 1.15, 0.92);
      sideLock.position.set(side * 0.145, 0.245, 0.015);
      sideLock.rotation.z = side * -0.16;
      hairGroup.add(sideLock);
    });
    headGroup.add(hairGroup);

    return {
      root,
      pelvis,
      torso,
      headGroup,
      leftLeg,
      rightLeg,
      leftArm,
      rightArm,
      leftEye,
      rightEye,
      leftBrow,
      rightBrow,
      mouth,
      contactShadow,
    };
  }

  class LayaCharacterController {
    constructor(rig) {
      this.rig = rig;
      this.state = STATES.IDLE;
      this.time = 0;
      this.stateElapsed = 0;
      this.blinkTimer = 2.4;
      this.blinkProgress = 0;
      this.pose = {
        headYaw: 0,
        headPitch: 0,
        headRoll: 0,
        torsoYaw: 0,
        torsoPitch: 0,
        pelvisY: 0.84,
        leftHipX: 0,
        rightHipX: 0,
        leftKneeX: 0,
        rightKneeX: 0,
        leftShoulderX: 0.06,
        leftShoulderY: 0,
        leftShoulderZ: 0.12,
        leftElbowX: -0.18,
        rightShoulderX: 0.06,
        rightShoulderY: 0,
        rightShoulderZ: -0.12,
        rightElbowX: -0.18,
        eyelidAngle: -1.12,
        smileScaleY: 1.0,
        smileScaleX: 1.0,
        browOffsetY: 0,
      };
    }

    setState(nextState) {
      if (this.state !== nextState) {
        this.state = nextState;
        this.stateElapsed = 0;
      }
    }

    update(dt) {
      const safeDt = Math.min(dt || 0.016, 0.05);
      this.time += safeDt;
      this.stateElapsed += safeDt;

      const t = this.time;
      const breath = Math.sin(t * 2.1);

      // Compute natural blink only when eyes are open
      const eyesClosedState =
        this.state === STATES.CLOSE_EYES || this.state === STATES.PRIVACY_IDLE;
      let blinkAmount = 0;
      if (!eyesClosedState) {
        this.blinkTimer -= safeDt;
        if (this.blinkTimer <= 0) {
          this.blinkProgress += safeDt * 9.5;
          if (this.blinkProgress >= Math.PI) {
            this.blinkProgress = 0;
            this.blinkTimer = 3.1 + ((Math.sin(t * 1.7) + 1) * 0.9);
          } else {
            blinkAmount = Math.sin(this.blinkProgress);
          }
        }
      } else {
        this.blinkProgress = 0;
      }

      // Target pose per animation state
      let target = {
        headYaw: 0,
        headPitch: 0,
        headRoll: 0,
        torsoYaw: 0,
        torsoPitch: 0,
        pelvisY: 0.84 + breath * 0.008,
        leftHipX: 0,
        rightHipX: 0,
        leftKneeX: 0,
        rightKneeX: 0,
        leftShoulderX: 0.05,
        leftShoulderY: 0,
        leftShoulderZ: 0.13,
        leftElbowX: -0.18,
        rightShoulderX: 0.05,
        rightShoulderY: 0,
        rightShoulderZ: -0.13,
        rightElbowX: -0.18,
        eyelidAngle: -1.12,
        smileScaleY: 1.0,
        smileScaleX: 1.0,
        browOffsetY: 0,
      };

      switch (this.state) {
        case STATES.LOOK_AROUND: {
          const glance = Math.sin(this.stateElapsed * 1.35);
          target.headYaw = glance * 0.38;
          target.headPitch = -0.06 + Math.sin(this.stateElapsed * 0.9) * 0.07;
          target.headRoll = glance * 0.06;
          target.torsoYaw = glance * 0.12;
          target.rightShoulderX = -0.12;
          target.rightElbowX = -0.45;
          target.browOffsetY = 0.008;
          target.smileScaleY = 1.15;
          break;
        }
        case STATES.WALK: {
          const stride = this.stateElapsed * 6.4;
          const swing = Math.sin(stride);
          const opp = Math.sin(stride + Math.PI);
          target.pelvisY = 0.84 + Math.abs(Math.cos(stride)) * 0.032;
          target.torsoPitch = 0.05;
          target.torsoYaw = swing * 0.08;
          target.headYaw = -swing * 0.05;
          target.leftHipX = swing * 0.42;
          target.rightHipX = opp * 0.42;
          target.leftKneeX = Math.max(0, -swing) * 0.55;
          target.rightKneeX = Math.max(0, -opp) * 0.55;
          target.leftShoulderX = opp * 0.34;
          target.rightShoulderX = swing * 0.34;
          target.leftElbowX = -0.28 - Math.max(0, opp) * 0.25;
          target.rightElbowX = -0.28 - Math.max(0, swing) * 0.25;
          target.smileScaleY = 1.08;
          break;
        }
        case STATES.TURN: {
          target.headYaw = 0.08;
          target.torsoYaw = 0.03;
          target.browOffsetY = 0.005;
          break;
        }
        case STATES.WELCOME:
        case STATES.OPEN_EYES: {
          const wave = Math.sin(t * 4.2) * 0.14;
          target.headYaw = 0;
          target.headPitch = -0.03;
          target.headRoll = 0.04;
          target.rightShoulderX = -0.92;
          target.rightShoulderZ = -0.52 + wave * 0.6;
          target.rightElbowX = -1.15 + wave;
          target.leftShoulderX = 0.08;
          target.leftElbowX = -0.24;
          target.smileScaleY = 1.48;
          target.smileScaleX = 1.12;
          target.browOffsetY = 0.011;
          break;
        }
        case STATES.TURN_AWAY: {
          target.torsoYaw = 0.24;
          target.headYaw = 0.52;
          target.headPitch = 0.04;
          target.headRoll = -0.04;
          target.leftShoulderX = 0.12;
          target.rightShoulderX = 0.12;
          target.leftElbowX = -0.28;
          target.rightElbowX = -0.28;
          target.smileScaleY = 1.12;
          break;
        }
        case STATES.CLOSE_EYES:
        case STATES.PRIVACY_IDLE: {
          // Covers both eyes with both hands while closing eyelids beneath and turning
          // slightly away from the left-side authentication form with a peaceful smile.
          target.torsoYaw = 0.16 + Math.sin(t * 0.7) * 0.015;
          target.headYaw = 0.05;
          target.headPitch = 0.05 + breath * 0.01;
          target.headRoll = -0.025;
          target.eyelidAngle = 0.27;
          target.smileScaleY = 1.24;
          target.smileScaleX = 1.06;
          target.browOffsetY = -0.002;
          target.leftShoulderX = -2.0;
          target.leftShoulderY = 0.42;
          target.leftShoulderZ = 0.24;
          target.leftElbowX = -1.26;
          target.rightShoulderX = -2.0;
          target.rightShoulderY = -0.54;
          target.rightShoulderZ = -0.1;
          target.rightElbowX = -1.3;
          break;
        }
        case STATES.AUTH_SMILE: {
          // Relaxed, welcoming state on the auth screen when not actively typing:
          // eyes open and blinking naturally, facing the viewer with a warm smile.
          target.torsoYaw = Math.sin(t * 0.7) * 0.02;
          target.headYaw = -0.05 + Math.sin(t * 0.8) * 0.025;
          target.headPitch = -0.02 + breath * 0.01;
          target.headRoll = 0.025;
          target.eyelidAngle = -1.12;
          target.smileScaleY = 1.55;
          target.smileScaleX = 1.15;
          target.browOffsetY = 0.009;
          target.leftShoulderX = 0.08;
          target.rightShoulderX = 0.08;
          target.leftElbowX = -0.22;
          target.rightElbowX = -0.22;
          break;
        }
        case STATES.CHAT_IDLE: {
          target.headYaw = Math.sin(t * 0.9) * 0.08;
          target.headPitch = Math.sin(t * 1.2) * 0.03;
          target.headRoll = Math.sin(t * 0.7) * 0.035;
          target.smileScaleY = 1.25;
          break;
        }
        case STATES.IDLE:
        default: {
          target.headYaw = Math.sin(t * 0.7) * 0.06;
          target.smileScaleY = 1.1;
          break;
        }
      }

      if (!eyesClosedState && blinkAmount > 0) {
        target.eyelidAngle = -1.12 + blinkAmount * 1.38;
      }

      const speed = this.state === STATES.WALK ? 11 : 6.5;
      const p = this.pose;
      Object.keys(target).forEach((key) => {
        const rate = key === "eyelidAngle" && blinkAmount > 0 ? 28 : speed;
        p[key] = damp(p[key], target[key], rate, safeDt);
      });

      const r = this.rig;
      r.pelvis.position.y = p.pelvisY;
      r.torso.rotation.y = p.torsoYaw;
      r.torso.rotation.x = p.torsoPitch;
      r.headGroup.rotation.y = p.headYaw;
      r.headGroup.rotation.x = p.headPitch;
      r.headGroup.rotation.z = p.headRoll;

      r.leftLeg.hip.rotation.x = p.leftHipX;
      r.rightLeg.hip.rotation.x = p.rightHipX;
      r.leftLeg.knee.rotation.x = p.leftKneeX;
      r.rightLeg.knee.rotation.x = p.rightKneeX;

      r.leftArm.shoulder.rotation.x = p.leftShoulderX;
      r.leftArm.shoulder.rotation.y = p.leftShoulderY;
      r.leftArm.shoulder.rotation.z = p.leftShoulderZ;
      r.leftArm.elbow.rotation.x = p.leftElbowX;
      r.rightArm.shoulder.rotation.x = p.rightShoulderX;
      r.rightArm.shoulder.rotation.y = p.rightShoulderY;
      r.rightArm.shoulder.rotation.z = p.rightShoulderZ;
      r.rightArm.elbow.rotation.x = p.rightElbowX;

      r.leftEye.lidPivot.rotation.x = p.eyelidAngle;
      r.rightEye.lidPivot.rotation.x = p.eyelidAngle;

      r.mouth.scale.set(p.smileScaleX, p.smileScaleY, 1);
      r.leftBrow.position.y = 0.248 + p.browOffsetY;
      r.rightBrow.position.y = 0.248 + p.browOffsetY;
    }
  }

  let cachedAvatarDataUrl = "";

  function renderFallbackCanvasAvatar(size = 240) {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";
    const grad = ctx.createRadialGradient(size * 0.45, size * 0.32, size * 0.08, size * 0.5, size * 0.5, size * 0.65);
    grad.addColorStop(0, "#29483b");
    grad.addColorStop(1, "#101c18");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Olive jacket shoulders
    ctx.fillStyle = "#4b6344";
    ctx.beginPath();
    ctx.ellipse(size * 0.5, size * 0.94, size * 0.34, size * 0.22, 0, Math.PI, 0);
    ctx.fill();

    // Terracotta scarf
    ctx.fillStyle = "#c57b45";
    ctx.beginPath();
    ctx.ellipse(size * 0.5, size * 0.72, size * 0.16, size * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();

    // Face
    ctx.fillStyle = "#e6b595";
    ctx.beginPath();
    ctx.ellipse(size * 0.5, size * 0.48, size * 0.18, size * 0.21, 0, 0, Math.PI * 2);
    ctx.fill();

    // Hair
    ctx.fillStyle = "#3b261c";
    ctx.beginPath();
    ctx.ellipse(size * 0.5, size * 0.34, size * 0.2, size * 0.14, 0, Math.PI * 0.92, Math.PI * 2.08);
    ctx.fill();

    // Eyes & smile
    ctx.fillStyle = "#4a2e1d";
    ctx.beginPath();
    ctx.arc(size * 0.43, size * 0.47, size * 0.025, 0, Math.PI * 2);
    ctx.arc(size * 0.57, size * 0.47, size * 0.025, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#b96c59";
    ctx.lineWidth = Math.max(2, size * 0.018);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(size * 0.5, size * 0.53, size * 0.055, 0.18 * Math.PI, 0.82 * Math.PI);
    ctx.stroke();

    return canvas.toDataURL("image/png");
  }

  function renderAvatarSnapshot(size = 240) {
    if (cachedAvatarDataUrl) return cachedAvatarDataUrl;
    if (typeof window.THREE === "undefined") {
      cachedAvatarDataUrl = renderFallbackCanvasAvatar(size);
      return cachedAvatarDataUrl;
    }

    const THREE = window.THREE;
    const disposables = [];
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    } catch (_err) {
      cachedAvatarDataUrl = renderFallbackCanvasAvatar(size);
      return cachedAvatarDataUrl;
    }

    try {
      renderer.setSize(size, size);
      if (THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x181a19);

      const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 20);
      camera.position.set(0.08, 1.56, 1.28);
      camera.lookAt(0, 1.52, 0.04);

      const hemi = new THREE.HemisphereLight(0xfff1dc, 0x162a20, 1.15);
      const key = new THREE.DirectionalLight(0xffe7c4, 1.65);
      key.position.set(1.6, 2.4, 2.2);
      const rim = new THREE.DirectionalLight(0x8cd3b5, 0.65);
      rim.position.set(-1.8, 1.8, -1.2);
      scene.add(hemi, key, rim);

      const rig = createCharacterRig(THREE, disposables);
      const ctrl = new LayaCharacterController(rig);
      ctrl.setState(STATES.CHAT_IDLE);
      ctrl.update(0.016);
      rig.headGroup.rotation.y = 0.08;
      rig.headGroup.rotation.x = -0.02;
      rig.mouth.scale.set(1.06, 1.28, 1);

      scene.add(rig.root);
      renderer.render(scene, camera);

      cachedAvatarDataUrl = renderer.domElement.toDataURL("image/png");
      return cachedAvatarDataUrl;
    } catch (_err) {
      cachedAvatarDataUrl = renderFallbackCanvasAvatar(size);
      return cachedAvatarDataUrl;
    } finally {
      disposables.forEach((d) => {
        if (d && typeof d.dispose === "function") d.dispose();
      });
      renderer.dispose();
    }
  }

  window.LayaCharacter3D = {
    STATES,
    createCharacterRig,
    LayaCharacterController,
    renderAvatarSnapshot,
  };
})();
