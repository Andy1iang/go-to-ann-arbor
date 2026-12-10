// These driving violations normally only enter the citation record. During an
// active street race they are reported to dispatch and can start a pursuit.
const REPORTED_RACE_VIOLATIONS = new Set(['speed', 'red', 'oneway', 'keepright', 'sidewalk', 'crosswalk']);

export function raceReportsOffence(kind, active) {
  return !!active && REPORTED_RACE_VIOLATIONS.has(kind);
}
