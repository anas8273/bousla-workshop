export function durationLabel(minutes: number) {
  if (minutes === 1) return 'دقيقة واحدة';
  if (minutes === 2) return 'دقيقتان';
  return `${minutes.toLocaleString('ar-SA-u-nu-arab')} ${minutes >= 3 && minutes <= 10 ? 'دقائق' : 'دقيقة'}`;
}
