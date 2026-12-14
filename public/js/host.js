(function () {
  const socket = io();
  const PIN_STORAGE_KEY = "vnr_host_pin";

  const urlParams = new URLSearchParams(window.location.search);
  const queryPin = urlParams.get("pin") || "";
  if (queryPin && window.history?.replaceState) {
    // Xóa ?pin=... khỏi thanh địa chỉ ngay lập tức để không lộ lên máy chiếu
    window.history.replaceState({}, "", window.location.pathname);
  }

  const state = {
    pin: queryPin || sessionStorage.getItem(PIN_STORAGE_KEY) || "",
    authed: false,
    snapshot: null,
    clockAnchorAt: Date.now(),
    clockBaseRemainingMs: 300000,
    renamingTeamId: null,
    lastPhase: null,
    confettiRunning: false
  };

  // Elements
  const authModal = document.getElementById("auth-modal");
  const pinInput = document.getElementById("pin-input");
  const pinSubmit = document.getElementById("pin-submit");
  const pinError = document.getElementById("pin-error");
  const hostApp = document.getElementById("host-app");
  const confettiCanvas = document.getElementById("confetti-canvas");

  const hostClock = document.getElementById("host-clock");
  const hostLobby = document.getElementById("host-lobby");
  const hostRace = document.getElementById("host-race");
  const hostFinish = document.getElementById("host-finish");

  const btnPause = document.getElementById("btn-pause");
  const btnResume = document.getElementById("btn-resume");
  const btnFinishEarly = document.getElementById("btn-finish-early");
  const btnResetLobby = document.getElementById("btn-reset-lobby");
  const btnHostSound = document.getElementById("btn-host-sound");
  const btnHostBgm = document.getElementById("btn-host-bgm");

  const qrImg = document.getElementById("qr-img");
  const joinUrlInput = document.getElementById("join-url-input");
  const lanUrlChips = document.getElementById("lan-url-chips");

  const stepperTeamCount = document.getElementById("stepper-team-count");
  const btnTeamMinus = document.getElementById("btn-team-minus");
  const btnTeamPlus = document.getElementById("btn-team-plus");
  const settingMaxPerTeam = document.getElementById("setting-max-per-team");
  const settingJoinMode = document.getElementById("setting-join-mode");
  const settingDuration = document.getElementById("setting-duration");

  const playerManageModal = document.getElementById("player-manage-modal");
  const renameTeamModal = document.getElementById("rename-team-modal");
  const renameTeamInput = document.getElementById("rename-team-input");
  const finishEarlyModal = document.getElementById("finish-early-modal");

  document.getElementById("brand-icon-slot").innerHTML = window.svgIcon("flag", { size: 20, color: "#fff" });
  updateSoundButtonLabels();

  function updateSoundButtonLabels() {
    const icon = window.svgIcon(window.soundFX.muted ? "soundOff" : "soundOn", { size: 15 });
    btnHostSound.innerHTML = `${icon} <span>${window.soundFX.muted ? "Tắt tiếng" : "Âm thanh"}</span>`;
    btnHostBgm.textContent = window.soundFX.bgmMuted ? "Nhạc nền: Tắt" : "Nhạc nền: Bật";
  }

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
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

  function authenticate(pin) {
    pinError.textContent = "";
    socket.emit("host:auth", { pin }, (res) => {
      if (!res || !res.ok) {
        authModal.classList.remove("hidden");
        hostApp.classList.add("hidden");
        pinError.textContent = res?.error || "Mã PIN không đúng.";
        return;
      }
      state.pin = pin;
      state.authed = true;
      sessionStorage.setItem(PIN_STORAGE_KEY, pin);
      authModal.classList.add("hidden");
      hostApp.classList.remove("hidden");
      initJoinUrlAndQr();
      applyHostState(res.state);
    });
  }

  pinSubmit.addEventListener("click", () => {
    window.soundFX.ensureCtx();
    authenticate(pinInput.value);
  });
  pinInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter") {
      window.soundFX.ensureCtx();
      authenticate(pinInput.value);
    }
  });

  if (state.pin) {
    pinInput.value = state.pin;
    authenticate(state.pin);
  }

  socket.on("connect", () => {
    if (state.authed && state.pin) {
      authenticate(state.pin);
    }
  });

  socket.on("host:state", (snap) => {
    if (!snap || !state.authed) return;
    applyHostState(snap);
  });

  async function initJoinUrlAndQr() {
    const defaultJoinUrl = `${window.location.origin}/`;
    if (!joinUrlInput.value) {
      joinUrlInput.value = defaultJoinUrl;
    }
    updateQr(joinUrlInput.value);

    try {
      const resp = await fetch(`/api/network-info?pin=${encodeURIComponent(state.pin)}`);
      if (!resp.ok) return;
      const data = await resp.json();
      const urls = [defaultJoinUrl];
      (data.lanIps || []).forEach((ip) => {
        const lanUrl = `${window.location.protocol}//${ip}:${data.port}/`;
        if (!urls.includes(lanUrl)) urls.push(lanUrl);
      });
      lanUrlChips.innerHTML = urls
        .map(
          (u) =>
            `<button class="btn btn-ghost btn-sm lan-pill" data-url="${escapeHtml(u)}">${escapeHtml(
              u.replace(/^https?:\/\//, "")
            )}</button>`
        )
        .join("");
      lanUrlChips.querySelectorAll(".lan-pill").forEach((btn) => {
        btn.addEventListener("click", () => {
          joinUrlInput.value = btn.dataset.url;
          updateQr(btn.dataset.url);
        });
      });
    } catch {
      // ignore
    }
  }

  let qrDebounce = null;
  joinUrlInput.addEventListener("input", () => {
    clearTimeout(qrDebounce);
    qrDebounce = setTimeout(() => updateQr(joinUrlInput.value.trim()), 250);
  });

  async function updateQr(url) {
    if (!url) return;
    try {
      const resp = await fetch(`/api/qr?url=${encodeURIComponent(url)}`);
      if (!resp.ok) return;
      const data = await resp.json();
      if (data.dataUrl) qrImg.src = data.dataUrl;
    } catch {
      // ignore
    }
  }

  document.getElementById("btn-copy-url").addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(joinUrlInput.value);
      const btn = document.getElementById("btn-copy-url");
      btn.textContent = "Đã copy!";
      setTimeout(() => (btn.textContent = "Copy"), 1400);
    } catch {
      // ignore
    }
  });

  btnHostSound.addEventListener("click", () => {
    window.soundFX.toggleMute();
    if (!window.soundFX.muted && state.snapshot?.phase === "playing") {
      window.soundFX.startBgm();
    }
    updateSoundButtonLabels();
  });

  btnHostBgm.addEventListener("click", () => {
    window.soundFX.bgmMuted = !window.soundFX.bgmMuted;
    if (window.soundFX.bgmMuted) {
      window.soundFX.pauseBgm();
    } else if (state.snapshot?.phase === "playing") {
      window.soundFX.startBgm();
    }
    updateSoundButtonLabels();
  });

  function emitSettings(patch) {
    socket.emit("host:settings", patch);
  }

  btnTeamMinus.addEventListener("click", () => {
    const cur = state.snapshot?.teamConfig?.teamCount || 6;
    if (cur > 2) emitSettings({ teamCount: cur - 1 });
  });

  btnTeamPlus.addEventListener("click", () => {
    const cur = state.snapshot?.teamConfig?.teamCount || 6;
    if (cur < 10) emitSettings({ teamCount: cur + 1 });
  });

  settingMaxPerTeam.addEventListener("change", () => {
    emitSettings({ maxPerTeam: Number(settingMaxPerTeam.value) });
  });

  settingJoinMode.addEventListener("change", () => {
    emitSettings({ joinMode: settingJoinMode.value });
  });

  settingDuration.addEventListener("change", () => {
    emitSettings({ durationSec: Number(settingDuration.value) });
  });

  document.getElementById("btn-rebalance").addEventListener("click", () => {
    socket.emit("host:rebalance", { autoFitCount: false });
  });

  document.getElementById("btn-start-game").addEventListener("click", () => {
    window.soundFX.ensureCtx();
    window.soundFX.playClick();
    socket.emit("host:start", {}, (res) => {
      if (res && !res.ok) alert(res.error);
      else window.soundFX.startBgm();
    });
  });

  btnPause.addEventListener("click", () => {
    window.soundFX.pauseBgm();
    socket.emit("host:pause");
  });
  btnResume.addEventListener("click", () => {
    window.soundFX.startBgm();
    socket.emit("host:resume");
  });
  btnFinishEarly.addEventListener("click", () => {
    finishEarlyModal.classList.remove("hidden");
  });
  document.getElementById("cancel-finish-early").addEventListener("click", () => {
    finishEarlyModal.classList.add("hidden");
  });
  document.getElementById("confirm-finish-early").addEventListener("click", () => {
    finishEarlyModal.classList.add("hidden");
    socket.emit("host:finish");
  });
  btnResetLobby.addEventListener("click", () => {
    window.soundFX.stopBgm();
    confettiCanvas.classList.add("hidden");
    socket.emit("host:reset");
  });

  function launchConfetti() {
    if (state.confettiRunning) return;
    state.confettiRunning = true;
    confettiCanvas.classList.remove("hidden");
    confettiCanvas.width = window.innerWidth;
    confettiCanvas.height = window.innerHeight;
    const ctx = confettiCanvas.getContext("2d");
    const colors = ["#fbbf24", "#ef4444", "#0ea5e9", "#22c55e", "#a855f7", "#ffffff"];
    const pieces = Array.from({ length: 110 }, () => ({
      x: Math.random() * confettiCanvas.width,
      y: -20 - Math.random() * 260,
      w: 7 + Math.random() * 6,
      h: 9 + Math.random() * 6,
      vy: 2.5 + Math.random() * 3.5,
      vx: -1.5 + Math.random() * 3,
      rot: Math.random() * Math.PI * 2,
      vr: -0.08 + Math.random() * 0.16,
      color: colors[Math.floor(Math.random() * colors.length)]
    }));

    let frames = 0;
    function step() {
      ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
      for (const p of pieces) {
        p.x += p.vx;
        p.y += p.vy;
        p.rot += p.vr;
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
        ctx.restore();
      }
      frames++;
      if (frames < 210 && state.snapshot?.phase === "finished") {
        requestAnimationFrame(step);
      } else {
        confettiCanvas.classList.add("hidden");
        state.confettiRunning = false;
      }
    }
    requestAnimationFrame(step);
  }

  function applyHostState(snap) {
    state.snapshot = snap;
    state.clockBaseRemainingMs = snap.remainingMs;
    state.clockAnchorAt = Date.now();

    if (snap.phase === "playing") {
      window.soundFX.startBgm();
    } else if (snap.phase === "paused" || snap.phase === "lobby") {
      window.soundFX.pauseBgm();
    }

    if (state.lastPhase !== "finished" && snap.phase === "finished") {
      window.soundFX.playVictory();
      launchConfetti();
    }
    state.lastPhase = snap.phase;

    hostLobby.classList.toggle("hidden", snap.phase !== "lobby");
    hostRace.classList.toggle("hidden", snap.phase !== "playing" && snap.phase !== "paused");
    hostFinish.classList.toggle("hidden", snap.phase !== "finished");

    btnPause.classList.toggle("hidden", snap.phase !== "playing");
    btnResume.classList.toggle("hidden", snap.phase !== "paused");
    btnFinishEarly.classList.toggle("hidden", snap.phase !== "playing" && snap.phase !== "paused");
    btnResetLobby.classList.toggle("hidden", snap.phase === "lobby");

    hostClock.classList.toggle("surge", snap.isFinalSurge);

    if (snap.phase === "lobby") {
      finishEarlyModal.classList.add("hidden");
      renderLobby(snap);
    } else if (snap.phase === "playing" || snap.phase === "paused") {
      renderRace(snap);
    } else if (snap.phase === "finished") {
      finishEarlyModal.classList.add("hidden");
      renderFinish(snap);
    }
  }

  function renderLobby(snap) {
    const cfg = snap.teamConfig;
    stepperTeamCount.textContent = `${cfg.teamCount} đội`;
    btnTeamMinus.disabled = cfg.teamCount <= 2;
    btnTeamPlus.disabled = cfg.teamCount >= 10;
    settingMaxPerTeam.value = String(cfg.maxPerTeam);
    settingJoinMode.value = cfg.joinMode;
    settingDuration.value = String(snap.durationSec);

    const maxCapacity = cfg.maxPerTeam > 0 ? cfg.teamCount * cfg.maxPerTeam : null;
    document.getElementById("lobby-total-players").textContent = maxCapacity
      ? `${snap.players.length} / ${maxCapacity} chỗ`
      : `${snap.players.length} người`;

    const hintEl = document.getElementById("lobby-capacity-hint");
    if (maxCapacity && snap.players.length >= maxCapacity) {
      hintEl.textContent = "Đã đầy chỗ! Bấm + để thêm đội nếu còn bạn chưa vào.";
    } else if (cfg.maxPerTeam > 0) {
      hintEl.textContent = `${cfg.teamCount} đội × tối đa ${cfg.maxPerTeam} người = ${maxCapacity} chỗ`;
    } else {
      hintEl.textContent = `${cfg.teamCount} đội • Không giới hạn sĩ số/đội`;
    }

    const grid = document.getElementById("lobby-teams-grid");
    grid.innerHTML = snap.teams
      .map((team) => {
        const members = snap.players.filter((p) => p.teamId === team.id);
        const capLabel = cfg.maxPerTeam > 0 ? `${members.length}/${cfg.maxPerTeam}` : `${members.length}`;
        const isFull = cfg.maxPerTeam > 0 && members.length >= cfg.maxPerTeam;

        const chips =
          members.length > 0
            ? members
                .map(
                  (m) =>
                    `<button class="player-chip ${m.connected ? "" : "offline"}" data-pid="${escapeHtml(
                      m.id
                    )}">${window.svgIcon(m.roleIconKey, { size: 12, color: m.roleColor })} ${escapeHtml(
                      m.name
                    )} <span style="color:${m.roleColor}; font-size:0.7rem">(${escapeHtml(
                      m.roleName
                    )})</span></button>`
                )
                .join("")
            : `<span style="font-size:0.78rem; color:#94a3b8">Đang trống chỗ…</span>`;

        return `
          <div class="team-lobby-card" style="border-top-color:${team.color}">
            <div class="team-card-head">
              <button class="team-name-btn" data-rename-tid="${escapeHtml(team.id)}" style="color:${team.color}">
                ${window.svgIcon(team.iconKey, { size: 16, color: team.color })}
                <span>${escapeHtml(team.name)}</span>
                ${window.svgIcon("edit", { size: 12, color: "#94a3b8" })}
              </button>
              <span class="badge" style="${
                isFull ? "background:rgba(34,197,94,0.2); color:#86efac" : ""
              }">${capLabel}</span>
            </div>
            <div>${chips}</div>
          </div>
        `;
      })
      .join("");

    grid.querySelectorAll(".player-chip").forEach((chip) => {
      chip.addEventListener("click", () => openManagePlayer(chip.dataset.pid));
    });

    grid.querySelectorAll("[data-rename-tid]").forEach((btn) => {
      btn.addEventListener("click", () => openRenameTeam(btn.dataset.renameTid));
    });
  }

  function openRenameTeam(teamId) {
    const team = state.snapshot?.teams.find((t) => t.id === teamId);
    if (!team) return;
    state.renamingTeamId = teamId;
    document.getElementById("rename-team-title").textContent = `Đổi tên: ${team.name}`;
    renameTeamInput.value = team.name;
    renameTeamModal.classList.remove("hidden");
    renameTeamInput.focus();
  }

  document.getElementById("close-rename-modal").addEventListener("click", () => {
    renameTeamModal.classList.add("hidden");
  });

  document.getElementById("save-rename-btn").addEventListener("click", () => {
    if (!state.renamingTeamId) return;
    socket.emit(
      "host:rename-team",
      { teamId: state.renamingTeamId, name: renameTeamInput.value },
      (res) => {
        if (res && !res.ok) alert(res.error);
        else renameTeamModal.classList.add("hidden");
      }
    );
  });

  function openManagePlayer(playerId) {
    const snap = state.snapshot;
    if (!snap) return;
    const player = snap.players.find((p) => p.id === playerId);
    if (!player) return;

    document.getElementById("manage-player-title").textContent = `Thành viên: ${player.name}`;
    const btnBox = document.getElementById("manage-team-buttons");
    btnBox.innerHTML = snap.teams
      .map(
        (t) =>
          `<button class="btn ${t.id === player.teamId ? "btn-primary" : "btn-ghost"}" data-tid="${escapeHtml(
            t.id
          )}" style="justify-content:flex-start">${window.svgIcon(t.iconKey, {
            size: 15,
            color: t.id === player.teamId ? "#1e1b18" : t.color
          })} <span>${escapeHtml(t.name)} (${t.memberCount} người)</span></button>`
      )
      .join("");

    btnBox.querySelectorAll("button").forEach((btn) => {
      btn.addEventListener("click", () => {
        socket.emit("host:move-player", { playerId, teamId: btn.dataset.tid }, () => {
          playerManageModal.classList.add("hidden");
        });
      });
    });

    document.getElementById("manage-kick-btn").onclick = () => {
      socket.emit("host:kick-player", { playerId }, () => {
        playerManageModal.classList.add("hidden");
      });
    };

    playerManageModal.classList.remove("hidden");
  }

  document.getElementById("close-manage-modal").addEventListener("click", () => {
    playerManageModal.classList.add("hidden");
  });

  function cubicPoint(t, p0, p1, p2, p3) {
    const mt = 1 - t;
    return {
      x: mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x,
      y: mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y
    };
  }

  function getPointOnRoute(branch, progress, laneIndex) {
    const t = Math.max(0, Math.min(1, progress / 100));
    let pt;
    if (branch === "759") {
      if (t <= 0.5) {
        pt = cubicPoint(t * 2, { x: 270, y: 58 }, { x: 345, y: 105 }, { x: 425, y: 180 }, { x: 432, y: 265 });
      } else {
        pt = cubicPoint((t - 0.5) * 2, { x: 432, y: 265 }, { x: 438, y: 350 }, { x: 375, y: 418 }, { x: 245, y: 465 });
      }
    } else {
      if (t <= 0.5) {
        pt = cubicPoint(t * 2, { x: 270, y: 58 }, { x: 235, y: 120 }, { x: 190, y: 175 }, { x: 182, y: 250 });
      } else {
        pt = cubicPoint((t - 0.5) * 2, { x: 182, y: 250 }, { x: 172, y: 330 }, { x: 205, y: 395 }, { x: 245, y: 465 });
      }
    }
    const offsetPattern = [0, -56, 56, -108, 108];
    const xOffset = offsetPattern[laneIndex % offsetPattern.length];
    const yOffset = Math.floor(laneIndex / 5) * 26 - 8;
    return {
      x: Math.max(76, Math.min(544, Math.round(pt.x + xOffset))),
      y: Math.max(32, Math.min(490, Math.round(pt.y + yOffset)))
    };
  }

  function renderRace(snap) {
    const leadProgress = snap.rankedTeams[0]?.progress || 0;
    const stageLabel = document.getElementById("race-stage-label");
    if (snap.isFinalSurge) {
      stageLabel.textContent = "60 GIÂY CUỐI: TỔNG LỰC ĐỒNG KHỞI (x1.5 ĐIỂM NHIÊN LIỆU!)";
      stageLabel.style.color = "#fca5a5";
    } else if (leadProgress >= 66) {
      stageLabel.textContent = "Chặng 3: Vượt Đường 559 & 759 tiến về Bến Tre!";
      stageLabel.style.color = "#fde68a";
    } else if (leadProgress >= 33) {
      stageLabel.textContent = "Chặng 2: Đã vượt Vĩ tuyến 17!";
      stageLabel.style.color = "#fde68a";
    } else {
      stageLabel.textContent = "Chặng 1: Hậu phương Miền Bắc xuất phát!";
      stageLabel.style.color = "#fde68a";
    }

    const pinLayer = document.getElementById("map-pin-layer");
    let branch559Idx = 0;
    let branch759Idx = 0;

    const orderedForDraw = [...snap.rankedTeams].map((t, idx) => ({ team: t, rankIdx: idx })).reverse();
    const pinCoords = new Map();
    for (const item of snap.rankedTeams) {
      const laneIdx = item.routeBranch === "759" ? branch759Idx++ : branch559Idx++;
      pinCoords.set(item.id, getPointOnRoute(item.routeBranch, item.progress, laneIdx));
    }

    // High-contrast ink-bordered parchment team tokens on top of the parchment map
    pinLayer.innerHTML = orderedForDraw
      .map(({ team, rankIdx }) => {
        const pos = pinCoords.get(team.id);
        const displayTxt = `${team.shortName} ${team.progress}%`;
        const boxWidth = Math.max(96, Math.min(160, displayTxt.length * 6.8 + 34));
        const glow =
          rankIdx === 0
            ? `<circle cx="0" cy="0" r="20" fill="none" stroke="#d97706" stroke-width="2.5" opacity="0.8"/>`
            : "";
        return `
          <g class="svg-team-pin" transform="translate(${pos.x}, ${pos.y})">
            ${glow}
            <rect x="${-boxWidth / 2 + 2}" y="-11" width="${boxWidth}" height="26" rx="13" fill="#1e1b18" opacity="0.85" />
            <rect x="${-boxWidth / 2}" y="-13" width="${boxWidth}" height="26" rx="13" fill="#fffdf8" stroke="${
          team.isBroken ? "#dc2626" : "#1e1b18"
        }" stroke-width="2.2" />
            <circle cx="${-boxWidth / 2 + 13}" cy="0" r="9.5" fill="${team.color}" stroke="#1e1b18" stroke-width="1.2" />
            <text x="${-boxWidth / 2 + 13}" y="3.5" fill="#fff" font-size="10" font-weight="900" text-anchor="middle">${rankIdx + 1}</text>
            <text x="${-boxWidth / 2 + 28}" y="4" fill="#1e1b18" font-size="10.5" font-weight="900">${escapeHtml(displayTxt)}</text>
          </g>
        `;
      })
      .join("");

    const standingsEl = document.getElementById("standings-list");
    standingsEl.innerHTML = snap.rankedTeams
      .map((team, idx) => {
        const members = snap.players
          .filter((p) => p.teamId === team.id)
          .sort((a, b) => b.fuel - a.fuel);

        const gasColor = team.gas < 20 ? "#fca5a5" : team.gas >= 75 ? "#86efac" : "#fde68a";
        const statusBadges = [
          `<span class="badge" style="color:${gasColor}">Xăng ${team.gas}%</span>`
        ];
        if (team.isBroken) {
          statusBadges.push(`<span class="badge" style="background:rgba(220,38,38,0.45); color:#fecaca">Xe kẹt</span>`);
        } else if (team.hasConvoyShield) {
          statusBadges.push(`<span class="badge" style="background:rgba(2,132,199,0.45); color:#bae6fd">Khiên Xe</span>`);
        } else if (team.isBoosted) {
          statusBadges.push(`<span class="badge" style="background:rgba(22,163,74,0.4); color:#bbf7d0">Tăng tốc</span>`);
        }
        if (team.finishedAt) {
          statusBadges.push(
            `<span class="badge" style="background:rgba(245,158,11,0.35); color:#fde68a">Đích ${formatElapsed(
              team.finishElapsedMs
            )}</span>`
          );
        }

        const memberPills = members
          .map((m) => {
            const cls = m.activeTrap ? "trapped" : m.hasShield ? "shielded" : "";
            const ico = window.svgIcon(m.roleIconKey, { size: 11, color: m.roleColor });
            return `<span class="member-mini-pill ${cls}">${ico}${escapeHtml(m.name)} <strong>${
              m.fuel
            }</strong></span>`;
          })
          .join("");

        return `
          <div class="team-rank-row" style="border-left-color:${team.color}">
            <div class="team-rank-top">
              <div style="display:flex; align-items:center; gap:7px; min-width:0">
                <span class="badge">#${idx + 1}</span>
                ${window.svgIcon(team.iconKey, { size: 16, color: team.color })}
                <strong style="color:${team.color}; white-space:nowrap; overflow:hidden; text-overflow:ellipsis">
                  ${escapeHtml(team.name)}
                </strong>
              </div>
              <strong style="font-size:0.88rem; white-space:nowrap">${team.normalizedFuel} NL • ${team.progress}%</strong>
            </div>
            <div class="team-convoy-pills">${statusBadges.join("")}</div>
            <div class="team-bar-bg">
              <div class="team-bar-fill" style="width:${team.progress}%; background:${team.color}"></div>
            </div>
            <div class="team-members-strip">${memberPills}</div>
          </div>
        `;
      })
      .join("");

    const feedEl = document.getElementById("host-feed");
    const recentFeed = (snap.feed || []).slice(0, 5);
    feedEl.innerHTML =
      recentFeed.length > 0
        ? recentFeed
            .map((item) => {
              const iconColor =
                item.kind === "supply"
                  ? "#4ade80"
                  : item.kind === "shield"
                  ? "#38bdf8"
                  : item.kind === "trap"
                  ? "#f87171"
                  : "#fbbf24";
              const ico = window.svgIcon(item.iconKey || "flag", { size: 15, color: iconColor });
              return `<div class="feed-item ${escapeHtml(item.kind)}">${ico}<span>${escapeHtml(item.text)}</span></div>`;
            })
            .join("")
        : `<div style="color:#94a3b8; font-size:0.86rem">Chờ các thành viên phối hợp tung kỹ năng…</div>`;
  }

  function renderFinish(snap) {
    const top5 = snap.topFinishers || [];
    document.getElementById("top5-finishers-grid").innerHTML =
      top5.length > 0
        ? top5
            .map(
              (p, idx) => `
          <div class="top5-card" style="border-top-color:${p.teamColor}">
            <div style="display:flex; justify-content:space-between; align-items:center">
              <span class="badge" style="${
                idx === 0 ? "background:#fbbf24; color:#1e1b18" : ""
              }">#${idx + 1}</span>
              ${window.svgIcon(p.roleIconKey, { size: 18, color: p.teamColor })}
            </div>
            <div style="font-size:1.12rem; font-weight:800">${escapeHtml(p.name)}</div>
            <div style="font-size:0.82rem; color:#b5c7c2">
              ${escapeHtml(p.roleName)} • <span style="color:${p.teamColor}">${escapeHtml(p.teamShortName)}</span>
            </div>
            <div style="margin-top:4px; font-weight:800; color:${p.finished ? "#86efac" : "#fde68a"}">
              ${p.finished ? `Về đích lúc ${formatElapsed(p.finishElapsedMs)}` : `Đạt ${p.personalProgress}% (${p.fuel} NL)`}
            </div>
          </div>
        `
            )
            .join("")
        : `<div style="color:#94a3b8">Chưa có dữ liệu người chơi.</div>`;

    const podium = document.getElementById("podium-grid");
    podium.innerHTML = snap.rankedTeams
      .map((team, i) => {
        const members = snap.players
          .filter((p) => p.teamId === team.id)
          .map((p) => escapeHtml(p.name))
          .join(", ");
        return `
          <div class="podium-card ${i === 0 ? "rank-1" : ""}" style="border-top-color:${team.color}">
            <div style="display:flex; justify-content:center; align-items:center; gap:8px">
              ${
                i === 0
                  ? window.svgIcon("trophy", { size: 26, color: "#facc15" })
                  : `<strong style="font-size:1.35rem">#${i + 1}</strong>`
              }
              ${window.svgIcon(team.iconKey, { size: 26, color: team.color })}
            </div>
            <h3 style="margin:8px 0 4px; color:${team.color}">${escapeHtml(team.name)}</h3>
            <div style="font-size:1.15rem; font-weight:900">
              ${team.finishedAt ? `Cán đích ${formatElapsed(team.finishElapsedMs)}` : `${team.normalizedFuel} NL (${team.progress}%)`}
            </div>
            <div style="font-size:0.78rem; color:#b5c7c2; margin-top:6px">${members}</div>
          </div>
        `;
      })
      .join("");
  }

  setInterval(() => {
    if (!state.snapshot) return;
    const elapsed = state.snapshot.phase === "playing" ? Date.now() - state.clockAnchorAt : 0;
    const currentMs = Math.max(0, state.clockBaseRemainingMs - elapsed);
    hostClock.textContent = formatMs(currentMs);
  }, 250);
})();
