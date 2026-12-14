const test = require("node:test");
const assert = require("node:assert/strict");
const { QUESTIONS } = require("../src/questions");
const { calculateOptimalTeamCount, MAX_TEAMS } = require("../src/teams");
const { GameManager, PLAYER_FINISH_FUEL } = require("../src/gameManager");

test("bộ câu hỏi có đủ 20 câu VNR chuẩn xác", () => {
  assert.equal(QUESTIONS.length, 20);
  const ids = new Set();
  for (const q of QUESTIONS) {
    ids.add(q.id);
    assert.equal(q.options.length, 4);
    assert.ok(q.correctIndex >= 0 && q.correctIndex < 4);
    assert.ok(q.question.length > 5);
  }
  assert.equal(ids.size, 20);
});

test("thuật toán chia phe tự động hỗ trợ tối đa 10 phe với 4-5 người/phe", () => {
  assert.equal(MAX_TEAMS, 10);
  for (let count = 12; count <= 45; count++) {
    const teamCount = calculateOptimalTeamCount(count, 5);
    const minSize = Math.floor(count / teamCount);
    const maxSize = Math.ceil(count / teamCount);
    assert.ok(minSize >= 4 && maxSize <= 5);
  }
});

test("tùy chỉnh số phe (2-10), giới hạn 4-5 người/phe, tự chọn phe và tự chọn vai trò", () => {
  const gm = new GameManager();
  assert.equal(gm.setSettings({ teamCount: 8, maxPerTeam: 4, joinMode: "choice" }).ok, true);
  assert.equal(gm.teams.length, 8);

  const chosenTeamId = gm.teams[2].id;
  assert.equal(gm.teams[0].name, "Đội 1");
  assert.equal(gm.teams[2].name, "Đội 3");
  const members = [];
  for (let i = 1; i <= 4; i++) {
    const res = gm.joinPlayer({ name: `TV ${i}`, teamId: chosenTeamId, socketId: `s-${i}` });
    assert.equal(res.ok, true);
    members.push(res.player);
  }
  // 4 người vào cùng phe tự động nhận 4 vai bắt buộc: driver, supply, engineer, saboteur
  assert.deepEqual(
    members.map((m) => m.roleId),
    ["driver", "supply", "engineer", "saboteur"]
  );
  assert.equal(gm.teams[2].hasAllRequiredRoles, true);

  // Trong đội 4 người, KHÔNG được bỏ vai bắt buộc để nhảy sang vai tùy chọn comms
  assert.equal(gm.selectPlayerRole(members[0].id, "supply").ok, false);
  assert.equal(gm.selectPlayerRole(members[0].id, "comms").ok, false);

  // Mở giới hạn 5 người/đội -> người thứ 5 tự nhận vai tùy chọn comms
  gm.setSettings({ maxPerTeam: 5 });
  const p5Res = gm.joinPlayer({ name: "TV 5", teamId: chosenTeamId, socketId: "s-5" });
  assert.equal(p5Res.ok, true);
  assert.equal(p5Res.player.roleId, "comms");

  // Nếu TV 4 rời đội, TV 5 (đang giữ comms tùy chọn) tự động lấp vào vai bắt buộc saboteur
  gm.kickPlayer(members[3].id);
  assert.equal(p5Res.player.roleId, "saboteur");
  assert.equal(gm.teams[2].hasAllRequiredRoles, true);

  // Khi giới hạn là 4 người/đội, người thứ 5 vào đúng đội đã đủ 4/4 -> bị từ chối
  gm.setSettings({ maxPerTeam: 4 });
  assert.equal(gm.joinPlayer({ name: "TV 6", teamId: chosenTeamId, socketId: "s-6" }).ok, false);
});

