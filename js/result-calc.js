(function (global) {
  'use strict';

  var BN = ['০','১','২','৩','৪','৫','৬','৭','৮','৯'];

  function bnDigits(value) {
    return String(value == null ? '' : value).replace(/\d/g, function (d) { return BN[Number(d)]; });
  }

  function enDigits(value) {
    var chars = '০১২৩৪৫৬৭৮৯';
    return String(value == null ? '' : value).replace(/[০-৯]/g, function (d) {
      return String(chars.indexOf(d));
    });
  }

  function numberValue(value, fallback) {
    var text = enDigits(value);
    if (text == null || String(text).trim() === '') return fallback == null ? null : fallback;
    var number = Number(String(text).replace(',', '.'));
    return isFinite(number) ? number : (fallback == null ? null : fallback);
  }

  function naturalRoll(a, b) {
    var left = String(a == null ? '' : a).trim();
    var right = String(b == null ? '' : b).trim();
    var collator = typeof Intl !== 'undefined'
      ? new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })
      : null;
    return collator ? collator.compare(left, right) : left.localeCompare(right);
  }

  function compareName(a, b) {
    var left = String(a == null ? '' : a).trim();
    var right = String(b == null ? '' : b).trim();
    return left.localeCompare(right, 'bn', { sensitivity: 'base' });
  }

  function compareStudents(a, b) {
    var aTotal = numberValue(a.total, -1);
    var bTotal = numberValue(b.total, -1);
    if (bTotal !== aTotal) return bTotal - aTotal;

    var aRoll = String(a.roll == null ? '' : a.roll).trim();
    var bRoll = String(b.roll == null ? '' : b.roll).trim();
    if (aRoll && !bRoll) return -1;
    if (!aRoll && bRoll) return 1;
    if (aRoll && bRoll) {
      var rollCompare = naturalRoll(aRoll, bRoll);
      if (rollCompare) return rollCompare;
    }
    var nameCompare = compareName(a.name, b.name);
    if (nameCompare) return nameCompare;
    return String(a.id || '').localeCompare(String(b.id || ''));
  }

  function validateSheet(sheet) {
    var start = String(sheet.start_date || '');
    var end = String(sheet.end_date || '');
    if (!start || !end) return 'শুরুর ও শেষ তারিখ দিতে হবে';
    if (end < start) return 'শেষ তারিখ শুরুর তারিখের আগে হতে পারে না';
    var behaviorMax = numberValue(sheet.behavior_max, 5);
    if (behaviorMax < 0 || behaviorMax > 100) return 'আচরণের পূর্ণমান ০ থেকে ১০০-এর মধ্যে হতে হবে';
    return '';
  }

  function readingMarks(session) {
    var marks = session.para_marks;
    return marks && typeof marks === 'object' ? marks : null;
  }

  function readingEntry(session, studentId) {
    var marks = readingMarks(session);
    if (!marks) return null;
    var raw = marks[studentId];
    if (raw == null || String(raw).trim() === '') return null;
    return numberValue(raw, 0) || 0;
  }

  function sessionHasReading(session) {
    var marks = readingMarks(session);
    if (!marks) return false;
    return Object.keys(marks).some(function (key) {
      var raw = marks[key];
      return raw != null && String(raw).trim() !== '';
    });
  }

  function calculateRow(options) {
    var sheet = options.sheet;
    var student = options.student;
    var sessions = options.sessions || [];
    var mark = options.mark || null;

    var studentSessions = sessions.filter(function (session) {
      return session.batch_id === student.batch_id
        && session.session_date >= sheet.start_date
        && session.session_date <= sheet.end_date;
    });

    var attendanceTotal = studentSessions.length;
    var attendanceGot = studentSessions.filter(function (session) {
      return Array.isArray(session.present_ids) && session.present_ids.indexOf(student.id) !== -1;
    }).length;

    var readingTotal = 0;
    var readingGot = 0;
    studentSessions.forEach(function (session) {
      if (sessionHasReading(session)) readingTotal += 1;
      var value = readingEntry(session, student.id);
      if (value != null) readingGot += value > 0 ? value : 0;
    });

    var behaviorMax = numberValue(sheet.behavior_max, 5);
    var oralMax = 100 - attendanceTotal - readingTotal - behaviorMax;
    var absent = !!(mark && mark.oral_absent);
    var behavior = mark && mark.behavior != null ? numberValue(mark.behavior, null) : null;
    var oral = absent ? null : (mark && mark.oral != null ? numberValue(mark.oral, null) : null);
    var pending = absent ? false : (oral == null || behavior == null);
    var total = absent
      ? attendanceGot + readingGot + (behavior == null ? 0 : behavior)
      : (pending ? null : attendanceGot + readingGot + behavior + oral);

    return {
      id: student.id,
      name: student.name,
      roll: student.roll || '',
      batch_id: student.batch_id,
      attendance_got: attendanceGot,
      attendance_total: attendanceTotal,
      reading_got: readingGot,
      reading_total: readingTotal,
      behavior: behavior,
      behavior_max: behaviorMax,
      oral: oral,
      oral_max: oralMax,
      absent: absent,
      total: total,
      pending: pending,
      rank: null
    };
  }

  function validateTotals(row) {
    if (row.attendance_total + row.reading_total + row.behavior_max > 100) {
      return 'উপস্থিতি, পড়া আদায় ও আচরণের যোগফল ১০০ ছাড়িয়েছে';
    }
    if (row.oral != null && (row.oral < 0 || row.oral > row.oral_max)) {
      return 'মৌখিক নম্বর ০ থেকে ' + bnDigits(row.oral_max) + '-এর মধ্যে হতে হবে';
    }
    if (row.behavior != null && (row.behavior < 0 || row.behavior > row.behavior_max)) {
      return 'আচরণের নম্বর ০ থেকে ' + bnDigits(row.behavior_max) + '-এর মধ্যে হতে হবে';
    }
    return '';
  }

  function clampMark(value, max) {
    var number = numberValue(value, null);
    if (number == null) return null;
    if (number < 0) return 0;
    var limit = numberValue(max, null);
    if (limit != null && number > limit) return limit;
    return number;
  }

  function rankRows(rows) {
    var ranked = rows.filter(function (row) { return !row.pending && !row.absent && row.total != null; }).slice();
    ranked.sort(compareStudents);
    ranked.forEach(function (row, index) { row.rank = index + 1; });
    var rest = rows.filter(function (row) { return row.absent || row.pending || row.total == null; }).slice();
    rest.forEach(function (row) { row.rank = null; });
    rest.sort(function (a, b) {
      var nameCompare = compareName(a.name, b.name);
      if (nameCompare) return nameCompare;
      return naturalRoll(a.roll, b.roll);
    });
    return ranked.concat(rest);
  }

  var api = {
    bnDigits: bnDigits,
    enDigits: enDigits,
    numberValue: numberValue,
    naturalRoll: naturalRoll,
    validateSheet: validateSheet,
    calculateRow: calculateRow,
    validateTotals: validateTotals,
    clampMark: clampMark,
    rankRows: rankRows
  };
  global.IqraResultCalc = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
