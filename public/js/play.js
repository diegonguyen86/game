(function () {
  const socket = io();
  const LETTERS = ["A", "B", "C", "D"];

  const STORAGE_ID = "vnr_player_id";
  const STORAGE_NAME = "vnr_player_name";

  const state = {
    playerId: localStorage.getItem(STORAGE_ID) || null,
    name: localStorage.getItem(STORAGE_NAME) || "",
    selectedTeamId: null,
    lobbyPreview: null,
    snapshot: null,
    currentQuestion: null,
    isSubmittingAnswer: false,
    feedbackTimeout: null,
    scrambleTimer: null,
    scrambleKey: null,
    optionOrder: [0, 1, 2, 3],
    selectedSkillId: null,
    clockAnchorAt: Date.now(),
    clockBaseRemainingMs: 300000,
    fogActiveUntil: 0
  };

  // Elements
  const viewJoin = document.getElementById("view-join");
  const viewLobby = document.getElementById("view-lobby");
  const viewPlay = document.getElementById("view-play");
  const viewFinish = document.getElementById("view-finish");
  const skillDock = document.getElementById("skill-dock");

  const nameInput = document.getElementById("player-name-input");
  const joinBtn = document.getElementById("join-btn");
  const joinError = document.getElementById("join-error");
  const joinTeamSection = document.getElementById("join-team-section");
  const joinTeamGrid = document.getElementById("join-team-grid");
  const joinLimitHint = document.getElementById("join-limit-hint");
  const joinAutoNotice = document.getElementById("join-auto-notice");
  const joinRolesPreview = document.getElementById("join-roles-preview");

  const lobbyGreeting = document.getElementById("lobby-greeting");
  const lobbyTeamBanner = document.getElementById("lobby-team-banner");
  const lobbyTeamName = document.getElementById("lobby-team-name");
  const lobbyTeamCap = document.getElementById("lobby-team-cap");
  const lobbyTeamIcon = document.getElementById("lobby-team-icon");
  const lobbyRoleGrid = document.getElementById("lobby-role-grid");
  const lobbyRoleBrief = document.getElementById("lobby-role-brief");
  const lobbyTeammateCount = document.getElementById("lobby-teammate-count");
  const lobbyTeammates = document.getElementById("lobby-teammates");
  const btnOpenSwitchTeam = document.getElementById("btn-open-switch-team");
  const switchTeamModal = document.getElementById("switch-team-modal");
  const switchTeamGrid = document.getElementById("switch-team-grid");

  const hudTeamIcon = document.getElementById("hud-team-icon");
  const hudTeamName = document.getElementById("hud-team-name");
  const hudTeamRank = document.getElementById("hud-team-rank");
  const hudRolePill = document.getElementById("hud-role-pill");
  const hudRoutePct = document.getElementById("hud-route-pct");
  const hudRouteFill = document.getElementById("hud-route-fill");
  const hudGasPct = document.getElementById("hud-gas-pct");
  const hudGasFill = document.getElementById("hud-gas-fill");
  const hudConvoyStateRow = document.getElementById("hud-convoy-state-row");
  const hudFuel = document.getElementById("hud-fuel");
  const hudPersonalPct = document.getElementById("hud-personal-pct");
  const hudPersonalFill = document.getElementById("hud-personal-fill");
  const hudEnergy = document.getElementById("hud-energy");
  const energyCells = document.getElementById("energy-cells");
  const hudStreak = document.getElementById("hud-streak");
  const hudStreakIcon = document.getElementById("hud-streak-icon");
  const hudTeammates = document.getElementById("hud-teammates");
  const playClock = document.getElementById("play-clock");
  const statusStrip = document.getElementById("status-strip");
  const pausedBanner = document.getElementById("paused-banner");
  const questionBox = document.getElementById("question-box");
  const qProgress = document.getElementById("q-progress");
  const surgeBadge = document.getElementById("surge-badge");
  const qText = document.getElementById("q-text");
  const optionsGrid = document.getElementById("options-grid");
  const answerFeedback = document.getElementById("answer-feedback");

  const fogBanner = document.getElementById("fog-banner");
  const fogCanvas = document.getElementById("fog-canvas");

  const helpModal = document.getElementById("help-modal");
  const helpModalContent = document.getElementById("help-modal-content");
  const btnHelpIngame = document.getElementById("btn-help-ingame");

  const targetModal = document.getElementById("target-modal");
  const modalSkillTitle = document.getElementById("modal-skill-title");
  const modalSkillDesc = document.getElementById("modal-skill-desc");
  const quickTopTargetBtn = document.getElementById("quick-top-target-btn");
  const targetList = document.getElementById("target-list");
  const closeTargetModal = document.getElementById("close-target-modal");

  const toastContainer = document.getElementById("toast-container");

  hudStreakIcon.innerHTML = window.svgIcon("fire", { size: 14, color: "#d97706" });
  updateSoundButtons();

  function updateSoundButtons() {
    const icon = window.svgIcon(window.soundFX.muted ? "soundOff" : "soundOn", { size: 15 });
    const btnLobby = document.getElementById("btn-toggle-sound-lobby");
    const btnPlay = document.getElementById("btn-toggle-sound-play");
    if (btnLobby) btnLobby.innerHTML = `${icon} <span>${window.soundFX.muted ? "Tắt tiếng" : "Âm thanh"}</span>`;
    if (btnPlay) btnPlay.innerHTML = icon;
  }

  function toggleSound() {
    window.soundFX.toggleMute();
    updateSoundButtons();
  }

  document.getElementById("btn-toggle-sound-lobby")?.addEventListener("click", toggleSound);
  document.getElementById("btn-toggle-sound-play")?.addEventListener("click", toggleSound);

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function showToast({ kind = "info", title, message }) {
    const el = document.createElement("div");
    el.className = `toast ${kind}`;
    el.innerHTML = `<div class="toast-title">${escapeHtml(title)}</div><div class="toast-msg">${escapeHtml(message)}</div>`;
    toastContainer.appendChild(el);
    setTimeout(() => el.remove(), 3400);
  }

  function formatMs(ms) {
    const totalSec = Math.max(0, Math.ceil(ms / 1000));
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function formatElapsed(ms) {
    const sec = Math.max(1, Math.round((ms || 0) / 1000));
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }

  function showSection(sectionName) {
    viewJoin.classList.toggle("hidden", sectionName !== "join");
    viewLobby.classList.toggle("hidden", sectionName !== "lobby");
    viewPlay.classList.toggle("hidden", sectionName !== "play");
    viewFinish.classList.toggle("hidden", sectionName !== "finish");
    skillDock.classList.toggle("hidden", sectionName !== "play");
  }

  // --- Quick Help Modal In-Game ---
  btnHelpIngame.addEventListener("click", () => {
    const snap = state.snapshot;
    if (!snap) return;
    const me = snap.me;
    const skills = snap.skills || {};
    const skillRows = (me.roleSkills || [])
      .map((id) => {
        const s = skills[id];
        if (!s) return "";
        return `<div style="padding:7px 9px; border-radius:9px; background:var(--paper); border:1.5px solid rgba(30,27,24,0.18)"><strong>${escapeHtml(
          s.name
        )} (${s.cost} Pin):</strong> ${escapeHtml(s.description)}</div>`;
      })
      .join("");

    helpModalContent.innerHTML = `
      <div style="padding:9px 11px; border-radius:10px; background:#fef9c3; border:1.5px solid #1e1b18">
        <strong>Vai trò của bạn: ${escapeHtml(me.roleName)}</strong>
        <div style="margin-top:3px">${escapeHtml(me.roleSummary)}</div>
        <div style="margin-top:3px; color:#92400e"><strong>Mẹo:</strong> ${escapeHtml(me.roleTip)}</div>
      </div>
      <strong>Các kỹ năng bạn có ở thanh dưới:</strong>
      ${skillRows}
      <div style="padding:8px 10px; border-radius:9px; background:var(--paper)">
        <strong>Luật chung:</strong> Cạn xăng (&lt;15%) hoặc bị kẹt xe đều giảm 50% tốc độ đẩy đội. 3 bạn khác nhau cùng trả lời đúng trong 10s kích hoạt <strong>Đồng Lòng (+60 NL đội)</strong>!
      </div>
    `;
    helpModal.classList.remove("hidden");
  });

  document.getElementById("close-help-modal").addEventListener("click", () => helpModal.classList.add("hidden"));
  helpModal.addEventListener("click", (e) => {
    if (e.target === helpModal) helpModal.classList.add("hidden");
  });

  // --- Live Team & Role Preview on Join ---
  socket.on("lobby:preview", (preview) => {
    state.lobbyPreview = preview;
    renderJoinTeamPicker(preview);
    renderJoinRolesGuide(preview);
  });

  function renderJoinRolesGuide(preview) {
    if (!preview || !preview.roles || !preview.roleOrder) return;
    joinRolesPreview.innerHTML = preview.roleOrder
      .map((rId) => {
        const r = preview.roles[rId];
        const tagStyle = r.required
          ? "background:#dcfce7; color:#14532d; border-color:#166534"
          : "background:var(--paper-inset); color:var(--ink-muted)";
        return `
          <div class="role-mini-item" style="border-left-color:${r.color}">
            <span style="width:24px; height:24px; border-radius:7px; background:${r.color}; border:1.5px solid #1e1b18; display:grid; place-items:center; flex-shrink:0">
              ${window.svgIcon(r.iconKey, { size: 14, color: "#fff" })}
            </span>
            <div>
              <strong>${escapeHtml(r.name)}</strong>
              <span class="badge" style="font-size:0.68rem; padding:1px 7px; ${tagStyle}">${escapeHtml(r.badge)}</span>
              <div style="color:var(--ink-muted); margin-top:2px">${escapeHtml(r.summary)}</div>
            </div>
          </div>
        `;
      })
      .join("");
  }

  function renderJoinTeamPicker(preview) {
    if (!preview) return;
    const cfg = preview.teamConfig || { maxPerTeam: 5, joinMode: "choice" };
    const isChoice = cfg.joinMode === "choice" && preview.phase === "lobby";
    joinTeamSection.classList.toggle("hidden", !isChoice);
    joinAutoNotice.classList.toggle("hidden", isChoice);

    if (!isChoice) return;

    joinLimitHint.textContent = cfg.maxPerTeam > 0 ? `Tối đa ${cfg.maxPerTeam} người/đội` : "Không giới hạn sĩ số";
    const teams = preview.teams || [];

    const curTeam = teams.find((t) => t.id === state.selectedTeamId);
    const curFull = curTeam && cfg.maxPerTeam > 0 && curTeam.memberCount >= cfg.maxPerTeam;
    if (!curTeam || curFull) {
      const firstOpen = teams.find((t) => cfg.maxPerTeam === 0 || t.memberCount < cfg.maxPerTeam);
      state.selectedTeamId = firstOpen ? firstOpen.id : null;
    }

    joinTeamGrid.innerHTML = teams
      .map((t) => {
        const full = cfg.maxPerTeam > 0 && t.memberCount >= cfg.maxPerTeam;
        const selected = t.id === state.selectedTeamId;
        const pct = cfg.maxPerTeam > 0 ? Math.min(100, Math.round((t.memberCount / cfg.maxPerTeam) * 100)) : 50;
        const capText =
          cfg.maxPerTeam > 0
            ? full
              ? `Đủ ${t.memberCount}/${cfg.maxPerTeam}`
              : `${t.memberCount}/${cfg.maxPerTeam} người`
            : `${t.memberCount} người`;

        return `
          <button
            type="button"
            class="pick-team-card ${selected ? "selected" : ""}"
            data-pick-tid="${escapeHtml(t.id)}"
            ${full ? "disabled" : ""}
          >
            <div style="display:flex; align-items:center; gap:6px; font-weight:900; font-size:0.86rem">
              <span style="width:20px; height:20px; border-radius:6px; background:${t.color}; border:1.5px solid #1e1b18; display:grid; place-items:center">
                ${window.svgIcon(t.iconKey, { size: 12, color: "#fff" })}
              </span>
              <span>${escapeHtml(t.shortName)}</span>
            </div>
            <div class="seat-bar">
              <div class="seat-bar-fill" style="width:${pct}%; background:${t.color}"></div>
            </div>
            <div style="font-size:0.74rem; font-weight:700; color:${full ? "#b91c1c" : "var(--ink-muted)"}">${capText}</div>
          </button>
        `;
      })
      .join("");

    joinTeamGrid.querySelectorAll("[data-pick-tid]").forEach((btn) => {
      btn.addEventListener("click", () => {
        window.soundFX.ensureCtx();
        window.soundFX.playClick();
        state.selectedTeamId = btn.dataset.pickTid;
        renderJoinTeamPicker(state.lobbyPreview);
      });
    });
  }

  function joinGame(name, autoReconnect = false) {
    joinError.textContent = "";
    joinBtn.disabled = true;
    socket.emit(
      "player:join",
      { playerId: state.playerId, name, teamId: state.selectedTeamId },
      (res) => {
        joinBtn.disabled = false;
        if (!res || !res.ok) {
          if (autoReconnect) {
            localStorage.removeItem(STORAGE_ID);
            state.playerId = null;
            showSection("join");
            return;
          }
          joinError.textContent = res?.error || "Không thể tham gia phòng.";
          return;
        }
        state.playerId = res.playerId;
        state.name = res.state?.me?.name || name;
        localStorage.setItem(STORAGE_ID, state.playerId);
        localStorage.setItem(STORAGE_NAME, state.name);
        applySnapshot(res.state, { forceQuestion: true });
      }
    );
  }

  joinBtn.addEventListener("click", () => {
    window.soundFX.ensureCtx();
    window.soundFX.playClick();
    joinGame(nameInput.value);
  });

  nameInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      window.soundFX.ensureCtx();
      joinGame(nameInput.value);
    }
  });

  if (state.name) {
    nameInput.value = state.name;
  }
  if (state.playerId && state.name) {
    joinGame(state.name, true);
  }

  socket.on("connect", () => {
    if (state.playerId && state.name) {
      socket.emit("player:join", { playerId: state.playerId, name: state.name }, (res) => {
        if (res && res.ok) {
          applySnapshot(res.state, { forceQuestion: !state.currentQuestion });
        }
      });
    }
  });

  socket.on("player:state", (snap) => {
    if (!snap) return;
    applySnapshot(snap, { forceQuestion: !snap.keepCurrentQuestion });
  });

  socket.on("player:notification", (note) => {
    if (!note) return;
    showToast(note);
    if (note.kind === "supply" || note.kind === "shield") window.soundFX.playSupply();
    else if (note.kind === "trap") {
      window.soundFX.playTrap();
      if (navigator.vibrate) navigator.vibrate([120, 60, 120]);
    } else {
      window.soundFX.playNotify();
    }
  });

  socket.on("player:kicked", ({ reason }) => {
    localStorage.removeItem(STORAGE_ID);
    state.playerId = null;
    state.snapshot = null;
    state.currentQuestion = null;
    showSection("join");
    joinError.textContent = reason || "Bạn đã bị mời khỏi phòng.";
  });

  function applySnapshot(snap, { forceQuestion = false } = {}) {
    state.snapshot = snap;
    state.clockBaseRemainingMs = snap.remainingMs;
    state.clockAnchorAt = Date.now();

    if (snap.phase === "lobby") {
      stopScrambleLoop();
      hideFogOverlay();
      helpModal.classList.add("hidden");
      state.currentQuestion = null;
      renderLobby(snap);
      if (!switchTeamModal.classList.contains("hidden")) {
        renderSwitchTeamModal(snap);
      }
      showSection("lobby");
      return;
    }

    switchTeamModal.classList.add("hidden");

    if (snap.phase === "playing" || snap.phase === "paused") {
      showSection("play");
      renderPlayHud(snap);
      pausedBanner.classList.toggle("hidden", snap.phase !== "paused");
      questionBox.classList.toggle("hidden", snap.phase !== "playing");

      if (snap.phase === "playing" && snap.question) {
        if (
          forceQuestion ||
          !state.currentQuestion ||
          (state.currentQuestion.turnId !== snap.question.turnId && !state.isSubmittingAnswer)
        ) {
          setCurrentQuestion(snap.question);
        } else if (
          state.currentQuestion &&
          state.currentQuestion.turnId === snap.question.turnId &&
          (snap.question.eliminatedIndices || []).length > (state.currentQuestion.eliminatedIndices || []).length
        ) {
          state.currentQuestion.eliminatedIndices = snap.question.eliminatedIndices;
          renderOptions();
        }
      }
      syncTrapEffects(snap);
      if (!targetModal.classList.contains("hidden")) {
        renderTargetPickerList();
      }
      return;
    }

    if (snap.phase === "finished") {
      stopScrambleLoop();
      hideFogOverlay();
      targetModal.classList.add("hidden");
      helpModal.classList.add("hidden");
      renderFinish(snap);
      showSection("finish");
      window.soundFX.playVictory();
    }
  }

  function renderLobby(snap) {
    const me = snap.me;
    const cfg = snap.teamConfig || { maxPerTeam: 5, joinMode: "choice" };
    lobbyGreeting.textContent = `Thành viên ${me.name}`;
    lobbyTeamName.textContent = me.teamName;
    lobbyTeamIcon.innerHTML = `<span style="width:38px; height:38px; border-radius:10px; background:${me.teamColor}; border:2px solid #1e1b18; display:grid; place-items:center">${window.svgIcon(
      me.teamIconKey,
      { size: 22, color: "#fff" }
    )}</span>`;
    lobbyTeamBanner.style.borderLeft = `8px solid ${me.teamColor}`;
    btnOpenSwitchTeam.classList.toggle("hidden", cfg.joinMode !== "choice");

    const teammates = (snap.peers || []).filter((p) => p.isTeammate);
    const totalInTeam = 1 + teammates.length;
    lobbyTeamCap.textContent =
      cfg.maxPerTeam > 0 ? `${totalInTeam}/${cfg.maxPerTeam} thành viên` : `${totalInTeam} thành viên`;

    const roleOrder = snap.roleOrder || [];
    const requiredRoles = snap.requiredRoles || [];
    const roles = snap.roles || {};
    const otherHeldRoles = new Set(teammates.map((m) => m.roleId));
    const othersCoverAllRequired = requiredRoles.every((rId) => otherHeldRoles.has(rId));

    lobbyRoleGrid.innerHTML = roleOrder
      .map((rId) => {
        const r = roles[rId];
        const isMine = me.roleId === rId;
        const holder = teammates.find((m) => m.roleId === rId);
        const lockedByMate = Boolean(holder) && totalInTeam <= 5;
        const lockedOptional = !r.required && !isMine && !othersCoverAllRequired;
        const disabled = lockedByMate || lockedOptional;
        const badgeStyle = r.required
          ? "background:#dcfce7; color:#14532d; border-color:#166534"
          : "background:var(--paper-inset); color:var(--ink-muted)";

        let subText = "Còn trống — Chọn ngay";
        let subColor = "var(--ink-muted)";
        if (isMine) {
          subText = "Bạn đang giữ vai này";
          subColor = "#92400e";
        } else if (holder) {
          subText = `Đã có ${holder.name}`;
          subColor = "#b91c1c";
        } else if (lockedOptional) {
          subText = "Dành cho người 5 (cần đủ 4 vai bắt buộc trước)";
          subColor = "var(--ink-muted)";
        }

        return `
          <button
            type="button"
            class="role-pick-card ${isMine ? "selected" : ""}"
            data-pick-role="${escapeHtml(rId)}"
            ${disabled ? "disabled" : ""}
          >
            <div style="display:flex; align-items:center; justify-content:space-between; gap:4px">
              <span style="display:inline-flex; align-items:center; gap:5px; font-weight:900; font-size:0.86rem">
                <span style="width:20px; height:20px; border-radius:6px; background:${r.color}; border:1.5px solid #1e1b18; display:grid; place-items:center">
                  ${window.svgIcon(r.iconKey, { size: 12, color: "#fff" })}
                </span>
                <span>${escapeHtml(r.name)}</span>
              </span>
              <span class="badge" style="font-size:0.65rem; ${badgeStyle}">${escapeHtml(r.required ? "Bắt buộc" : "Tùy chọn")}</span>
            </div>
            <div style="font-size:0.74rem; font-weight:700; color:${subColor}">
              ${escapeHtml(subText)}
            </div>
          </button>
        `;
      })
      .join("");

    lobbyRoleGrid.querySelectorAll("[data-pick-role]").forEach((btn) => {
      btn.addEventListener("click", () => {
        window.soundFX.ensureCtx();
        window.soundFX.playClick();
        socket.emit("player:select-role", { roleId: btn.dataset.pickRole }, (res) => {
          if (res && !res.ok) {
            showToast({ kind: "trap", title: "Chưa đổi được vai", message: res.error });
          } else if (res?.state) {
            applySnapshot(res.state);
          }
        });
      });
    });

    const curRole = roles[me.roleId];
    if (curRole) {
      lobbyRoleBrief.style.borderLeft = `6px solid ${curRole.color}`;
      lobbyRoleBrief.innerHTML = `
        <strong>Nhiệm vụ của ${escapeHtml(curRole.name)} (${escapeHtml(curRole.badge)}):</strong>
        <div style="margin-top:2px">${escapeHtml(curRole.summary)}</div>
        <div style="margin-top:4px; color:#92400e"><strong>Mẹo phối hợp:</strong> ${escapeHtml(curRole.tip)}</div>
      `;
    }

    const mates = [
      { name: `${me.name} (Bạn)`, roleName: me.roleName, roleColor: me.roleColor, isMe: true },
      ...teammates.map((m) => ({
        name: m.name,
        roleName: m.roleName,
        roleColor: m.roleColor,
        isMe: false
      }))
    ];
    lobbyTeammateCount.textContent = mates.length;
    lobbyTeammates.innerHTML = mates
      .map(
        (m) =>
          `<span class="badge" style="border-left:5px solid ${m.roleColor}">${escapeHtml(m.name)} • <strong>${escapeHtml(
            m.roleName
          )}</strong></span>`
      )
      .join("");
  }

  btnOpenSwitchTeam.addEventListener("click", () => {
    if (!state.snapshot) return;
    renderSwitchTeamModal(state.snapshot);
    switchTeamModal.classList.remove("hidden");
  });

  document.getElementById("close-switch-modal").addEventListener("click", () => {
    switchTeamModal.classList.add("hidden");
  });

  function renderSwitchTeamModal(snap) {
    const cfg = snap.teamConfig || { maxPerTeam: 5 };
    const teams = snap.availableTeams || [];
    switchTeamGrid.innerHTML = teams
      .map((t) => {
        const isMine = t.id === snap.me.teamId;
        const full = !isMine && cfg.maxPerTeam > 0 && t.memberCount >= cfg.maxPerTeam;
        const capText = cfg.maxPerTeam > 0 ? `${t.memberCount}/${cfg.maxPerTeam} người` : `${t.memberCount} người`;
        return `
          <button
            type="button"
            class="pick-team-card ${isMine ? "selected" : ""}"
            data-switch-tid="${escapeHtml(t.id)}"
            ${isMine || full ? "disabled" : ""}
          >
            <div style="display:flex; align-items:center; gap:6px; font-weight:900; font-size:0.86rem">
              <span style="width:18px; height:18px; border-radius:5px; background:${t.color}; border:1.5px solid #1e1b18; display:grid; place-items:center">
                ${window.svgIcon(t.iconKey, { size: 11, color: "#fff" })}
              </span>
              <span>${escapeHtml(t.shortName)}</span>
            </div>
            <div style="font-size:0.75rem; font-weight:700; color:${full ? "#b91c1c" : "var(--ink-muted)"}">
              ${isMine ? "Đội hiện tại" : full ? `Đã đủ ${capText}` : capText}
            </div>
          </button>
        `;
      })
      .join("");

    switchTeamGrid.querySelectorAll("[data-switch-tid]").forEach((btn) => {
      btn.addEventListener("click", () => {
        socket.emit("player:switch-team", { teamId: btn.dataset.switchTid }, (res) => {
          if (res && !res.ok) {
            showToast({ kind: "trap", title: "Chưa đổi được đội", message: res.error });
          } else {
            switchTeamModal.classList.add("hidden");
            if (res?.state) applySnapshot(res.state);
          }
        });
      });
    });
  }

  function renderPlayHud(snap) {
    const me = snap.me;
    hudTeamIcon.innerHTML = `<span style="width:32px; height:32px; border-radius:9px; background:${me.teamColor}; border:2px solid #1e1b18; display:grid; place-items:center">${window.svgIcon(
      me.teamIconKey,
      { size: 17, color: "#fff" }
    )}</span>`;
    hudTeamName.textContent = me.teamShortName;
    hudTeamRank.textContent = `#${me.teamRank}/${me.totalTeams}`;
    hudRolePill.innerHTML = `<span style="display:inline-flex; align-items:center; gap:4px; padding:1px 7px; border-radius:6px; background:${me.roleColor}22; border:1px solid ${me.roleColor}">Vai: ${escapeHtml(
      me.roleName
    )} (${escapeHtml(me.roleBadge)})</span>`;

    hudRoutePct.textContent = `${me.teamProgress}%`;
    hudRouteFill.style.width = `${me.teamProgress}%`;
    hudRouteFill.style.background = me.teamColor;

    hudGasPct.textContent = `${me.teamGas}%`;
    hudGasFill.style.width = `${me.teamGas}%`;
    hudGasFill.style.background = me.teamGas < 20 ? "#dc2626" : me.teamGas >= 75 ? "#16a34a" : "#f59e0b";

    const convoyPills = [];
    if (me.teamBroken) {
      convoyPills.push(
        `<span class="badge" style="background:#fee2e2; color:#991b1b; border-color:#991b1b">XE ĐANG KẸT (-50% tốc độ) • Gọi Kỹ Sư!</span>`
      );
    } else if (me.teamGas < 15) {
      convoyPills.push(
        `<span class="badge" style="background:#fee2e2; color:#991b1b; border-color:#991b1b">CẠN XĂNG (-50% tốc độ) • Gọi Hậu Cần!</span>`
      );
    } else if (me.teamBoosted) {
      convoyPills.push(
        `<span class="badge" style="background:#dcfce7; color:#14532d; border-color:#166534">Đoàn xe đang tăng tốc!</span>`
      );
    }
    if (me.teamConvoyShield) {
      convoyPills.push(
        `<span class="badge" style="background:#dbeafe; color:#1e3a8a; border-color:#1d4ed8">Khiên Xe đang bật</span>`
      );
    }
    hudConvoyStateRow.innerHTML = convoyPills.join("");

    hudFuel.textContent = me.fuel;
    hudPersonalPct.textContent = me.finished ? `Cán đích (${formatElapsed(me.finishElapsedMs)})` : `${me.personalProgress}%`;
    hudPersonalFill.style.width = `${me.personalProgress}%`;

    hudStreak.textContent = me.streak;
    hudEnergy.textContent = `${me.energy}/${me.maxEnergy}`;

    let cellsHtml = "";
    for (let i = 1; i <= me.maxEnergy; i++) {
      cellsHtml += `<span class="energy-cell ${i <= me.energy ? "on" : ""}"></span>`;
    }
    energyCells.innerHTML = cellsHtml;

    const mates = (snap.peers || []).filter((p) => p.isTeammate);
    hudTeammates.innerHTML =
      mates.length > 0
        ? mates
            .map((m) => {
              const trapped = Boolean(m.trappedType);
              return `
                <div class="mate-row ${trapped ? "trapped" : ""}">
                  <span style="display:inline-flex; align-items:center; gap:5px">
                    <span style="width:16px; height:16px; border-radius:4px; background:${m.roleColor}; display:grid; place-items:center">
                      ${window.svgIcon(m.roleIconKey, { size: 10, color: "#fff" })}
                    </span>
                    <strong>${escapeHtml(m.name)}</strong>
                    <span style="color:var(--ink-muted)">(${escapeHtml(m.roleName)})</span>
                  </span>
                  <strong>${trapped ? "Dính bẫy!" : m.hasShield ? "Khiên" : `${m.fuel} NL`}</strong>
                </div>
              `;
            })
            .join("")
        : `<div style="font-size:0.78rem; color:var(--ink-muted)">Chưa có đồng đội nào khác.</div>`;

    surgeBadge.classList.toggle("hidden", !snap.isFinalSurge);
    playClock.classList.toggle("surge", snap.isFinalSurge);

    const badges = [];
    const remainingShieldSec = me.shieldUntil > snap.serverNow ? Math.ceil((me.shieldUntil - snap.serverNow) / 1000) : 0;
    if (remainingShieldSec > 0) {
      badges.push(
        `<span class="badge" style="background:#dbeafe; color:#1e3a8a; border-color:#1d4ed8">${window.svgIcon("shield", {
          size: 13,
          color: "#1d4ed8"
        })} Khiên cá nhân (${remainingShieldSec}s)</span>`
      );
    }

    const hasTrap = me.activeTrap && me.activeTrap.until > snap.serverNow;
    questionBox.classList.toggle("trapped-border", Boolean(hasTrap));
    if (hasTrap) {
      const trapLeft = Math.ceil((me.activeTrap.until - snap.serverNow) / 1000);
      badges.push(
        `<span class="badge" style="background:#fee2e2; color:#991b1b; border-color:#991b1b">${window.svgIcon(
          me.activeTrap.type,
          { size: 13, color: "#991b1b" }
        )} Dính ${escapeHtml(me.activeTrap.name)} (${trapLeft}s)</span>`
      );
    }
    statusStrip.innerHTML = badges.join("");

    const skills = snap.skills || {};
    const mySkillIds = me.roleSkills || [];
    skillDock.innerHTML = mySkillIds
      .map((sId) => {
        const s = skills[sId];
        if (!s) return "";
        const disabled = snap.phase !== "playing" || me.energy < s.cost;
        const iconColor = s.type === "enemy" || s.type === "enemy_team" ? "#dc2626" : "#15803d";
        return `
          <button class="skill-btn ${escapeHtml(s.type)}" data-skill="${escapeHtml(s.id)}" ${
          disabled ? "disabled" : ""
        }>
            ${window.svgIcon(s.iconKey, { size: 19, color: iconColor })}
            <span>${escapeHtml(s.shortLabel)}</span>
            <span class="skill-cost">${s.cost} Pin</span>
          </button>
        `;
      })
      .join("");

    skillDock.querySelectorAll(".skill-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const skillId = btn.dataset.skill;
        const s = state.snapshot?.skills?.[skillId];
        if (!s) return;
        window.soundFX.ensureCtx();
        window.soundFX.playClick();
        if (s.type === "self_team") {
          castSkill(skillId, null);
        } else {
          state.selectedSkillId = skillId;
          openTargetModal(skillId);
        }
      });
    });
  }

  function setCurrentQuestion(q) {
    state.currentQuestion = q;
    state.isSubmittingAnswer = false;
    state.optionOrder = [0, 1, 2, 3];
    answerFeedback.classList.add("hidden");
    qProgress.textContent = `Vòng ${q.roundNumber} • Câu ${q.questionNumber}/${q.totalInDeck}`;
    qText.textContent = q.question;
    renderOptions();
  }

  function renderOptions() {
    const q = state.currentQuestion;
    if (!q) return;
    const eliminated = new Set(q.eliminatedIndices || []);
    optionsGrid.innerHTML = "";
    state.optionOrder.forEach((optIdx, visualPos) => {
      const isEliminated = eliminated.has(optIdx);
      const btn = document.createElement("button");
      btn.className = `option-btn opt-${visualPos} ${isEliminated ? "eliminated" : ""}`;
      btn.dataset.index = String(optIdx);
      if (isEliminated) btn.disabled = true;
      btn.innerHTML = `<span class="opt-letter">${LETTERS[visualPos]}</span><span>${escapeHtml(
        q.options[optIdx]
      )}</span>`;
      btn.addEventListener("click", () => handleSelectAnswer(optIdx, btn));
      optionsGrid.appendChild(btn);
    });
  }

  function handleSelectAnswer(selectedIndex, clickedBtn) {
    if (state.isSubmittingAnswer || !state.currentQuestion || !state.snapshot) return;
    if (state.snapshot.phase !== "playing") return;

    state.isSubmittingAnswer = true;
    const trap = state.snapshot.me?.activeTrap;
    const hasLockdown = trap && trap.type === "lockdown" && trap.until > Date.now();

    const buttons = optionsGrid.querySelectorAll(".option-btn");
    buttons.forEach((b) => (b.disabled = true));
    clickedBtn.style.background = "#fef9c3";

    const sendNow = () => {
      const turnId = state.currentQuestion.turnId;
      socket.emit("player:answer", { turnId, selectedIndex }, (res) => {
        if (!res || !res.ok) {
          state.isSubmittingAnswer = false;
          buttons.forEach((b) => (b.disabled = false));
          return;
        }
        if (res.state) {
          state.snapshot = res.state;
          renderPlayHud(res.state);
        }

        optionsGrid.querySelectorAll(".option-btn").forEach((btn) => {
          const idx = Number(btn.dataset.index);
          if (idx === res.correctIndex) btn.classList.add("correct");
          else if (idx === selectedIndex && !res.isCorrect) btn.classList.add("wrong");
        });

        answerFeedback.classList.remove("hidden", "ok", "err");
        if (res.isCorrect) {
          window.soundFX.playCorrect();
          answerFeedback.classList.add("ok");
          answerFeedback.textContent = `Chính xác! +${res.fuelEarned} NL${
            res.energyEarned ? ` (+${res.energyEarned} Pin)` : ""
          }${res.comboTriggered ? " • ĐỒNG LÒNG +60 NL ĐỘI!" : ""}${
            res.justFinishedPersonal ? " • BẠN ĐÃ CÁN ĐÍCH CÁ NHÂN!" : ""
          }`;
        } else {
          window.soundFX.playWrong();
          answerFeedback.classList.add("err");
          answerFeedback.textContent = `Chưa đúng! Đáp án đúng: ${res.correctText}`;
        }

        clearTimeout(state.feedbackTimeout);
        state.feedbackTimeout = setTimeout(() => {
          if (res.nextQuestion) {
            setCurrentQuestion(res.nextQuestion);
          } else {
            state.isSubmittingAnswer = false;
          }
        }, res.isCorrect ? 720 : 1400);
      });
    };

    if (hasLockdown) {
      answerFeedback.classList.remove("hidden", "ok", "err");
      answerFeedback.classList.add("err");
      answerFeedback.textContent = "Đang bị Khóa nhịp (trễ 1s)…";
      setTimeout(sendNow, 950);
    } else {
      sendNow();
    }
  }

  // --- Trap Effects ---
  function syncTrapEffects(snap) {
    const trap = snap.me?.activeTrap;
    const isActive = trap && trap.until > snap.serverNow;
    if (!isActive || snap.phase !== "playing") {
      hideFogOverlay();
      stopScrambleLoop();
      return;
    }
    if (trap.type === "fog") {
      stopScrambleLoop();
      if (state.fogActiveUntil !== trap.until) {
        state.fogActiveUntil = trap.until;
        showFogOverlay();
      }
    } else if (trap.type === "scramble") {
      hideFogOverlay();
      startScrambleLoop(trap.until);
    } else {
      hideFogOverlay();
      stopScrambleLoop();
    }
  }

  function showFogOverlay() {
    fogCanvas.classList.remove("hidden");
    fogBanner.classList.remove("hidden");
    const rect = questionBox.getBoundingClientRect();
    fogCanvas.width = Math.max(280, Math.round(rect.width));
    fogCanvas.height = Math.max(240, Math.round(rect.height));
    const ctx = fogCanvas.getContext("2d");
    ctx.globalCompositeOperation = "source-over";
    const grad = ctx.createLinearGradient(0, 0, fogCanvas.width, fogCanvas.height);
    grad.addColorStop(0, "rgba(226, 232, 240, 0.96)");
    grad.addColorStop(1, "rgba(148, 163, 184, 0.97)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, fogCanvas.width, fogCanvas.height);
  }

  function hideFogOverlay() {
    state.fogActiveUntil = 0;
    fogCanvas.classList.add("hidden");
    fogBanner.classList.add("hidden");
  }

  let isWiping = false;
  function wipeAt(clientX, clientY) {
    if (fogCanvas.classList.contains("hidden")) return;
    const rect = fogCanvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * fogCanvas.width;
    const y = ((clientY - rect.top) / rect.height) * fogCanvas.height;
    const ctx = fogCanvas.getContext("2d");
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    ctx.arc(x, y, 28, 0, Math.PI * 2);
    ctx.fill();
  }

  fogCanvas.addEventListener("pointerdown", (e) => {
    isWiping = true;
    fogCanvas.setPointerCapture?.(e.pointerId);
    wipeAt(e.clientX, e.clientY);
  });
  fogCanvas.addEventListener("pointermove", (e) => {
    if (isWiping) wipeAt(e.clientX, e.clientY);
  });
  fogCanvas.addEventListener("pointerup", () => (isWiping = false));
  fogCanvas.addEventListener("pointercancel", () => (isWiping = false));

  function startScrambleLoop(untilKey) {
    if (state.scrambleKey === untilKey) return;
    stopScrambleLoop();
    state.scrambleKey = untilKey;
    state.scrambleTimer = setInterval(() => {
      if (state.isSubmittingAnswer) return;
      const arr = [0, 1, 2, 3];
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      state.optionOrder = arr;
      renderOptions();
    }, 1500);
  }

  function stopScrambleLoop() {
    if (state.scrambleTimer) {
      clearInterval(state.scrambleTimer);
      state.scrambleTimer = null;
    }
    state.scrambleKey = null;
  }

  // --- Skill Target Picker ---
  closeTargetModal.addEventListener("click", () => targetModal.classList.add("hidden"));
  targetModal.addEventListener("click", (e) => {
    if (e.target === targetModal) targetModal.classList.add("hidden");
  });

  function openTargetModal(skillId) {
    const skill = state.snapshot.skills[skillId];
    modalSkillTitle.textContent = `${skill.name} (${skill.cost} Pin)`;
    modalSkillDesc.textContent = skill.description;
    renderTargetPickerList();
    targetModal.classList.remove("hidden");
  }

  function renderTargetPickerList() {
    if (!state.snapshot || !state.selectedSkillId) return;
    const skill = state.snapshot.skills[state.selectedSkillId];

    if (skill.type === "enemy_team") {
      const enemies = state.snapshot.enemyTeams || [];
      const topTarget = enemies.find((t) => !t.isBroken);
      quickTopTargetBtn.classList.toggle("hidden", !topTarget);
      if (topTarget) {
        quickTopTargetBtn.textContent = `Chặn ngay đội dẫn đầu: ${topTarget.shortName} (${topTarget.progress}%)`;
        quickTopTargetBtn.onclick = () => castSkill(skill.id, topTarget.id);
      }

      targetList.innerHTML = enemies
        .map(
          (t) => `
          <button class="target-item" data-target-id="${escapeHtml(t.id)}" ${t.isBroken ? "disabled" : ""}>
            <div style="display:flex; align-items:center; gap:8px">
              <span style="width:22px; height:22px; border-radius:6px; background:${t.color}; border:1.5px solid #1e1b18; display:grid; place-items:center">
                ${window.svgIcon(t.iconKey, { size: 13, color: "#fff" })}
              </span>
              <strong>${escapeHtml(t.name)}</strong>
            </div>
            <span class="badge">${t.isBroken ? "Đang kẹt" : t.hasConvoyShield ? `Có Khiên • ${t.progress}%` : `${t.progress}%`}</span>
          </button>
        `
        )
        .join("");

      targetList.querySelectorAll(".target-item").forEach((item) => {
        item.addEventListener("click", () => castSkill(skill.id, item.dataset.targetId));
      });
      return;
    }

    const peers = state.snapshot.peers || [];
    const list =
      skill.type === "ally"
        ? peers
            .filter((p) => p.isTeammate)
            .sort((a, b) => Number(Boolean(b.trappedType)) - Number(Boolean(a.trappedType)) || a.fuel - b.fuel)
        : peers.filter((p) => !p.isTeammate);

    if (skill.type === "enemy") {
      const topAvailable = list.find((p) => !p.trappedType && !p.isImmune);
      quickTopTargetBtn.classList.toggle("hidden", !topAvailable);
      if (topAvailable) {
        quickTopTargetBtn.textContent = `Nhắm nhanh Top 1: ${topAvailable.name} (${topAvailable.fuel} NL)`;
        quickTopTargetBtn.onclick = () => castSkill(skill.id, topAvailable.id);
      }
    } else if (skill.id === "rescue") {
      const trappedMate = list.find((p) => Boolean(p.trappedType));
      quickTopTargetBtn.classList.toggle("hidden", !trappedMate);
      if (trappedMate) {
        quickTopTargetBtn.textContent = `Gỡ bẫy ngay cho: ${trappedMate.name}`;
        quickTopTargetBtn.onclick = () => castSkill(skill.id, trappedMate.id);
      }
    } else if (skill.id === "hint5050") {
      const driver = list.find((p) => p.roleId === "driver") || list[0];
      quickTopTargetBtn.classList.toggle("hidden", !driver);
      if (driver) {
        quickTopTargetBtn.textContent = `Soi 50/50 cho ${driver.name} (${driver.roleName})`;
        quickTopTargetBtn.onclick = () => castSkill(skill.id, driver.id);
      }
    } else {
      quickTopTargetBtn.classList.add("hidden");
    }

    if (list.length === 0) {
      targetList.innerHTML = `<div style="color:var(--ink-muted); text-align:center; padding:12px">Chưa có mục tiêu phù hợp.</div>`;
      return;
    }

    targetList.innerHTML = list
      .map((p) => {
        const disabled = skill.type === "enemy" && (Boolean(p.trappedType) || p.isImmune);
        let statusTag = `${p.fuel} NL`;
        if (skill.type === "ally" && p.trappedType) statusTag = `Cần cứu ngay!`;
        else if (p.trappedType) statusTag = `Đang dính bẫy`;
        else if (p.isImmune) statusTag = `Miễn nhiễm tạm`;
        else if (p.hasShield) statusTag = `Có khiên • ${p.fuel} NL`;

        return `
          <button class="target-item" data-target-id="${escapeHtml(p.id)}" ${disabled ? "disabled" : ""}>
            <div>
              <strong>${escapeHtml(p.name)}</strong>
              <div style="font-size:0.76rem; color:var(--ink-muted)">${escapeHtml(p.roleName)} • ${escapeHtml(
          p.teamShortName
        )}</div>
            </div>
            <span class="badge">${statusTag}</span>
          </button>
        `;
      })
      .join("");

    targetList.querySelectorAll(".target-item").forEach((item) => {
      item.addEventListener("click", () => castSkill(skill.id, item.dataset.targetId));
    });
  }

  function castSkill(skillId, targetId) {
    socket.emit("player:use-skill", { skillId, targetId }, (res) => {
      targetModal.classList.add("hidden");
      if (!res || !res.ok) {
        showToast({ kind: "trap", title: "Chưa dùng được", message: res?.error || "Thử lại nhé!" });
        return;
      }
      if (res.state) {
        state.snapshot = res.state;
        renderPlayHud(res.state);
      }
      const skill = state.snapshot?.skills?.[skillId];
      if (skill?.type === "enemy" || skill?.type === "enemy_team") {
        if (res.blockedByShield) {
          showToast({ kind: "shield", title: "Bị Khiên chặn!", message: res.message || `Khiên của ${res.targetName} đã đỡ đòn!` });
        } else {
          window.soundFX.playTrap();
          showToast({
            kind: "supply",
            title: "Cản bước thành công!",
            message: res.message || `Đã tung ${skill.name} vào ${res.targetName}!`
          });
        }
      } else {
        window.soundFX.playSupply();
        showToast({
          kind: "supply",
          title: "Hỗ trợ thành công!",
          message: res.message || `Đã hỗ trợ đồng đội ${res.targetName || ""}!`
        });
      }
    });
  }

  function renderFinish(snap) {
    const me = snap.me;
    const teams = snap.rankedTeams || [];
    const winner = teams[0];
    document.getElementById("finish-headline").textContent =
      winner && winner.id === me.teamId
        ? `Đội bạn vô địch (${me.teamShortName})!`
        : `${me.teamShortName} hạng #${me.teamRank}`;

    document.getElementById("stat-fuel").textContent = me.fuel;
    document.getElementById("stat-correct").textContent = `${me.stats.correct}/${me.stats.answered}`;
    document.getElementById("stat-supplies").textContent = me.stats.suppliesGiven;
    document.getElementById("stat-traps").textContent = me.stats.trapsThrown;

    const top5 = snap.topFinishers || [];
    document.getElementById("finish-top5").innerHTML = top5
      .map(
        (p, i) => `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 10px; border-radius:10px; background:var(--paper); border:1.5px solid #1e1b18; border-left:6px solid ${
          p.teamColor
        }">
          <span>
            <strong>#${i + 1}</strong> ${escapeHtml(p.name)}
            <span style="font-size:0.78rem; color:var(--ink-muted)">(${escapeHtml(p.roleName)} • ${escapeHtml(
          p.teamShortName
        )})</span>
          </span>
          <strong>${p.finished ? `Về đích ${formatElapsed(p.finishElapsedMs)}` : `${p.personalProgress}%`}</strong>
        </div>
      `
      )
      .join("");

    document.getElementById("finish-teams").innerHTML = teams
      .map(
        (t, i) => `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:8px 10px; border-radius:10px; background:var(--paper); border:1.5px solid #1e1b18; border-left:6px solid ${
          t.color
        }">
          <span style="display:inline-flex; align-items:center; gap:6px">
            <strong>#${i + 1}</strong>
            <span style="width:18px; height:18px; border-radius:5px; background:${t.color}; border:1px solid #1e1b18; display:grid; place-items:center">
              ${window.svgIcon(t.iconKey, { size: 11, color: "#fff" })}
            </span>
            <span>${escapeHtml(t.name)}</span>
          </span>
          <strong>${t.finishedAt ? `Đích ${formatElapsed(t.finishElapsedMs)}` : `${t.normalizedFuel} NL (${t.progress}%)`}</strong>
        </div>
      `
      )
      .join("");
  }

  setInterval(() => {
    if (!state.snapshot) return;
    const elapsed = state.snapshot.phase === "playing" ? Date.now() - state.clockAnchorAt : 0;
    const currentMs = Math.max(0, state.clockBaseRemainingMs - elapsed);
    playClock.textContent = formatMs(currentMs);
  }, 250);

  // Chặn nhẹ phím mở DevTools (F12, Ctrl+Shift+I/J/C, Ctrl+U) & chuột phải trên trang người chơi
  function warnNoDevTools() {
    showToast({
      kind: "trap",
      title: "Không mở DevTools!",
      message: "Vui lòng giữ màn hình chơi bình thường (đáp án cũng được giữ ở server)."
    });
  }

  document.addEventListener("contextmenu", (e) => {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
    e.preventDefault();
  });

  document.addEventListener("keydown", (e) => {
    const key = String(e.key || "").toUpperCase();
    const isF12 = key === "F12" || e.keyCode === 123;
    const isWinDevTools = e.ctrlKey && e.shiftKey && ["I", "J", "C", "K"].includes(key);
    const isMacDevTools = e.metaKey && e.altKey && ["I", "J", "C", "U"].includes(key);
    const isViewSource = (e.ctrlKey || e.metaKey) && key === "U";
    if (isF12 || isWinDevTools || isMacDevTools || isViewSource) {
      e.preventDefault();
      e.stopPropagation();
      warnNoDevTools();
    }
  });
})();
