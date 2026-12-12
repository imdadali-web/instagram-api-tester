function pad2(n) {
  return String(n).padStart(2, '0');
}

export function getLocalTimeZoneName() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local Time';
  } catch {
    return 'Local Time';
  }
}

/**
 * Converts local YYYY-MM-DD and HH:MM inputs into a UTC ISO-8601 string.
 */
export function localDateTimeToUtcIso(dateStr, timeStr) {
  if (typeof dateStr !== 'string' || typeof timeStr !== 'string') {
    return null;
  }
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  const timeMatch = /^(\d{2}):(\d{2})$/.exec(timeStr.trim());
  if (!dateMatch || !timeMatch) {
    return null;
  }

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);

  const local = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (
    Number.isNaN(local.getTime()) ||
    local.getFullYear() !== year ||
    local.getMonth() !== month - 1 ||
    local.getDate() !== day ||
    local.getHours() !== hour ||
    local.getMinutes() !== minute
  ) {
    return null;
  }

  return local.toISOString();
}

/**
 * Converts a UTC ISO-8601 timestamp into local YYYY-MM-DD and HH:MM input values.
 */
export function utcIsoToLocalDateAndTime(utcIso) {
  const ts = Date.parse(utcIso);
  if (!Number.isFinite(ts)) {
    return { date: '', time: '' };
  }
  const d = new Date(ts);
  return {
    date: `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`,
    time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}`,
  };
}

/**
 * Formats a UTC ISO timestamp in the user's local timezone.
 */
export function formatLocalDateTime(utcIso) {
  const ts = Date.parse(utcIso);
  if (!Number.isFinite(ts)) {
    return '—';
  }
  return new Date(ts).toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Returns local calendar date key (YYYY-MM-DD) for grouping UTC timestamps by user's local day.
 */
export function toLocalDateKey(dateOrIso) {
  const d = dateOrIso instanceof Date ? dateOrIso : new Date(dateOrIso);
  if (Number.isNaN(d.getTime())) {
    return '';
  }
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function getDefaultScheduleInputs(offsetMinutes = 30) {
  const future = new Date(Date.now() + offsetMinutes * 60 * 1000);
  return {
    date: `${future.getFullYear()}-${pad2(future.getMonth() + 1)}-${pad2(future.getDate())}`,
    time: `${pad2(future.getHours())}:${pad2(future.getMinutes())}`,
  };
}

/**
 * Computes inclusive UTC query window and local calendar grid days for Month, Week, or Day views.
 */
export function getViewDateRange(anchorDate, viewMode = 'month') {
  const base = anchorDate instanceof Date ? new Date(anchorDate.getTime()) : new Date(anchorDate);
  base.setHours(0, 0, 0, 0);

  let start;
  let end;
  let gridStart;
  let gridEnd;
  let title;

  if (viewMode === 'day') {
    start = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 0, 0, 0, 0);
    end = new Date(base.getFullYear(), base.getMonth(), base.getDate(), 23, 59, 59, 999);
    gridStart = start;
    gridEnd = end;
    title = base.toLocaleDateString(undefined, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  } else if (viewMode === 'week') {
    const dayOfWeek = base.getDay(); // Sunday = 0
    start = new Date(base.getFullYear(), base.getMonth(), base.getDate() - dayOfWeek, 0, 0, 0, 0);
    end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6, 23, 59, 59, 999);
    gridStart = start;
    gridEnd = end;
    const endLabel = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 6);
    title = `${start.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${endLabel.toLocaleDateString(
      undefined,
      { month: 'short', day: 'numeric', year: 'numeric' }
    )}`;
  } else {
    const firstOfMonth = new Date(base.getFullYear(), base.getMonth(), 1, 0, 0, 0, 0);
    const lastOfMonth = new Date(base.getFullYear(), base.getMonth() + 1, 0, 23, 59, 59, 999);
    start = new Date(firstOfMonth.getFullYear(), firstOfMonth.getMonth(), firstOfMonth.getDate() - firstOfMonth.getDay(), 0, 0, 0, 0);
    const trailingDays = 6 - lastOfMonth.getDay();
    end = new Date(lastOfMonth.getFullYear(), lastOfMonth.getMonth(), lastOfMonth.getDate() + trailingDays, 23, 59, 59, 999);
    gridStart = start;
    gridEnd = end;
    title = firstOfMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
  }

  const days = [];
  const cursor = new Date(gridStart.getFullYear(), gridStart.getMonth(), gridStart.getDate(), 0, 0, 0, 0);
  while (cursor.getTime() <= gridEnd.getTime()) {
    days.push(new Date(cursor.getTime()));
    cursor.setDate(cursor.getDate() + 1);
  }

  return {
    start,
    end,
    startUtcIso: start.toISOString(),
    endUtcIso: end.toISOString(),
    title,
    days,
    activeMonth: base.getMonth(),
  };
}

export function shiftCalendarAnchor(anchorDate, viewMode = 'month', direction = 1) {
  const next = anchorDate instanceof Date ? new Date(anchorDate.getTime()) : new Date(anchorDate);
  if (viewMode === 'day') {
    next.setDate(next.getDate() + direction);
  } else if (viewMode === 'week') {
    next.setDate(next.getDate() + 7 * direction);
  } else {
    next.setDate(1);
    next.setMonth(next.getMonth() + direction);
  }
  return next;
}

export function groupScheduledPostsByLocalDay(posts = []) {
  const map = new Map();
  for (const post of posts) {
    const key = toLocalDateKey(post.scheduledAt);
    if (!key) continue;
    if (!map.has(key)) {
      map.set(key, []);
    }
    map.get(key).push(post);
  }
  return map;
}
