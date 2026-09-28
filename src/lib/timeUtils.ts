/**
 * Formats a date string into Arabic time representation e.g. "12:42 م"
 */
export function formatArabicTime(dateString: string): string {
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '';

    return date.toLocaleTimeString('ar-SA', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return '';
  }
}

/**
 * Returns human-friendly relative Arabic time e.g. "منذ 15 ثانية" or "منذ 3 دقائق"
 */
export function formatArabicRelativeTime(dateString: string): string {
  try {
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return '';

    const diffInSeconds = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));

    if (diffInSeconds < 10) {
      return 'الآن';
    }
    if (diffInSeconds < 60) {
      return `منذ ${diffInSeconds} ثانية`;
    }

    const diffInMinutes = Math.floor(diffInSeconds / 60);
    if (diffInMinutes === 1) {
      return 'منذ دقيقة';
    }
    if (diffInMinutes === 2) {
      return 'منذ دقيقتين';
    }
    if (diffInMinutes >= 3 && diffInMinutes <= 10) {
      return `منذ ${diffInMinutes} دقائق`;
    }
    if (diffInMinutes < 60) {
      return `منذ ${diffInMinutes} دقيقة`;
    }

    const diffInHours = Math.floor(diffInMinutes / 60);
    if (diffInHours === 1) {
      return 'منذ ساعة';
    }
    if (diffInHours === 2) {
      return 'منذ ساعتين';
    }
    if (diffInHours >= 3 && diffInHours <= 10) {
      return `منذ ${diffInHours} ساعات`;
    }
    return `منذ ${diffInHours} ساعة`;
  } catch {
    return '';
  }
}
