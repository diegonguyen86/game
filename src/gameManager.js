const { QUESTIONS } = require("./questions");
const { ROLES, ROLE_ORDER, REQUIRED_ROLES, OPTIONAL_ROLES, SKILLS } = require("./roles");
const {
  MIN_TEAMS,
  MAX_TEAMS,
  calculateOptimalTeamCount,
  createTeamInstances,
  shuffleArray
} = require("./teams");

const DEFAULT_DURATION_SEC = 300; // 5 phút
const TARGET_NORMALIZED_FUEL = 3400; // Đích phe (~3:30 - 4:45 phút cho phe mạnh)
const PLAYER_FINISH_FUEL = 360; // Đích cá nhân để xếp hạng Top 5 người về đích sớm nhất
const BASE_FUEL_BY_ROLE = {
  driver: 28,
  supply: 20,
  engineer: 20,
  saboteur: 18,
  comms: 20
};
const FINAL_SURGE_MS = 60_000;
const MAX_ENERGY = 6;
const STARTING_ENERGY = 2; // Khởi đầu 2 Pin để vào trận dùng được kỹ năng đồng đội sớm
const SHIELD_DURATION_MS = 20_000;
const TRAP_COOLDOWN_MS = 7_000;
const COMBO_WINDOW_MS = 10_000;

const BOT_NAMES = [
  "Minh Quân (Bot)",
  "Ngọc Ánh (Bot)",
  "Gia Huy (Bot)",
  "Thảo Vy (Bot)",
  "Đức Anh (Bot)",
  "Khánh Linh (Bot)",
  "Hoàng Nam (Bot)",
  "Bảo Trân (Bot)",
  "Tuấn Kiệt (Bot)",
  "Phương Nhi (Bot)",
  "Thanh Tùng (Bot)",
  "Hải Yến (Bot)"
];