test("cơ chế đồng đội 5 vai trò: Xăng, Phá xe, Sửa xe, Soi 50/50 & Combo Đồng Lòng", () => {
  let fakeNow = 1_000_000;
  const gm = new GameManager({ nowFn: () => fakeNow });
  gm.setSettings({ teamCount: 2, maxPerTeam: 5, joinMode: "choice" });

  const t0 = gm.teams[0].id;
  const t1 = gm.teams[1].id;

  const drv = gm.joinPlayer({ name: "Lái", teamId: t0, roleId: "driver", socketId: "s1" }).player;
  const sup = gm.joinPlayer({ name: "Hậu Cần", teamId: t0, roleId: "supply", socketId: "s2" }).player;
  const eng = gm.joinPlayer({ name: "Kỹ Sư", teamId: t0, roleId: "engineer", socketId: "s3" }).player;
  const atk = gm.joinPlayer({ name: "Tấn Công", teamId: t0, roleId: "saboteur", socketId: "s4a" }).player;
  const com = gm.joinPlayer({ name: "Truyền Tin", teamId: t0, roleId: "comms", socketId: "s4" }).player;
  assert.equal(atk.roleId, "saboteur");
  assert.equal(com.roleId, "comms");

  const sab = gm.joinPlayer({ name: "Đặc Công", teamId: t1, roleId: "saboteur", socketId: "s5" }).player;
  const eDrv = gm.joinPlayer({ name: "Địch", teamId: t1, roleId: "driver", socketId: "s6" }).player;

  assert.equal(gm.startGame().ok, true);

  // Đặc công tích thêm 1 pin (2 -> 3) rồi phá xe phe t0
  const qSab = gm.getCurrentQuestionForPlayer(sab.id);
  gm.submitAnswer({
    playerId: sab.id,
    turnId: qSab.turnId,
    selectedIndex: QUESTIONS.find((q) => q.id === qSab.id).correctIndex
  });
  const sabRes = gm.useSkill({ senderId: sab.id, skillId: "sabotage_convoy", targetId: t0 });
  assert.equal(sabRes.ok, true);
  assert.equal(gm.teams.find((t) => t.id === t0).isBroken, true);

  // Kỹ sư sửa xe ngay + bật khiên xe
  const repRes = gm.useSkill({ senderId: eng.id, skillId: "repair" });
  assert.equal(repRes.ok, true);
  assert.equal(gm.teams.find((t) => t.id === t0).isBroken, false);
  assert.equal(gm.teams.find((t) => t.id === t0).hasConvoyShield, true);

  // Truyền tin soi 50/50 cho Lái Xe -> loại đúng 2 đáp án sai
  const hintRes = gm.useSkill({ senderId: com.id, skillId: "hint5050", targetId: drv.id });
  assert.equal(hintRes.ok, true);
  const qDrv = gm.getCurrentQuestionForPlayer(drv.id);
  const realDrvQ = QUESTIONS.find((q) => q.id === qDrv.id);
  assert.equal(qDrv.eliminatedIndices.length, 2);
  assert.equal(qDrv.eliminatedIndices.includes(realDrvQ.correctIndex), false);

  // Hậu cần bơm xăng cho phe t0
  const gasBefore = gm.teamStates.get(t0).gas;
  const refRes = gm.useSkill({ senderId: sup.id, skillId: "refuel" });
  assert.equal(refRes.ok, true);
  assert.ok(gm.teamStates.get(t0).gas > gasBefore);

  // 3 thành viên khác nhau (drv, sup, eng) trả lời đúng trong 10s -> kích hoạt Combo Đồng Lòng (+60 NL)
  const a1 = gm.submitAnswer({ playerId: drv.id, turnId: qDrv.turnId, selectedIndex: realDrvQ.correctIndex });
  const qSup = gm.getCurrentQuestionForPlayer(sup.id);
  const a2 = gm.submitAnswer({
    playerId: sup.id,
    turnId: qSup.turnId,
    selectedIndex: QUESTIONS.find((q) => q.id === qSup.id).correctIndex
  });
  const qEng = gm.getCurrentQuestionForPlayer(eng.id);
  const a3 = gm.submitAnswer({
    playerId: eng.id,
    turnId: qEng.turnId,
    selectedIndex: QUESTIONS.find((q) => q.id === qEng.id).correctIndex
  });
  assert.equal(a1.comboTriggered, false);
  assert.equal(a2.comboTriggered, false);
  assert.equal(a3.comboTriggered, true);
  assert.ok(eDrv.id !== sab.id);
});

