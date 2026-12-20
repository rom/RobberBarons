// Time-of-day palettes shared by the 2D and 3D renderers.
export const PALETTES = {
  dawn: {
    sky: ['#4b5d9e', '#c98aa6', '#f7c59f'], sun: '#ffe7b8', sunY: 0.72, far: '#8c6a8a', far2: '#a67c86',
    mid: '#a6705a', ground: '#c99a6c', groundDark: '#9d714b', tint: 'rgba(255,170,140,0.10)', light: 0.92, fog: '#d9a99a', stars: 0.2,
  },
  day: {
    sky: ['#2f7fd1', '#78b9e8', '#d6eef7'], sun: '#fffbe0', sunY: 0.18, far: '#c79270', far2: '#d7a985',
    mid: '#b77a4f', ground: '#d6aa70', groundDark: '#ab7f4c', tint: null, light: 1, fog: '#e3d2b4', stars: 0,
  },
  sunset: {
    sky: ['#2b2759', '#c2516a', '#ffb15c'], sun: '#ffdd7a', sunY: 0.78, far: '#6e3d58', far2: '#8f4f5f',
    mid: '#8a4a42', ground: '#c47e52', groundDark: '#93573a', tint: 'rgba(255,110,40,0.13)', light: 0.85, fog: '#d58a6a', stars: 0.1,
  },
  night: {
    sky: ['#050816', '#14204a', '#2f3f78'], sun: '#f4f1d6', sunY: 0.2, far: '#1f2546', far2: '#2a3158',
    mid: '#2a2c45', ground: '#5c5266', groundDark: '#3e3648', tint: 'rgba(15,25,80,0.38)', light: 0.55, fog: '#2a3158', stars: 1, moon: true,
  },
  interior: {
    sky: ['#2a1a10', '#3a2416', '#4a2e1b'], sun: '#ffd98a', sunY: 0.2, far: '#3a2416', far2: '#4a2e1b',
    mid: '#5a381f', ground: '#8a5a32', groundDark: '#5e3c20', tint: 'rgba(255,160,60,0.06)', light: 0.9, fog: '#3a2416', stars: 0,
  },
};
