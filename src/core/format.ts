export const fmt = (n: number) =>
  [...(n >= 3600 ? [Math.floor(n / 3600)] : []), Math.floor(n / 60) % 60, Math.floor(n % 60)]
    .map((x) => String(x).padStart(2, '0'))
    .join(':')

export const preciseTime = (seconds: number) => {
  const ms = Math.round(seconds * 1000)
  return (
    fmt(ms / 1000) +
    (ms % 1000
      ? '.' +
        String(ms % 1000)
          .padStart(3, '0')
          .replace(/0+$/, '')
      : '')
  )
}