test("Top 5 người về đích sớm nhất xếp đúng theo thời gian cán đích cá nhân", () => {
  let fakeNow = 2_000_000;
  const gm = new GameManager({ nowFn: () => fakeNow });
  gm.setSettings({ teamCount: 2, maxPerTeam: 5, joinMode: "auto" });

  const players = [];
  for (let i = 1; i <= 6; i++) {
    players.push(gm.joinPlayer({ name: `Player ${i}`, socketId: `s-${i}` }).player);
  }
  assert.equal(gm.startGame().ok, true);

  // Player 3 cán đích sớm nhất ở giây thứ 40 (dù Player 1 có điểm cao hơn sau đó)
  players[2].fuel = PLAYER_FINISH_FUEL - 10;
  fakeNow += 40_000;
  const q3 = gm.getCurrentQuestionForPlayer(players[2].id);
  const res3 = gm.submitAnswer({
    playerId: players[2].id,
    turnId: q3.turnId,
    selectedIndex: QUESTIONS.find((q) => q.id === q3.id).correctIndex
  });
  assert.equal(res3.justFinishedPersonal, true);

  // Player 1 cán đích muộn hơn ở giây thứ 75
  players[0].fuel = PLAYER_FINISH_FUEL + 100;
  fakeNow += 35_000;
  const q1 = gm.getCurrentQuestionForPlayer(players[0].id);
  gm.submitAnswer({
    playerId: players[0].id,
    turnId: q1.turnId,
    selectedIndex: QUESTIONS.find((q) => q.id === q1.id).correctIndex
  });

  const top5 = gm.getTopFinishers(5);
  assert.equal(top5.length, 5);
  assert.equal(top5[0].name, "Player 3");
  assert.equal(top5[1].name, "Player 1");
  assert.equal(top5[0].finished, true);
  assert.equal(top5[0].finishElapsedMs, 40_000);
  assert.equal(top5[1].finishElapsedMs, 75_000);
});

test("tự động kết thúc ván ngay khi tất cả các đội có thành viên đều đạt 100%", () => {
  let fakeNow = 3_000_000;
  const gm = new GameManager({ nowFn: () => fakeNow });
  gm.setSettings({ teamCount: 4, maxPerTeam: 5, joinMode: "choice" });

  // Chỉ 2 đội có người tham gia (2 đội kia trống không chặn auto-finish)
  const pA = gm.joinPlayer({ name: "Đội 1 TV", teamId: gm.teams[0].id, socketId: "s1" }).player;
  const pB = gm.joinPlayer({ name: "Đội 2 TV", teamId: gm.teams[1].id, socketId: "s2" }).player;
  assert.equal(gm.startGame().ok, true);

  // Đẩy pA lên sát đích -> trả lời đúng cho Đội 1 cán đích 100% trước (vẫn còn Đội 2 nên game tiếp tục)
  pA.fuel = 760;
  fakeNow += 20_000;
  const qA = gm.getCurrentQuestionForPlayer(pA.id);
  gm.submitAnswer({
    playerId: pA.id,
    turnId: qA.turnId,
    selectedIndex: QUESTIONS.find((q) => q.id === qA.id).correctIndex
  });
  assert.equal(gm.teams[0].progress, 100);
  assert.equal(gm.phase, "playing");

  // Đẩy pB lên sát đích -> trả lời đúng cho Đội 2 cũng đạt 100% -> tự động chuyển phase = 'finished'
  pB.fuel = 760;
  fakeNow += 15_000;
  const qB = gm.getCurrentQuestionForPlayer(pB.id);
  gm.submitAnswer({
    playerId: pB.id,
    turnId: qB.turnId,
    selectedIndex: QUESTIONS.find((q) => q.id === qB.id).correctIndex
  });
  assert.equal(gm.teams[1].progress, 100);
  assert.equal(gm.phase, "finished");
});
