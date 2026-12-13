/**
 * Cấu hình 10 đội chơi chung chung (Đội 1 - Đội 10) với màu sắc và icon SVG phân biệt rõ ràng.
 */

const TEAM_PRESETS = [
  { id: "team-1", name: "Đội 1", shortName: "Đội 1", color: "#f59e0b", iconKey: "truck", routeBranch: "559" },
  { id: "team-2", name: "Đội 2", shortName: "Đội 2", color: "#0ea5e9", iconKey: "ship", routeBranch: "759" },
  { id: "team-3", name: "Đội 3", shortName: "Đội 3", color: "#ef4444", iconKey: "torch", routeBranch: "559" },
  { id: "team-4", name: "Đội 4", shortName: "Đội 4", color: "#22c55e", iconKey: "star", routeBranch: "759" },
  { id: "team-5", name: "Đội 5", shortName: "Đội 5", color: "#a855f7", iconKey: "compass", routeBranch: "559" },
  { id: "team-6", name: "Đội 6", shortName: "Đội 6", color: "#f97316", iconKey: "radio", routeBranch: "759" },
  { id: "team-7", name: "Đội 7", shortName: "Đội 7", color: "#14b8a6", iconKey: "wheat", routeBranch: "559" },
  { id: "team-8", name: "Đội 8", shortName: "Đội 8", color: "#ec4899", iconKey: "flag", routeBranch: "759" },
  { id: "team-9", name: "Đội 9", shortName: "Đội 9", color: "#eab308", iconKey: "bolt", routeBranch: "559" },
  { id: "team-10", name: "Đội 10", shortName: "Đội 10", color: "#6366f1", iconKey: "scope", routeBranch: "759" }
];

const MAX_TEAMS = TEAM_PRESETS.length; // 10 đội tối đa
const MIN_TEAMS = 2;

function calculateOptimalTeamCount(playerCount, targetPerTeam = 5) {
  const safeTarget = Math.max(4, Math.min(5, targetPerTeam || 5));
  if (playerCount <= safeTarget * 2) return MIN_TEAMS;
  return Math.max(MIN_TEAMS, Math.min(MAX_TEAMS, Math.ceil(playerCount / safeTarget)));
}

function createTeamInstances(teamCount, customNamesMap = null) {
  const count = Math.max(MIN_TEAMS, Math.min(MAX_TEAMS, teamCount));
  return TEAM_PRESETS.slice(0, count).map((preset) => {
    const customName = customNamesMap?.get(preset.id);
    const finalName = customName || preset.name;
    return {
      ...preset,
      name: finalName,
      shortName: customName ? finalName.slice(0, 14) : preset.shortName,
      rawFuel: 0,
      normalizedFuel: 0,
      progress: 0,
      memberCount: 0,
      memberIds: []
    };
  });
}

function shuffleArray(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

module.exports = {
  TEAM_PRESETS,
  MIN_TEAMS,
  MAX_TEAMS,
  calculateOptimalTeamCount,
  createTeamInstances,
  shuffleArray
};
