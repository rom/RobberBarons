// Pose generation for the humanoid rig. Both the 2D painter (chars.js) and
// the 3D builder (render3d.js) read the same pose, so an animation looks
// the same in both views.
//
// Angles are radians measured from "straight down"; positive swings a limb
// forward (towards the direction the character faces).

const S = Math.sin;
const C = Math.cos;

export function basePose() {
  return {
    bob: 0, lean: 0, head: 0, rot: 0, lift: 0,
    legF: [0.04, -0.06], legB: [-0.04, -0.06],
    armF: [0.15, 0.25], armB: [-0.1, 0.3],
    gun: 0, gunOut: false, gunB: false, fan: 0,
    expr: 'neutral', blink: 0, mouth: 0, coat: 0,
    hatOff: 0, hatSpin: 0, prop: null, squash: 1,
  };
}

// state: { anim, t (seconds in anim), speed (0..1+), aim (radians), seed, weapon }
export function poseFor(st) {
  const p = basePose();
  const t = st.t || 0;
  const seed = st.seed || 0;
  const blinkCycle = (t + seed * 1.7) % 3.4;
  p.blink = blinkCycle < 0.12 ? 1 : 0;
  const twoHanded = st.weapon === 'shotgun' || st.weapon === 'rifle' || st.weapon === 'musket';
  const melee = st.weapon === 'pickaxe' || st.weapon === 'broom' || st.weapon === 'shovel' ||
    st.weapon === 'sabre' || st.weapon === 'bottle' || st.weapon === 'measure' || st.weapon === 'cane';
  const breathe = S(t * 2.2 + seed) * 0.5 + 0.5;

  switch (st.anim) {
    case 'walk':
    case 'run': {
      const run = st.anim === 'run';
      const f = (run ? 11 : 7.5) * Math.max(0.6, st.speed || 1);
      const ph = t * f + seed;
      const amp = run ? 0.8 : 0.5;
      p.legF = [S(ph) * amp, -Math.max(0, -C(ph)) * (run ? 1.5 : 0.9) - 0.1];
      p.legB = [S(ph + Math.PI) * amp, -Math.max(0, -C(ph + Math.PI)) * (run ? 1.5 : 0.9) - 0.1];
      p.armF = [-S(ph) * amp * 0.9 + 0.1, 0.5 + (run ? 0.8 : 0.2)];
      p.armB = [-S(ph + Math.PI) * amp * 0.9, 0.5 + (run ? 0.8 : 0.2)];
      p.bob = -Math.abs(S(ph)) * (run ? 4 : 2);
      p.lean = run ? 0.18 : 0.05;
      p.head = run ? -0.08 : 0;
      p.coat = run ? 0.9 : 0.4;
      p.expr = run ? 'grin' : 'neutral';
      break;
    }
    case 'jump': {
      const up = st.vy || 0;
      p.legF = [0.9, -1.4];
      p.legB = [-0.3, -0.9];
      p.armF = [2.2, 0.3];
      p.armB = [-1.2, 0.4];
      p.lean = 0.1;
      p.coat = up < 0 ? -0.6 : 0.6;
      p.expr = 'grin';
      break;
    }
    case 'roll': {
      const k = Math.min(1, t / 0.45);
      p.rot = k * Math.PI * 2;
      p.legF = [1.6, -2.2];
      p.legB = [1.4, -2.2];
      p.armF = [1.6, 1.6];
      p.armB = [1.4, 1.6];
      p.bob = 16 - S(k * Math.PI) * 6;
      p.squash = 0.8;
      p.expr = 'grin';
      break;
    }
    case 'hurt': {
      const k = Math.min(1, t / 0.35);
      p.lean = -0.35 * (1 - k * 0.5);
      p.head = -0.4;
      p.armF = [0.9, 1.2];
      p.armB = [1.2, 1.0];
      p.legF = [0.3, -0.4];
      p.legB = [-0.3, -0.2];
      p.expr = 'hurt';
      p.hatOff = st.hatFly ? Math.min(1, t * 3) : 0;
      break;
    }
    case 'dead':
    case 'ko': {
      const k = Math.min(1, t / 0.6);
      p.rot = -k * Math.PI / 2;
      p.bob = k * 10;
      p.armF = [2.6 * k, 0.2];
      p.armB = [2.9 * k, 0.4];
      p.legF = [0.2, -0.1];
      p.legB = [-0.2, -0.1];
      p.expr = 'ko';
      p.hatOff = Math.min(1, t * 1.5);
      p.hatSpin = t * 5;
      break;
    }
    case 'shoot':
    case 'aim': {
      const k = st.anim === 'shoot' ? Math.max(0, 1 - t / 0.18) : 0;
      if (twoHanded) {
        p.armF = [1.25 + (st.aim || 0), 0.45 - k * 0.3];
        p.armB = [1.15 + (st.aim || 0), 1.05];
        p.gunB = false;
      } else {
        p.armF = [1.5 + (st.aim || 0) - k * 0.35, 0.05];
        p.armB = [0.2, 0.7];
      }
      p.lean = -k * 0.08 + 0.02;
      p.head = -k * 0.08;
      p.legF = [0.35, -0.25];
      p.legB = [-0.35, -0.05];
      p.gunOut = true;
      p.recoil = k;
      p.expr = 'angry';
      p.bob = breathe * 0.6;
      break;
    }
    case 'fan': {
      // fanning the hammer: gun hip height, back hand slapping the hammer
      const slap = S(t * 38) * 0.5 + 0.5;
      p.armF = [1.25, 0.25];
      p.armB = [1.0 + slap * 0.45, 0.9 - slap * 0.4];
      p.lean = -0.04;
      p.legF = [0.4, -0.35];
      p.legB = [-0.4, -0.1];
      p.gunOut = true;
      p.recoil = slap;
      p.expr = 'grin';
      p.bob = 2;
      break;
    }
    case 'draw': {
      // quick draw: hand at holster, then a twirl
      const k = Math.min(1, t / 0.25);
      p.armF = [0.2 + k * 1.3, 0.3 - k * 0.25];
      p.gunOut = k > 0.4;
      p.gunSpin = (1 - k) * Math.PI * 4;
      p.armB = [0.1, 0.6];
      p.legF = [0.3, -0.3];
      p.legB = [-0.3, -0.1];
      p.expr = 'angry';
      break;
    }
    case 'duel': {
      // hand hovering over the holster, fingers twitching
      p.armF = [0.25 + S(t * 9) * 0.03, 0.5];
      p.armB = [-0.15, 0.4];
      p.legF = [0.28, -0.05];
      p.legB = [-0.28, -0.05];
      p.lean = 0.02;
      p.expr = 'angry';
      p.bob = breathe * 0.8;
      break;
    }
    case 'punch':
    case 'swing': {
      const k = Math.min(1, t / 0.28);
      const strike = k < 0.4 ? -k / 0.4 : (k - 0.4) / 0.6;
      if (melee || st.anim === 'swing') {
        p.armF = [2.8 - strike * 1.9, 0.3 + (1 - strike) * 0.6];
        p.armB = [2.4 - strike * 1.6, 0.6];
      } else {
        p.armF = [0.6 + strike * 0.95, 1.6 - strike * 1.5];
        p.armB = [0.3, 1.9];
      }
      p.lean = strike * 0.2;
      p.legF = [0.5, -0.3];
      p.legB = [-0.45, -0.1];
      p.expr = 'angry';
      break;
    }
    case 'throw': {
      const k = Math.min(1, t / 0.4);
      const w = k < 0.45 ? k / 0.45 : 1 - (k - 0.45) / 0.55;
      p.armF = [-1.0 * w + 2.4 * (1 - w) * (k > 0.45 ? 1 : 0) + (k < 0.45 ? 0 : 0.2), 1.2 * w];
      p.armB = [0.6, 0.4];
      p.lean = k < 0.45 ? -0.15 : 0.15;
      p.legF = [0.4, -0.2];
      p.legB = [-0.4, -0.1];
      p.expr = 'grin';
      p.prop = k < 0.45 ? 'dynamite' : null;
      break;
    }
    case 'interact': {
      // fiddling with a safe or a register
      p.armF = [1.3 + S(t * 12) * 0.2, 0.6];
      p.armB = [1.1 + C(t * 10) * 0.2, 0.8];
      p.lean = 0.2;
      p.legF = [0.5, -1.0];
      p.legB = [-0.2, -1.2];
      p.bob = 7;
      p.expr = 'grin';
      p.head = 0.1 + S(t * 4) * 0.05;
      break;
    }
    case 'lasso': {
      p.armF = [2.9, 0.2];
      p.armB = [0.5, 0.6];
      p.lassoSpin = t * 14;
      p.legF = [0.3, -0.1];
      p.legB = [-0.3, -0.1];
      p.expr = 'grin';
      break;
    }
    case 'ride': {
      p.legF = [1.2, -1.5];
      p.legB = [1.0, -1.5];
      p.armF = [1.0, 0.9];
      p.armB = [0.9, 1.0];
      p.bob = 0;
      p.lean = 0.12 + S(t * 9) * 0.05;
      p.coat = 0.8;
      p.expr = 'grin';
      break;
    }
    case 'victory':
    case 'dance': {
      const ph = t * 8;
      p.armF = [2.6 + S(ph) * 0.4, 0.4];
      p.armB = [2.4 - S(ph) * 0.4, 0.5];
      p.legF = [S(ph) * 0.5, -Math.max(0, S(ph)) * 1.1];
      p.legB = [-S(ph) * 0.5, -Math.max(0, -S(ph)) * 1.1];
      p.bob = -Math.abs(S(ph)) * 7;
      p.head = S(ph * 0.5) * 0.15;
      p.expr = 'grin';
      p.gunOut = st.anim === 'victory';
      p.hatOff = st.anim === 'victory' ? Math.max(0, S(ph * 0.5)) * 0.35 : 0;
      break;
    }
    case 'cower': {
      p.armF = [2.4, 1.6];
      p.armB = [2.2, 1.8];
      p.legF = [0.7, -1.4];
      p.legB = [0.1, -1.5];
      p.bob = 10 + S(t * 30) * 0.8;
      p.lean = 0.3;
      p.expr = 'shock';
      break;
    }
    case 'play': {
      // piano player / banjo
      p.armF = [1.3 + S(t * 14) * 0.15, 0.6];
      p.armB = [1.2 + S(t * 13 + 1) * 0.15, 0.7];
      p.legF = [1.5, -1.5];
      p.legB = [1.4, -1.5];
      p.bob = 14;
      p.head = S(t * 3) * 0.12;
      p.expr = 'grin';
      break;
    }
    case 'talk': {
      p.armF = [0.6 + S(t * 3) * 0.4, 0.9 + S(t * 5) * 0.3];
      p.armB = [-0.1, 0.4];
      p.mouth = (S(t * 17) * 0.5 + 0.5);
      p.head = S(t * 2) * 0.06;
      p.bob = breathe;
      p.expr = st.expr || 'grin';
      break;
    }
    default: { // idle
      p.armF = [0.12 + breathe * 0.04, 0.25];
      p.armB = [-0.12, 0.3];
      p.bob = breathe * 1.0;
      p.head = S(t * 0.7 + seed) * 0.04;
      if (twoHanded) { p.armF = [0.6, 1.2]; p.armB = [0.35, 1.5]; }
      if (melee) { p.armF = [0.35, 0.8]; }
    }
  }
  if (st.expr && st.anim !== 'talk') p.expr = st.expr;
  return p;
}
