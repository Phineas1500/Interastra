export const fmt = (n: number) =>
  [...(n >= 3600 ? [Math.floor(n / 3600)] : []), Math.floor(n / 60) % 60, Math.floor(n % 60)]
    .map((x) => String(x).padStart(2, '0'))
    .join(':')