function formatElapsedMmSs(ms) {
  const sec = Math.max(1, Math.round(ms / 1000));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

class GameManager {
  constructor({ nowFn = () => Date.now() } = {}) {
    this.now = nowFn;
    this.phase = "lobby";
    this.durationSec = DEFAULT_DURATION_SEC;
    this.teamConfig = {
      teamCount: 6,
      maxPerTeam: 5,
      joinMode: "choice"
    };
    this.customTeamNames = new Map();
    this.teamStates = new Map();
    this.teams = createTeamInstances(this.teamConfig.teamCount, this.customTeamNames);
    this.ensureTeamStates();
    this.players = new Map();
    this.feed = [];
    this.startedAt = null;
    this.endsAt = null;
    this.pausedRemainingMs = null;
    this.turnCounter = 0;
    this.botCounter = 0;
  }

  ensureTeamStates() {
    for (const t of this.teams) {
      if (!this.teamStates.has(t.id)) {
        this.teamStates.set(t.id, this.createInitialTeamState());
      }
    }
  }

  createInitialTeamState() {
    return {
      gas: 75,
      bonusFuel: 0,
      brokenUntil: 0,
      convoyShieldUntil: 0,
      boostUntil: 0,
      surgeUntil: 0,
      recentCorrects: [],
      lastComboAt: 0,
      finishedAt: null,
      finishElapsedMs: null
    };
  }

  resetAllTeamStates() {
    this.teamStates.clear();
    this.ensureTeamStates();
  }

  getRemainingMs() {
    if (this.phase === "lobby") return this.durationSec * 1000;
    if (this.phase === "paused") return Math.max(0, this.pausedRemainingMs || 0);
    if (this.phase === "finished") return 0;
    return Math.max(0, (this.endsAt || 0) - this.now());
  }

  isFinalSurge() {
    return this.phase === "playing" && this.getRemainingMs() <= FINAL_SURGE_MS;
  }

  getTeamMemberCount(teamId) {
    let count = 0;
    for (const p of this.players.values()) {
      if (p.teamId === teamId) count++;
    }
    return count;
  }

  pickNextRoleForTeam(teamId) {
    const taken = new Set();
    for (const p of this.players.values()) {
      if (p.teamId === teamId && p.roleId) {
        taken.add(p.roleId);
      }
    }
    // Ưu tiên lấp đủ 4 vai bắt buộc trước khi cấp vai tùy chọn (người thứ 5)
    for (const roleId of REQUIRED_ROLES) {
      if (!taken.has(roleId)) return roleId;
    }
    for (const roleId of OPTIONAL_ROLES) {
      if (!taken.has(roleId)) return roleId;
    }
    const count = this.getTeamMemberCount(teamId);
    return REQUIRED_ROLES[count % REQUIRED_ROLES.length];
  }

  getMissingRequiredRoles(teamId) {
    const members = Array.from(this.players.values()).filter((p) => p.teamId === teamId);
    if (members.length === 0) return [];
    const held = new Set(members.map((m) => m.roleId));
    return REQUIRED_ROLES.filter((roleId) => !held.has(roleId));
  }

  /**
   * Tự động bù vai bắt buộc còn thiếu nếu trong đội có người đang giữ vai tùy chọn hoặc trùng vai.
   */
  normalizeTeamRoles(teamId) {
    if (this.phase !== "lobby") return;
    const members = Array.from(this.players.values()).filter((p) => p.teamId === teamId);
    if (members.length === 0) return;

    const missing = this.getMissingRequiredRoles(teamId);
    if (missing.length === 0) return;

    const seenRequired = new Set();
    const reassignable = [];
    for (const m of members) {
      if (!ROLES[m.roleId]?.required) {
        reassignable.push(m);
      } else if (seenRequired.has(m.roleId)) {
        reassignable.push(m);
      } else {
        seenRequired.add(m.roleId);
      }
    }

    for (const roleId of missing) {
      const candidate = reassignable.shift();
      if (!candidate) break;
      candidate.roleId = roleId;
    }
  }

  setSettings({ durationSec, teamCount, maxPerTeam, joinMode } = {}) {
    if (this.phase !== "lobby") {
      return { ok: false, error: "Chỉ chỉnh được cài đặt khi đang ở sảnh chờ." };
    }
    if (typeof durationSec === "number" && durationSec >= 60 && durationSec <= 900) {
      this.durationSec = Math.round(durationSec);
    }
    if (maxPerTeam === 0 || maxPerTeam === 4 || maxPerTeam === 5) {
      this.teamConfig.maxPerTeam = maxPerTeam;
    }
    if (joinMode === "choice" || joinMode === "auto") {
      this.teamConfig.joinMode = joinMode;
    }
    if (typeof teamCount === "number") {
      const clamped = Math.max(MIN_TEAMS, Math.min(MAX_TEAMS, Math.round(teamCount)));
      if (clamped !== this.teamConfig.teamCount) {
        this.teamConfig.teamCount = clamped;
        this.teams = createTeamInstances(clamped, this.customTeamNames);
        this.ensureTeamStates();
        for (const player of this.players.values()) {
          if (!this.teams.some((t) => t.id === player.teamId)) {
            player.teamId = this.pickSmallestTeamId({ ignoreLimit: true });
            player.roleId = this.pickNextRoleForTeam(player.teamId);
          }
        }
      }
    }

    this.recalculateTeams();
    return { ok: true };
  }

  renameTeam(teamId, newName) {
    if (this.phase !== "lobby") {
      return { ok: false, error: "Chỉ đổi tên phe khi đang ở sảnh chờ." };
    }
    const clean = String(newName || "").trim().replace(/\s+/g, " ").slice(0, 26);
    if (!clean || clean.length < 2) {
      return { ok: false, error: "Tên phe cần tối thiểu 2 ký tự." };
    }
    const team = this.teams.find((t) => t.id === teamId);
    if (!team) {
      return { ok: false, error: "Không tìm thấy phe." };
    }
    this.customTeamNames.set(teamId, clean);
    team.name = clean;
    team.shortName = clean.slice(0, 14);
    return { ok: true };
  }

  rebalanceTeams({ shuffle = true, autoFitCount = false } = {}) {
    if (this.phase !== "lobby") {
      return { ok: false, error: "Chỉ cân bằng lại phe trước khi bắt đầu." };
    }

    const limit = this.teamConfig.maxPerTeam;
    if (autoFitCount || (limit > 0 && this.players.size > this.teamConfig.teamCount * limit)) {
      const targetSize = limit > 0 ? limit : 5;
      this.teamConfig.teamCount = calculateOptimalTeamCount(this.players.size, targetSize);
    }

    this.teams = createTeamInstances(this.teamConfig.teamCount, this.customTeamNames);
    this.resetAllTeamStates();

    const list = Array.from(this.players.values());
    const ordered = shuffle ? shuffleArray(list) : list;

    // Xóa vai trò tạm rồi chia lại đều để mỗi phe nhận đủ bộ vai trò theo thứ tự
    for (const p of ordered) {
      p.teamId = null;
      p.roleId = null;
    }

    ordered.forEach((player, idx) => {
      const team = this.teams[idx % this.teams.length];
      player.teamId = team.id;
      player.roleId = this.pickNextRoleForTeam(team.id);
    });

    this.recalculateTeams();
    return { ok: true };
  }

  movePlayerToTeam(playerId, teamId) {
    if (this.phase !== "lobby") {
      return { ok: false, error: "Không thể đổi phe khi trận đấu đã bắt đầu." };
    }
    const player = this.players.get(playerId);
    const team = this.teams.find((t) => t.id === teamId);
    if (!player || !team) {
      return { ok: false, error: "Không tìm thấy người chơi hoặc phe." };
    }
    const oldTeamId = player.teamId;
    player.teamId = team.id;
    player.roleId = this.pickNextRoleForTeam(team.id);
    if (oldTeamId) this.normalizeTeamRoles(oldTeamId);
    this.recalculateTeams();
    return { ok: true };
  }

  switchPlayerTeam(playerId, targetTeamId) {
    if (this.phase !== "lobby") {
      return { ok: false, error: "Trận đấu đã bắt đầu, không thể đổi phe." };
    }
    if (this.teamConfig.joinMode !== "choice") {
      return { ok: false, error: "Host đang bật chế độ chia phe tự động." };
    }
    const player = this.players.get(playerId);
    const team = this.teams.find((t) => t.id === targetTeamId);
    if (!player || !team) {
      return { ok: false, error: "Phe không tồn tại." };
    }
    if (player.teamId === targetTeamId) {
      return { ok: true };
    }
    const limit = this.teamConfig.maxPerTeam;
    if (limit > 0 && this.getTeamMemberCount(targetTeamId) >= limit) {
      return { ok: false, error: `${team.name} đã đủ ${limit}/${limit} người rồi!` };
    }
    const oldTeamId = player.teamId;
    player.teamId = targetTeamId;
    player.roleId = this.pickNextRoleForTeam(targetTeamId);
    if (oldTeamId) this.normalizeTeamRoles(oldTeamId);
    this.recalculateTeams();
    return { ok: true };
  }

  selectPlayerRole(playerId, roleId) {
    if (this.phase !== "lobby") {
      return { ok: false, error: "Chỉ đổi vai trò khi đang ở sảnh chờ." };
    }
    if (!ROLES[roleId]) {
      return { ok: false, error: "Vai trò không hợp lệ." };
    }
    const player = this.players.get(playerId);
    if (!player) {
      return { ok: false, error: "Không tìm thấy người chơi." };
    }
    if (player.roleId === roleId) return { ok: true };

    const teamMembers = Array.from(this.players.values()).filter((p) => p.teamId === player.teamId);
    const otherMembers = teamMembers.filter((p) => p.id !== player.id);

    // Nếu chọn vai Tùy chọn (Truyền Tin), bắt buộc các đồng đội khác đã phủ đủ 4 vai bắt buộc
    if (!ROLES[roleId].required) {
      const otherHeld = new Set(otherMembers.map((p) => p.roleId));
      const missing = REQUIRED_ROLES.filter((r) => !otherHeld.has(r));
      if (missing.length > 0) {
        return {
          ok: false,
          error: `Đội cần đủ 4 vai bắt buộc trước khi chọn ${ROLES[roleId].name} (còn thiếu ${missing
            .map((r) => ROLES[r].name)
            .join(", ")})!`
        };
      }
    }

    const holder = otherMembers.find((p) => p.roleId === roleId);
    if (holder && teamMembers.length <= 5) {
      if (holder.isBot) {
        holder.roleId = player.roleId;
      } else {
        return { ok: false, error: `Vai ${ROLES[roleId].name} đã có ${holder.name} đảm nhận!` };
      }
    }

    player.roleId = roleId;
    this.recalculateTeams();
    return { ok: true };
  }

  kickPlayer(playerId) {
    const player = this.players.get(playerId);
    if (!player) return { ok: false, error: "Không tìm thấy người chơi." };
    const oldTeamId = player.teamId;
    this.players.delete(playerId);
    if (oldTeamId) this.normalizeTeamRoles(oldTeamId);
    this.recalculateTeams();
    return { ok: true, removedName: player.name };
  }

  buildShuffledDeck(avoidFirstId = null) {
    const ids = shuffleArray(QUESTIONS.map((q) => q.id));
    if (avoidFirstId !== null && ids.length > 1 && ids[0] === avoidFirstId) {
      const swapIdx = 1 + Math.floor(Math.random() * (ids.length - 1));
      [ids[0], ids[swapIdx]] = [ids[swapIdx], ids[0]];
    }
    return ids;
  }

  createPlayerRecord({ id, name, socketId = null, isBot = false }) {
    const deck = this.buildShuffledDeck();
    const now = this.now();
    return {
      id,
      name: name.trim().slice(0, 24),
      socketId,
      isBot,
      connected: true,
      teamId: null,
      roleId: "driver",
      fuel: 0,
      energy: STARTING_ENERGY,
      streak: 0,
      bestStreak: 0,
      finishedAt: null,
      finishElapsedMs: null,
      deck,
      deckCursor: 0,
      roundNumber: 1,
      currentTurnId: ++this.turnCounter,
      eliminatedIndices: [],
      shieldUntil: 0,
      activeTrap: null,
      immuneUntil: 0,
      lastAnsweredAt: 0,
      nextBotActionAt: isBot ? now + 3800 + Math.floor(Math.random() * 3600) : 0,
      stats: {
        answered: 0,
        correct: 0,
        suppliesGiven: 0,
        trapsThrown: 0
      }
    };
  }

  pickSmallestTeamId({ ignoreLimit = false } = {}) {
    const limit = this.teamConfig.maxPerTeam;
    let bestTeam = null;
    let minCount = Infinity;

    for (const team of this.teams) {
      const c = this.getTeamMemberCount(team.id);
      if (!ignoreLimit && limit > 0 && c >= limit) continue;
      if (c < minCount) {
        minCount = c;
        bestTeam = team;
      }
    }
    return bestTeam ? bestTeam.id : null;
  }

  joinPlayer({ playerId, name, teamId = null, roleId = null, socketId }) {
    const cleanName = String(name || "")
      .trim()
      .replace(/\s+/g, " ")
      .slice(0, 24);

    if (playerId && this.players.has(playerId)) {
      const existing = this.players.get(playerId);
      existing.socketId = socketId;
      existing.connected = true;
      if (cleanName && this.phase === "lobby") {
        existing.name = cleanName;
      }
      if (!existing.teamId || !this.teams.some((t) => t.id === existing.teamId)) {
        existing.teamId = this.pickSmallestTeamId({ ignoreLimit: true });
        existing.roleId = this.pickNextRoleForTeam(existing.teamId);
      }
      this.recalculateTeams();
      return { ok: true, player: existing, reconnected: true };
    }

    if (!cleanName || cleanName.length < 2) {
      return { ok: false, error: "Tên cần tối thiểu 2 ký tự." };
    }

    const duplicate = Array.from(this.players.values()).find(
      (p) => p.name.toLowerCase() === cleanName.toLowerCase()
    );
    if (duplicate && duplicate.connected) {
      return { ok: false, error: "Tên này đã có người dùng trong lớp, bạn thêm biệt danh/MSSV nhé!" };
    }
    if (duplicate && !duplicate.connected) {
      duplicate.socketId = socketId;
      duplicate.connected = true;
      this.recalculateTeams();
      return { ok: true, player: duplicate, reconnected: true };
    }

    let assignedTeamId = null;
    const limit = this.teamConfig.maxPerTeam;

    if (this.phase === "lobby" && this.teamConfig.joinMode === "choice" && teamId) {
      const chosen = this.teams.find((t) => t.id === teamId);
      if (!chosen) {
        return { ok: false, error: "Phe bạn chọn không còn tồn tại." };
      }
      if (limit > 0 && this.getTeamMemberCount(chosen.id) >= limit) {
        return {
          ok: false,
          error: `${chosen.name} đã đủ ${limit}/${limit} người! Hãy chọn phe khác còn chỗ.`
        };
      }
      assignedTeamId = chosen.id;
    } else {
      assignedTeamId = this.pickSmallestTeamId({ ignoreLimit: this.phase !== "lobby" });
      if (!assignedTeamId) {
        return {
          ok: false,
          error: "Tất cả các phe đã đủ người! Nhờ Host tăng thêm số phe hoặc giới hạn chỗ nhé."
        };
      }
    }

    const newId = playerId || `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
    const player = this.createPlayerRecord({ id: newId, name: cleanName, socketId });
    player.teamId = assignedTeamId;
    if (roleId && ROLES[roleId]) {
      const taken = Array.from(this.players.values()).some(
        (p) => p.teamId === assignedTeamId && p.roleId === roleId && !p.isBot
      );
      player.roleId = taken ? this.pickNextRoleForTeam(assignedTeamId) : roleId;
    } else {
      player.roleId = this.pickNextRoleForTeam(assignedTeamId);
    }
    this.players.set(player.id, player);
    if (this.phase === "lobby") {
      this.normalizeTeamRoles(assignedTeamId);
    }

    this.recalculateTeams();
    return { ok: true, player, reconnected: false };
  }

  disconnectBySocket(socketId) {
    for (const player of this.players.values()) {
      if (player.socketId === socketId) {
        player.connected = false;
        player.socketId = null;
        return player;
      }
    }
    return null;
  }

  addDemoBots(count = 10) {
    if (this.phase !== "lobby") {
      return { ok: false, error: "Chỉ thêm Bot thử nghiệm ở sảnh chờ." };
    }
    const existingNames = new Set(Array.from(this.players.values()).map((p) => p.name));
    let added = 0;
    for (const botName of BOT_NAMES) {
      if (added >= count) break;
      if (existingNames.has(botName)) continue;
      const targetTeamId = this.pickSmallestTeamId({ ignoreLimit: false });
      if (!targetTeamId) break;
      const botId = `bot-${++this.botCounter}`;
      const bot = this.createPlayerRecord({ id: botId, name: botName, isBot: true });
      bot.teamId = targetTeamId;
      bot.roleId = this.pickNextRoleForTeam(targetTeamId);
      this.players.set(botId, bot);
      added++;
    }
    this.recalculateTeams();
    return { ok: true, added };
  }

  clearDemoBots() {
    if (this.phase !== "lobby") {
      return { ok: false, error: "Chỉ xóa Bot khi đang ở sảnh chờ." };
    }
    let removed = 0;
    for (const [id, p] of this.players.entries()) {
      if (p.isBot) {
        this.players.delete(id);
        removed++;
      }
    }
    this.recalculateTeams();
    return { ok: true, removed };
  }

  startGame() {
    if (this.phase !== "lobby") {
      return { ok: false, error: "Trận đấu đã bắt đầu rồi." };
    }
    if (this.players.size < 2) {
      return { ok: false, error: "Cần ít nhất 2 người chơi để bắt đầu." };
    }
    const activeTeams = this.teams.filter((t) => this.getTeamMemberCount(t.id) > 0);
    if (activeTeams.length < 2) {
      return { ok: false, error: "Cần ít nhất 2 đội có thành viên để đua với nhau!" };
    }

    // Tự chuẩn hóa vai trò để ưu tiên đủ 4 vai bắt buộc, và chặn nếu đội >= 4 người vẫn thiếu vai bắt buộc
    for (const t of activeTeams) {
      this.normalizeTeamRoles(t.id);
      const count = this.getTeamMemberCount(t.id);
      const missing = this.getMissingRequiredRoles(t.id);
      if (count >= REQUIRED_ROLES.length && missing.length > 0) {
        return {
          ok: false,
          error: `${t.name} chưa đủ 4 vai bắt buộc (thiếu: ${missing.map((r) => ROLES[r].name).join(", ")})!`
        };
      }
    }
    const activeTeamsCount = activeTeams.length;

    const now = this.now();
    this.phase = "playing";
    this.startedAt = now;
    this.endsAt = now + this.durationSec * 1000;
    this.pausedRemainingMs = null;
    this.feed = [];
    this.resetAllTeamStates();

    for (const player of this.players.values()) {
      if (!player.roleId || !ROLES[player.roleId]) {
        player.roleId = this.pickNextRoleForTeam(player.teamId);
      }
      player.fuel = 0;
      player.energy = STARTING_ENERGY;
      player.streak = 0;
      player.bestStreak = 0;
      player.finishedAt = null;
      player.finishElapsedMs = null;
      player.deck = this.buildShuffledDeck();
      player.deckCursor = 0;
      player.roundNumber = 1;
      player.currentTurnId = ++this.turnCounter;
      player.eliminatedIndices = [];
      player.shieldUntil = 0;
      player.activeTrap = null;
      player.immuneUntil = 0;
      player.stats = { answered: 0, correct: 0, suppliesGiven: 0, trapsThrown: 0 };
      if (player.isBot) {
        player.nextBotActionAt = now + 2800 + Math.floor(Math.random() * 4000);
      }
    }

    this.recalculateTeams();
    this.pushFeed({
      kind: "system",
      iconKey: "flag",
      text: `Chặng đua bắt đầu! ${this.players.size} thành viên thuộc ${activeTeamsCount} đội xuất phát từ Hà Nội!`
    });
    return { ok: true };
  }

  pauseGame() {
    if (this.phase !== "playing") return { ok: false };
    this.pausedRemainingMs = this.getRemainingMs();
    this.phase = "paused";
    this.pushFeed({ kind: "system", iconKey: "clock", text: "Host đã tạm dừng đồng hồ." });
    return { ok: true };
  }

  resumeGame() {
    if (this.phase !== "paused") return { ok: false };
    const remaining = Math.max(1000, this.pausedRemainingMs || 0);
    this.endsAt = this.now() + remaining;
    this.pausedRemainingMs = null;
    this.phase = "playing";
    this.pushFeed({ kind: "system", iconKey: "flag", text: "Ván đấu tiếp tục!" });
    return { ok: true };
  }

  finishGame(reason = "timeout") {
    if (this.phase === "finished") return { ok: false };
    this.phase = "finished";
    this.pausedRemainingMs = 0;
    this.recalculateTeams();
    const leader = this.getRankedTeams()[0];
    this.pushFeed({
      kind: "system",
      iconKey: "trophy",
      text:
        reason === "all_finished"
          ? `Tất cả các đội đã về đích Bến Tre! ${leader ? `${leader.name} giành hạng nhất!` : ""}`
          : reason === "manual"
          ? `Host kết thúc sớm! ${leader ? `${leader.name} dẫn đầu!` : ""}`
          : `Hết giờ! ${leader ? `${leader.name} giành chiến thắng!` : ""}`
    });
    return { ok: true };
  }

  resetToLobby() {
    this.phase = "lobby";
    this.startedAt = null;
    this.endsAt = null;
    this.pausedRemainingMs = null;
    this.feed = [];
    this.resetAllTeamStates();
    for (const player of this.players.values()) {
      player.fuel = 0;
      player.energy = STARTING_ENERGY;
      player.streak = 0;
      player.bestStreak = 0;
      player.finishedAt = null;
      player.finishElapsedMs = null;
      player.eliminatedIndices = [];
      player.shieldUntil = 0;
      player.activeTrap = null;
      player.immuneUntil = 0;
      player.stats = { answered: 0, correct: 0, suppliesGiven: 0, trapsThrown: 0 };
    }
    this.recalculateTeams();
    return { ok: true };
  }

  getQuestionById(id) {
    return QUESTIONS.find((q) => q.id === id) || QUESTIONS[0];
  }

  getCurrentQuestionForPlayer(playerId) {
    const player = this.players.get(playerId);
    if (!player) return null;
    const qId = player.deck[player.deckCursor] || QUESTIONS[0].id;
    const q = this.getQuestionById(qId);
    return {
      turnId: player.currentTurnId,
      questionNumber: player.deckCursor + 1,
      totalInDeck: QUESTIONS.length,
      roundNumber: player.roundNumber,
      id: q.id,
      question: q.question,
      options: q.options,
      eliminatedIndices: player.eliminatedIndices || []
    };
  }

  advancePlayerQuestion(player) {
    const lastId = player.deck[player.deckCursor];
    player.deckCursor += 1;
    if (player.deckCursor >= player.deck.length) {
      player.deck = this.buildShuffledDeck(lastId);
      player.deckCursor = 0;
      player.roundNumber += 1;
    }
    player.currentTurnId = ++this.turnCounter;
    player.eliminatedIndices = [];
  }

  cleanExpiredEffects(player, now) {
    if (player.activeTrap && player.activeTrap.until <= now) {
      player.activeTrap = null;
    }
    if (player.shieldUntil && player.shieldUntil <= now) {
      player.shieldUntil = 0;
    }
  }

  cleanExpiredTeamStates(now) {
    for (const st of this.teamStates.values()) {
      if (st.brokenUntil && st.brokenUntil <= now) st.brokenUntil = 0;
      if (st.convoyShieldUntil && st.convoyShieldUntil <= now) st.convoyShieldUntil = 0;
      if (st.boostUntil && st.boostUntil <= now) st.boostUntil = 0;
      if (st.surgeUntil && st.surgeUntil <= now) st.surgeUntil = 0;
    }
  }

  getTeamSpeedMultiplier(teamState, roleId, now) {
    let mult = 1;
    // Xe bị phá hỏng -> giảm 50% tốc độ đẩy
    if (teamState.brokenUntil > now) {
      mult *= 0.5;
    }
    // Hết xăng (< 15%) -> Lái xe và cả đội chạy chậm 0.55x; nhiều xăng (>= 75%) -> tăng tốc 1.25x
    if (teamState.gas < 15) {
      mult *= roleId === "driver" ? 0.5 : 0.7;
    } else if (teamState.gas >= 75) {
      mult *= 1.25;
    }
    if (teamState.boostUntil > now) mult *= 1.35;
    if (teamState.surgeUntil > now) mult *= 1.4;
    if (this.isFinalSurge()) mult *= 1.5;
    return mult;
  }

  submitAnswer({ playerId, turnId, selectedIndex }) {
    if (this.phase !== "playing") {
      return { ok: false, error: "Trận đấu chưa diễn ra hoặc đang tạm dừng." };
    }
    const player = this.players.get(playerId);
    if (!player) {
      return { ok: false, error: "Không tìm thấy người chơi." };
    }
    if (turnId !== undefined && turnId !== player.currentTurnId) {
      return { ok: false, error: "Câu hỏi đã chuyển lượt." };
    }

    const now = this.now();
    this.cleanExpiredEffects(player, now);
    this.cleanExpiredTeamStates(now);

    const qId = player.deck[player.deckCursor];
    const q = this.getQuestionById(qId);
    const isCorrect = Number(selectedIndex) === q.correctIndex;

    player.stats.answered += 1;
    player.lastAnsweredAt = now;

    const teamState = this.teamStates.get(player.teamId) || this.createInitialTeamState();
    const team = this.teams.find((t) => t.id === player.teamId);

    let fuelEarned = 0;
    let energyEarned = 0;
    let comboTriggered = false;
    let justFinishedPersonal = false;
    const hasLockdown = player.activeTrap && player.activeTrap.type === "lockdown";

    if (isCorrect) {
      player.stats.correct += 1;
      player.streak += 1;
      if (player.streak > player.bestStreak) {
        player.bestStreak = player.streak;
      }

      const baseFuel = BASE_FUEL_BY_ROLE[player.roleId] || 20;
      const streakBonus = player.streak >= 2 ? 4 * Math.min(player.streak - 1, 4) : 0;
      const convoyMult = this.getTeamSpeedMultiplier(teamState, player.roleId, now);
      const trapMult = hasLockdown ? 0.5 : 1;

      fuelEarned = Math.max(5, Math.round((baseFuel + streakBonus) * convoyMult * trapMult));
      player.fuel += fuelEarned;

      // Cơ chế xăng theo vai trò
      if (player.roleId === "driver") {
        teamState.gas = Math.max(0, teamState.gas - 8);
      } else if (player.roleId === "supply") {
        teamState.gas = Math.min(100, teamState.gas + 6);
      }

      // Đặc công tích Pin nhanh hơn
      if (player.roleId === "saboteur") {
        energyEarned = player.streak >= 2 ? 2 : 1;
      } else {
        energyEarned = player.streak > 0 && player.streak % 3 === 0 ? 2 : 1;
      }
      player.energy = Math.min(MAX_ENERGY, player.energy + energyEarned);

      // Kiểm tra Combo Đồng Lòng (3 thành viên khác nhau đúng trong 10s)
      teamState.recentCorrects = teamState.recentCorrects.filter((ev) => now - ev.at <= COMBO_WINDOW_MS);
      teamState.recentCorrects.push({ playerId: player.id, at: now });
      const distinctContributors = new Set(teamState.recentCorrects.map((ev) => ev.playerId));
      if (distinctContributors.size >= 3 && now - teamState.lastComboAt > COMBO_WINDOW_MS) {
        comboTriggered = true;
        teamState.lastComboAt = now;
        teamState.recentCorrects = [];
        teamState.bonusFuel += 60;
        this.pushFeed({
          kind: "supply",
          iconKey: "fire",
          text: `ĐỒNG LÒNG! 3 thành viên ${team?.shortName || ""} phối hợp cực mượt (+60 NL phe)!`,
          teamId: team?.id,
          teamColor: team?.color
        });
      }

      // Ghi nhận cán đích cá nhân để xếp Top 5 người về đích sớm nhất
      if (player.finishedAt === null && player.fuel >= PLAYER_FINISH_FUEL) {
        player.finishedAt = now;
        player.finishElapsedMs = Math.max(1000, now - (this.startedAt || now));
        justFinishedPersonal = true;
        this.pushFeed({
          kind: "system",
          iconKey: "trophy",
          text: `${player.name} (${team?.shortName || ""}) vừa cán đích cá nhân lúc ${formatElapsedMmSs(
            player.finishElapsedMs
          )}!`,
          teamId: team?.id,
          teamColor: team?.color
        });
      }
    } else {
      player.streak = 0;
    }

    this.advancePlayerQuestion(player);
    this.recalculateTeams();

    return {
      ok: true,
      isCorrect,
      correctIndex: q.correctIndex,
      correctText: q.options[q.correctIndex],
      fuelEarned,
      energyEarned,
      comboTriggered,
      justFinishedPersonal,
      streak: player.streak,
      totalFuel: player.fuel,
      energy: player.energy,
      lockdownHalved: isCorrect && hasLockdown,
      nextQuestion: this.getCurrentQuestionForPlayer(playerId)
    };
  }

  useSkill({ senderId, skillId, targetId = null }) {
    if (this.phase !== "playing") {
      return { ok: false, error: "Chỉ dùng kỹ năng khi trận đấu đang chạy." };
    }
    const skill = SKILLS[skillId];
    if (!skill) {
      return { ok: false, error: "Kỹ năng không hợp lệ." };
    }
    const sender = this.players.get(senderId);
    if (!sender) {
      return { ok: false, error: "Không tìm thấy người chơi." };
    }

    const role = ROLES[sender.roleId];
    if (role && !role.skills.includes(skillId)) {
      return { ok: false, error: `Kỹ năng này dành riêng cho vai khác, không phải ${role.name}.` };
    }

    const now = this.now();
    this.cleanExpiredEffects(sender, now);
    this.cleanExpiredTeamStates(now);

    if (sender.energy < skill.cost) {
      return { ok: false, error: `Cần ${skill.cost} Pin (hiện có ${sender.energy}).` };
    }

    const senderTeam = this.teams.find((t) => t.id === sender.teamId);
    const senderTeamState = this.teamStates.get(sender.teamId) || this.createInitialTeamState();

    // --- KỸ NĂNG TÁC ĐỘNG LÊN CHÍNH ĐOÀN XE PHE MÌNH ---
    if (skill.type === "self_team") {
      if (skillId === "boost") {
        if (senderTeamState.gas < 15) {
          return { ok: false, error: "Bình xăng dưới 15%! Kêu Hậu Cần bơm xăng trước khi Đạp Ga!" };
        }
        sender.energy -= skill.cost;
        senderTeamState.gas = Math.max(0, senderTeamState.gas - 15);
        senderTeamState.bonusFuel += 70;
        senderTeamState.boostUntil = now + 12_000;
        sender.stats.suppliesGiven += 1;
        this.recalculateTeams();
        this.pushFeed({
          kind: "supply",
          iconKey: "truck",
          text: `${sender.name} Đạp Ga Bứt Tốc cho ${senderTeam?.shortName || ""} (+70 NL & x1.35 tốc độ)!`,
          teamId: senderTeam?.id,
          teamColor: senderTeam?.color
        });
        return {
          ok: true,
          skillId,
          senderEnergy: sender.energy,
          message: "Đã kích hoạt Đạp Ga Bứt Tốc (+70 NL phe & x1.35 tốc độ 12s)!"
        };
      }

      if (skillId === "refuel") {
        sender.energy -= skill.cost;
        senderTeamState.gas = Math.min(100, senderTeamState.gas + 38);
        senderTeamState.bonusFuel += 20;
        sender.stats.suppliesGiven += 1;
        this.recalculateTeams();
        this.pushFeed({
          kind: "supply",
          iconKey: "supply",
          text: `${sender.name} bơm +38% Xăng cho ${senderTeam?.shortName || ""} (Bình: ${senderTeamState.gas}%)!`,
          teamId: senderTeam?.id,
          teamColor: senderTeam?.color
        });
        return {
          ok: true,
          skillId,
          senderEnergy: sender.energy,
          message: `Đã bơm đầy bình xăng lên ${senderTeamState.gas}% (+20 NL phe)!`
        };
      }

      if (skillId === "repair") {
        sender.energy -= skill.cost;
        const wasBroken = senderTeamState.brokenUntil > now;
        senderTeamState.brokenUntil = 0;
        senderTeamState.convoyShieldUntil = now + 15_000;
        senderTeamState.bonusFuel += 25;
        sender.stats.suppliesGiven += 1;
        this.recalculateTeams();
        this.pushFeed({
          kind: "shield",
          iconKey: "shield",
          text: wasBroken
            ? `${sender.name} SỬA XE TỨC THÌ & bọc Khiên Xe 15s cho ${senderTeam?.shortName || ""}!`
            : `${sender.name} bảo dưỡng + bọc Khiên Xe 15s cho ${senderTeam?.shortName || ""}!`,
          teamId: senderTeam?.id,
          teamColor: senderTeam?.color
        });
        return {
          ok: true,
          skillId,
          senderEnergy: sender.energy,
          message: wasBroken ? "Đã sửa xe thành công & bọc Khiên Xe 15s!" : "Đã bọc Khiên Xe 15s & +25 NL phe!"
        };
      }

      if (skillId === "team_surge") {
        sender.energy -= skill.cost;
        senderTeamState.surgeUntil = now + skill.durationMs;
        sender.stats.suppliesGiven += 1;
        this.recalculateTeams();
        this.pushFeed({
          kind: "supply",
          iconKey: "radio",
          text: `${sender.name} phát Hiệu Lệnh Đồng Lòng: ${senderTeam?.shortName || ""} nhận x1.4 điểm trong 12s!`,
          teamId: senderTeam?.id,
          teamColor: senderTeam?.color
        });
        return {
          ok: true,
          skillId,
          senderEnergy: sender.energy,
          message: "Đã phát Hiệu Lệnh x1.4 điểm cho toàn phe trong 12s!"
        };
      }
    }

    // --- KỸ NĂNG PHÁ HOẠI ĐOÀN XE PHE ĐỊCH (enemy_team) ---
    if (skill.type === "enemy_team") {
      // targetId có thể là teamId hoặc playerId thuộc phe địch
      let targetTeam = this.teams.find((t) => t.id === targetId);
      if (!targetTeam && targetId) {
        const p = this.players.get(targetId);
        if (p) targetTeam = this.teams.find((t) => t.id === p.teamId);
      }
      if (!targetTeam || targetTeam.id === sender.teamId) {
        return { ok: false, error: "Hãy chọn 1 phe đối thủ để phá xe!" };
      }
      const targetTeamState = this.teamStates.get(targetTeam.id);
      if (targetTeamState.brokenUntil > now) {
        return { ok: false, error: `Xe của ${targetTeam.shortName} đang hỏng rồi!` };
      }

      sender.energy -= skill.cost;
      sender.stats.trapsThrown += 1;

      if (targetTeamState.convoyShieldUntil > now) {
        targetTeamState.convoyShieldUntil = 0;
        this.recalculateTeams();
        this.pushFeed({
          kind: "shield",
          iconKey: "shield",
          text: `Khiên Xe của ${targetTeam.shortName} đã chặn đứng đòn phá xe từ ${sender.name}!`,
          teamId: targetTeam.id,
          teamColor: targetTeam.color
        });
        return {
          ok: true,
          skillId,
          blockedByShield: true,
          senderEnergy: sender.energy,
          targetTeamName: targetTeam.shortName,
          message: `Khiên Xe của ${targetTeam.shortName} đã đỡ đòn (và bị vỡ khiên)!`
        };
      }

      targetTeamState.brokenUntil = now + skill.durationMs;
      this.recalculateTeams();
      this.pushFeed({
        kind: "trap",
        iconKey: "bolt",
        text: `${sender.name} RẢI ĐINH làm kẹt xe ${targetTeam.shortName} trong 12s!`,
        teamId: targetTeam.id,
        teamColor: senderTeam?.color
      });

      const targetNotifications = [];
      for (const p of this.players.values()) {
        if (p.teamId === targetTeam.id && p.socketId) {
          targetNotifications.push({
            targetId: p.id,
            notification: {
              kind: "trap",
              title: "Xe đội bị kẹt!",
              message:
                p.roleId === "engineer"
                  ? `${sender.name} vừa rải đinh chặn xe đội bạn! Bấm Sửa Xe ngay!`
                  : `${sender.name} vừa rải đinh chặn xe đội bạn (-50% tốc độ) — gọi Kỹ Sư sửa ngay!`
            }
          });
        }
      }

      return {
        ok: true,
        skillId,
        senderEnergy: sender.energy,
        targetTeamName: targetTeam.shortName,
        batchNotifications: targetNotifications,
        message: `Đã rải đinh chặn xe ${targetTeam.shortName} trong 12s!`
      };
    }

    // --- KỸ NĂNG CÁ NHÂN LÊN ĐỒNG ĐỘI / ĐỐI THỦ ---
    const target = this.players.get(targetId);
    if (!target) {
      return { ok: false, error: "Không tìm thấy người chơi mục tiêu." };
    }
    if (sender.id === target.id) {
      return { ok: false, error: "Hãy chọn đồng đội hoặc đối thủ khác nhé!" };
    }
    this.cleanExpiredEffects(target, now);
    const targetTeam = this.teams.find((t) => t.id === target.teamId);

    if (skill.type === "ally") {
      if (sender.teamId !== target.teamId) {
        return { ok: false, error: "Kỹ năng này chỉ dùng cho đồng đội cùng phe!" };
      }

      sender.energy -= skill.cost;
      sender.stats.suppliesGiven += 1;

      if (skillId === "rally") {
        target.energy = Math.min(MAX_ENERGY, target.energy + 1);
        target.fuel += 15;
        this.recalculateTeams();
        this.pushFeed({
          kind: "supply",
          iconKey: "bolt",
          text: `${sender.name} tiếp +1 Pin & +15 NL cho ${target.name}`,
          teamId: senderTeam?.id,
          teamColor: senderTeam?.color
        });
        return {
          ok: true,
          skillId,
          senderEnergy: sender.energy,
          targetId: target.id,
          targetName: target.name,
          targetNotification: {
            kind: "supply",
            title: "Nhận tiếp Pin!",
            message: `${sender.name} vừa gửi +1 Pin & +15 NL cho bạn!`
          }
        };
      }

      if (skillId === "charge") {
        target.energy = Math.min(MAX_ENERGY, target.energy + 2);
        target.fuel += 15;
        this.recalculateTeams();
        this.pushFeed({
          kind: "supply",
          iconKey: "bolt",
          text: `${sender.name} nạp +2 Pin cho ${target.name} (${senderTeam?.shortName || ""})!`,
          teamId: senderTeam?.id,
          teamColor: senderTeam?.color
        });
        return {
          ok: true,
          skillId,
          senderEnergy: sender.energy,
          targetId: target.id,
          targetName: target.name,
          targetNotification: {
            kind: "supply",
            title: "Nạp đầy Pin!",
            message: `${sender.name} (Hậu Cần) vừa nạp +2 Pin & +15 NL cho bạn!`
          }
        };
      }

      if (skillId === "hint5050") {
        const q = this.getQuestionById(target.deck[target.deckCursor]);
        const wrongIndices = [0, 1, 2, 3].filter((idx) => idx !== q.correctIndex);
        target.eliminatedIndices = shuffleArray(wrongIndices).slice(0, 2);
        this.pushFeed({
          kind: "supply",
          iconKey: "scope",
          text: `${sender.name} soi 50/50 gạch bỏ 2 đáp án sai giúp ${target.name}!`,
          teamId: senderTeam?.id,
          teamColor: senderTeam?.color
        });
        return {
          ok: true,
          skillId,
          senderEnergy: sender.energy,
          targetId: target.id,
          targetName: target.name,
          targetNotification: {
            kind: "supply",
            title: "Đồng đội soi 50/50!",
            message: `${sender.name} (Truyền Tin) vừa loại bỏ 2 đáp án sai cho bạn!`
          }
        };
      }

      if (skillId === "rescue") {
        target.fuel += 20;
        const rescuedFromTrap = Boolean(target.activeTrap);
        target.activeTrap = null;
        target.immuneUntil = 0;
        target.shieldUntil = now + SHIELD_DURATION_MS;
        this.recalculateTeams();
        this.pushFeed({
          kind: "supply",
          iconKey: "shield",
          text: rescuedFromTrap
            ? `${sender.name} GIẢI BẪY & bọc Khiên cho ${target.name} (${senderTeam?.shortName || ""})!`
            : `${sender.name} tiếp +20 NL & bọc Khiên cho ${target.name}`,
          teamId: senderTeam?.id,
          teamColor: senderTeam?.color
        });
        return {
          ok: true,
          skillId,
          rescuedFromTrap,
          senderEnergy: sender.energy,
          targetId: target.id,
          targetName: target.name,
          targetNotification: {
            kind: "supply",
            title: rescuedFromTrap ? "Kỹ Sư đã giải bẫy!" : "Nhận Khiên bảo vệ!",
            message: `${sender.name} đã xóa bẫy, tặng +20 NL & Khiên 20s!`
          }
        };
      }

      // shield_ally hoặc aid
      const bonus = skillId === "aid" ? 30 : 15;
      const shieldMs = skillId === "shield_ally" ? 25_000 : 15_000;
      target.fuel += bonus;
      target.shieldUntil = now + shieldMs;
      this.recalculateTeams();
      this.pushFeed({
        kind: "supply",
        iconKey: "shield",
        text: `${sender.name} tiếp tế +${bonus} NL & Khiên cho ${target.name}`,
        teamId: senderTeam?.id,
        teamColor: senderTeam?.color
      });
      return {
        ok: true,
        skillId,
        senderEnergy: sender.energy,
        targetId: target.id,
        targetName: target.name,
        targetNotification: {
          kind: "supply",
          title: "Nhận Tiếp Tế & Khiên!",
          message: `${sender.name} vừa tặng bạn +${bonus} NL & Khiên bảo vệ!`
        }
      };
    }

    // --- TẤN CÔNG CÁ NHÂN ĐỐI THỦ ---
    if (sender.teamId === target.teamId) {
      return { ok: false, error: "Không thể thả bẫy đồng đội cùng phe!" };
    }
    if (target.activeTrap && target.activeTrap.until > now) {
      return { ok: false, error: `${target.name} đang dính bẫy rồi, hãy chọn đối thủ khác!` };
    }
    if (target.immuneUntil && target.immuneUntil > now) {
      return { ok: false, error: `${target.name} đang trong thời gian hồi miễn nhiễm sau bẫy!` };
    }

    sender.energy -= skill.cost;
    sender.stats.trapsThrown += 1;

    if (target.shieldUntil && target.shieldUntil > now) {
      target.shieldUntil = 0;
      this.pushFeed({
        kind: "shield",
        iconKey: "shield",
        text: `Khiên của ${target.name} (${targetTeam?.shortName || ""}) đã chặn đứng ${skill.name} từ ${sender.name}`,
        teamId: targetTeam?.id,
        teamColor: targetTeam?.color
      });
      return {
        ok: true,
        skillId,
        blockedByShield: true,
        senderEnergy: sender.energy,
        targetId: target.id,
        targetName: target.name,
        targetNotification: {
          kind: "shield",
          title: "Khiên đã chặn đòn!",
          message: `Bạn vừa chặn đứng ${skill.name} do ${sender.name} ném tới!`
        }
      };
    }

    const until = now + skill.durationMs;
    target.activeTrap = {
      type: skillId,
      name: skill.name,
      fromPlayerId: sender.id,
      fromName: sender.name,
      until
    };
    target.immuneUntil = until + TRAP_COOLDOWN_MS;

    this.pushFeed({
      kind: "trap",
      iconKey: skillId,
      text: `${sender.name} (${senderTeam?.shortName || ""}) tung ${skill.name} vào ${target.name} (${targetTeam?.shortName || ""})`,
      teamId: targetTeam?.id,
      teamColor: senderTeam?.color
    });

    return {
      ok: true,
      skillId,
      blockedByShield: false,
      senderEnergy: sender.energy,
      targetId: target.id,
      targetName: target.name,
      targetTrap: target.activeTrap,
      targetNotification: {
        kind: "trap",
        title: `Dính ${skill.name}!`,
        message: `${sender.name} vừa tấn công bạn — gọi Kỹ Sư giải bẫy ngay!`
      }
    };
  }

  pushFeed(item) {
    this.feed.unshift({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      timestamp: this.now(),
      ...item
    });
    if (this.feed.length > 20) {
      this.feed.length = 20;
    }
  }

  recalculateTeams() {
    this.ensureTeamStates();
    const now = this.now();
    const memberMap = new Map(this.teams.map((t) => [t.id, []]));
    for (const p of this.players.values()) {
      if (memberMap.has(p.teamId)) {
        memberMap.get(p.teamId).push(p);
      }
    }

    for (const team of this.teams) {
      const members = memberMap.get(team.id) || [];
      const st = this.teamStates.get(team.id) || this.createInitialTeamState();
      const memberFuelSum = members.reduce((sum, m) => sum + m.fuel, 0);
      const rawFuel = memberFuelSum + st.bonusFuel;
      const count = members.length;
      const normalizedFuel = count > 0 ? Math.round((rawFuel / count) * 4.5) : 0;
      const progress = Math.min(100, Math.round((normalizedFuel / TARGET_NORMALIZED_FUEL) * 100));

      if (this.phase === "playing" && progress >= 100 && st.finishedAt === null) {
        st.finishedAt = now;
        st.finishElapsedMs = Math.max(1000, now - (this.startedAt || now));
        this.pushFeed({
          kind: "system",
          iconKey: "trophy",
          text: `${team.name} ĐÃ CÁN ĐÍCH BẾN TRE lúc ${formatElapsedMmSs(st.finishElapsedMs)}!`,
          teamId: team.id,
          teamColor: team.color
        });
      }

      team.memberIds = members.map((m) => m.id);
      team.memberCount = count;
      team.missingRequiredRoles = this.getMissingRequiredRoles(team.id);
      team.hasAllRequiredRoles = count === 0 ? true : team.missingRequiredRoles.length === 0;
      team.rawFuel = rawFuel;
      team.normalizedFuel = normalizedFuel;
      team.progress = progress;
      team.gas = st.gas;
      team.isBroken = st.brokenUntil > now;
      team.hasConvoyShield = st.convoyShieldUntil > now;
      team.isBoosted = st.boostUntil > now || st.surgeUntil > now || st.gas >= 75;
      team.finishedAt = st.finishedAt;
      team.finishElapsedMs = st.finishElapsedMs;
    }

    // Nếu tất cả các đội đang tham gia đều đã về đích 100% -> tự động kết thúc ván
    if (this.phase === "playing") {
      const activeTeams = this.teams.filter((t) => t.memberCount > 0);
      if (activeTeams.length > 0 && activeTeams.every((t) => t.finishedAt !== null)) {
        this.finishGame("all_finished");
      }
    }
  }

  getRankedTeams() {
    const activeTeams =
      this.phase === "lobby"
        ? this.teams
        : this.teams.filter((t) => t.memberCount > 0).length >= 2
        ? this.teams.filter((t) => t.memberCount > 0)
        : this.teams;

    return [...activeTeams].sort((a, b) => {
      // Phe đã về đích 100% xếp theo thời gian cán đích sớm nhất
      if (a.finishedAt !== null && b.finishedAt !== null) {
        return a.finishElapsedMs - b.finishElapsedMs;
      }
      if (a.finishedAt !== null) return -1;
      if (b.finishedAt !== null) return 1;
      if (b.normalizedFuel !== a.normalizedFuel) return b.normalizedFuel - a.normalizedFuel;
      return b.rawFuel - a.rawFuel;
    });
  }

  /**
   * Trả về Top 5 người chơi về đích sớm nhất (ai chạm mốc cá nhân sớm nhất xếp trên).
   */
  getTopFinishers(limit = 5) {
    const list = Array.from(this.players.values()).map((p) => {
      const team = this.teams.find((t) => t.id === p.teamId);
      const role = ROLES[p.roleId] || ROLES.driver;
      return {
        id: p.id,
        name: p.name,
        teamShortName: team?.shortName || "",
        teamColor: team?.color || "#94a3b8",
        roleId: role.id,
        roleName: role.name,
        roleIconKey: role.iconKey,
        fuel: p.fuel,
        personalProgress: Math.min(100, Math.round((p.fuel / PLAYER_FINISH_FUEL) * 100)),
        finished: p.finishedAt !== null,
        finishElapsedMs: p.finishElapsedMs
      };
    });

    return list
      .sort((a, b) => {
        if (a.finished && b.finished) return a.finishElapsedMs - b.finishElapsedMs;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.fuel - a.fuel;
      })
      .slice(0, limit);
  }

  tick() {
    const now = this.now();
    let changed = false;
    const notifications = [];

    this.cleanExpiredTeamStates(now);
    for (const player of this.players.values()) {
      const hadTrap = Boolean(player.activeTrap);
      this.cleanExpiredEffects(player, now);
      if (hadTrap && !player.activeTrap) {
        changed = true;
      }
    }

    if (this.phase === "playing") {
      if (this.getRemainingMs() <= 0) {
        this.finishGame("timeout");
        changed = true;
      } else {
        for (const player of this.players.values()) {
          if (!player.isBot) continue;
          if (now >= player.nextBotActionAt) {
            player.nextBotActionAt = now + 4500 + Math.floor(Math.random() * 3200);
            const q = this.getQuestionById(player.deck[player.deckCursor]);
            const isSmart = Math.random() < 0.72;
            const picked = isSmart
              ? q.correctIndex
              : (q.correctIndex + 1 + Math.floor(Math.random() * 3)) % 4;
            this.submitAnswer({
              playerId: player.id,
              turnId: player.currentTurnId,
              selectedIndex: picked
            });
            changed = true;

            // Bot tự phối hợp đúng theo vai trò của nó
            this.tryBotRoleSkill(player, now, notifications);
          }
        }
      }
    }

    return { changed, notifications };
  }

  tryBotRoleSkill(bot, now, notifications) {
    if (bot.energy < 2 || Math.random() > 0.45) return;
    const role = ROLES[bot.roleId];
    if (!role) return;
    const teamState = this.teamStates.get(bot.teamId);

    if (bot.roleId === "supply" && teamState && teamState.gas < 60) {
      this.useSkill({ senderId: bot.id, skillId: "refuel" });
      return;
    }
    if (bot.roleId === "engineer") {
      if (teamState && teamState.brokenUntil > now) {
        this.useSkill({ senderId: bot.id, skillId: "repair" });
        return;
      }
      const trappedMate = Array.from(this.players.values()).find(
        (m) => m.id !== bot.id && m.teamId === bot.teamId && m.activeTrap
      );
      if (trappedMate) {
        const res = this.useSkill({ senderId: bot.id, skillId: "rescue", targetId: trappedMate.id });
        if (res.ok && res.targetNotification) notifications.push(res);
        return;
      }
    }
    if (bot.roleId === "driver" && bot.energy >= 3 && teamState && teamState.gas >= 30) {
      this.useSkill({ senderId: bot.id, skillId: "boost" });
      return;
    }
    if (bot.roleId === "comms") {
      const mate = Array.from(this.players.values()).find(
        (m) => m.id !== bot.id && m.teamId === bot.teamId && (!m.eliminatedIndices || m.eliminatedIndices.length === 0)
      );
      if (mate) {
        const res = this.useSkill({ senderId: bot.id, skillId: "hint5050", targetId: mate.id });
        if (res.ok && res.targetNotification) notifications.push(res);
        return;
      }
    }
    if (bot.roleId === "saboteur" && bot.energy >= 3) {
      const enemyTeam = this.getRankedTeams().find((t) => t.id !== bot.teamId && !t.isBroken);
      if (enemyTeam && Math.random() < 0.5) {
        const res = this.useSkill({ senderId: bot.id, skillId: "sabotage_convoy", targetId: enemyTeam.id });
        if (res.ok && res.batchNotifications) {
          for (const item of res.batchNotifications) {
            notifications.push({ targetId: item.targetId, targetNotification: item.notification });
          }
        }
        return;
      }
      const enemyPlayer = Array.from(this.players.values()).find(
        (o) => o.teamId !== bot.teamId && !o.activeTrap && (!o.immuneUntil || o.immuneUntil <= now)
      );
      if (enemyPlayer) {
        const res = this.useSkill({
          senderId: bot.id,
          skillId: Math.random() < 0.5 ? "fog" : "scramble",
          targetId: enemyPlayer.id
        });
        if (res.ok && res.targetNotification) notifications.push(res);
      }
    }
  }

  getLobbyPreview() {
    return {
      phase: this.phase,
      teamConfig: this.teamConfig,
      roles: ROLES,
      roleOrder: ROLE_ORDER,
      requiredRoles: REQUIRED_ROLES,
      optionalRoles: OPTIONAL_ROLES,
      teams: this.teams.map((t) => ({
        id: t.id,
        name: t.name,
        shortName: t.shortName,
        color: t.color,
        iconKey: t.iconKey,
        memberCount: this.getTeamMemberCount(t.id)
      }))
    };
  }

  getHostSnapshot() {
    const now = this.now();
    this.cleanExpiredTeamStates(now);
    const playersList = Array.from(this.players.values()).map((p) => {
      this.cleanExpiredEffects(p, now);
      const team = this.teams.find((t) => t.id === p.teamId);
      const role = ROLES[p.roleId] || ROLES.driver;
      return {
        id: p.id,
        name: p.name,
        isBot: p.isBot,
        connected: p.connected,
        teamId: p.teamId,
        teamColor: team?.color || "#94a3b8",
        teamShortName: team?.shortName || "",
        roleId: role.id,
        roleName: role.name,
        roleColor: role.color,
        roleIconKey: role.iconKey,
        fuel: p.fuel,
        energy: p.energy,
        streak: p.streak,
        finished: p.finishedAt !== null,
        finishElapsedMs: p.finishElapsedMs,
        hasShield: p.shieldUntil > now,
        activeTrap: p.activeTrap,
        stats: p.stats
      };
    });

    return {
      phase: this.phase,
      durationSec: this.durationSec,
      remainingMs: this.getRemainingMs(),
      isFinalSurge: this.isFinalSurge(),
      serverNow: now,
      teamConfig: this.teamConfig,
      roles: ROLES,
      requiredRoles: REQUIRED_ROLES,
      teams: this.teams,
      rankedTeams: this.getRankedTeams(),
      players: playersList,
      topFinishers: this.getTopFinishers(5),
      feed: this.feed,
      targetFuel: TARGET_NORMALIZED_FUEL
    };
  }

  getPlayerSnapshot(playerId) {
    const player = this.players.get(playerId);
    if (!player) return null;
    const now = this.now();
    this.cleanExpiredEffects(player, now);
    this.cleanExpiredTeamStates(now);

    const team = this.teams.find((t) => t.id === player.teamId);
    const teamState = this.teamStates.get(player.teamId) || this.createInitialTeamState();
    const role = ROLES[player.roleId] || ROLES.driver;
    const rankedTeams = this.getRankedTeams();
    const teamRank = rankedTeams.findIndex((t) => t.id === player.teamId) + 1;

    const peers = Array.from(this.players.values())
      .filter((p) => p.id !== player.id)
      .map((p) => {
        this.cleanExpiredEffects(p, now);
        const pTeam = this.teams.find((t) => t.id === p.teamId);
        const pRole = ROLES[p.roleId] || ROLES.driver;
        return {
          id: p.id,
          name: p.name,
          teamId: p.teamId,
          teamShortName: pTeam?.shortName || "",
          teamColor: pTeam?.color || "#94a3b8",
          roleId: pRole.id,
          roleName: pRole.name,
          roleIconKey: pRole.iconKey,
          roleColor: pRole.color,
          isTeammate: p.teamId === player.teamId,
          fuel: p.fuel,
          energy: p.energy,
          hasShield: p.shieldUntil > now,
          trappedType: p.activeTrap && p.activeTrap.until > now ? p.activeTrap.type : null,
          isImmune: p.immuneUntil > now
        };
      })
      .sort((a, b) => b.fuel - a.fuel);

    const enemyTeams = rankedTeams
      .filter((t) => t.id !== player.teamId && t.memberCount > 0)
      .map((t) => ({
        id: t.id,
        name: t.name,
        shortName: t.shortName,
        color: t.color,
        iconKey: t.iconKey,
        progress: t.progress,
        isBroken: t.isBroken,
        hasConvoyShield: t.hasConvoyShield
      }));

    return {
      phase: this.phase,
      remainingMs: this.getRemainingMs(),
      isFinalSurge: this.isFinalSurge(),
      serverNow: now,
      teamConfig: this.teamConfig,
      roles: ROLES,
      roleOrder: ROLE_ORDER,
      requiredRoles: REQUIRED_ROLES,
      optionalRoles: OPTIONAL_ROLES,
      availableTeams: this.teams.map((t) => ({
        id: t.id,
        name: t.name,
        shortName: t.shortName,
        color: t.color,
        iconKey: t.iconKey,
        memberCount: this.getTeamMemberCount(t.id)
      })),
      me: {
        id: player.id,
        name: player.name,
        teamId: player.teamId,
        teamName: team?.name || "",
        teamShortName: team?.shortName || "",
        teamColor: team?.color || "#f59e0b",
        teamIconKey: team?.iconKey || "truck",
        teamProgress: team?.progress || 0,
        teamGas: teamState.gas,
        teamBroken: teamState.brokenUntil > now,
        teamConvoyShield: teamState.convoyShieldUntil > now,
        teamBoosted: teamState.boostUntil > now || teamState.surgeUntil > now || teamState.gas >= 75,
        teamRank: teamRank > 0 ? teamRank : 1,
        totalTeams: rankedTeams.length,
        roleId: role.id,
        roleName: role.name,
        roleBadge: role.badge,
        roleColor: role.color,
        roleIconKey: role.iconKey,
        roleSummary: role.summary,
        roleTip: role.tip,
        roleSkills: role.skills,
        fuel: player.fuel,
        personalProgress: Math.min(100, Math.round((player.fuel / PLAYER_FINISH_FUEL) * 100)),
        finished: player.finishedAt !== null,
        finishElapsedMs: player.finishElapsedMs,
        energy: player.energy,
        maxEnergy: MAX_ENERGY,
        streak: player.streak,
        shieldUntil: player.shieldUntil > now ? player.shieldUntil : 0,
        activeTrap: player.activeTrap,
        stats: player.stats
      },
      skills: SKILLS,
      peers,
      enemyTeams,
      question: this.phase === "playing" ? this.getCurrentQuestionForPlayer(player.id) : null,
      rankedTeams: this.phase === "finished" ? rankedTeams : undefined,
      topFinishers: this.phase === "finished" ? this.getTopFinishers(5) : undefined
    };
  }
}

module.exports = {
  GameManager,
  ROLES,
  ROLE_ORDER,
  REQUIRED_ROLES,
  OPTIONAL_ROLES,
  SKILLS,
  DEFAULT_DURATION_SEC,
  TARGET_NORMALIZED_FUEL,
  PLAYER_FINISH_FUEL,
  MAX_ENERGY
};
