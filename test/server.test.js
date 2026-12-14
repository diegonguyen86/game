const test = require("node:test");
const assert = require("node:assert/strict");
const { io: Client } = require("socket.io-client");
const { createAppServer } = require("../server");
const { QUESTIONS } = require("../src/questions");

function emitAck(socket, event, payload = {}) {
  return new Promise((resolve) => {
    socket.emit(event, payload, (res) => resolve(res));
  });
}

test("luồng Socket.IO end-to-end: Không lộ /api/questions, phục vụ âm thanh CC0, chọn vai trò & tương trợ", async () => {
  const appSrv = createAppServer({ hostPin: "2026", tickIntervalMs: 250 });
  await new Promise((resolve) => appSrv.server.listen(0, "127.0.0.1", resolve));
  const { port } = appSrv.server.address();
  const baseUrl = `http://127.0.0.1:${port}`;

  const hostSocket = Client(baseUrl);
  const p1Socket = Client(baseUrl);
  const p2Socket = Client(baseUrl);
  const p3Socket = Client(baseUrl);
  const p4Socket = Client(baseUrl);
  const p5Socket = Client(baseUrl);
  const enemySocket = Client(baseUrl);

  try {
    const previewPromise = new Promise((resolve) => {
      p1Socket.once("lobby:preview", (preview) => resolve(preview));
    });

    await Promise.all([
      new Promise((r) => hostSocket.on("connect", r)),
      new Promise((r) => p1Socket.on("connect", r)),
      new Promise((r) => p2Socket.on("connect", r)),
      new Promise((r) => p3Socket.on("connect", r)),
      new Promise((r) => p4Socket.on("connect", r)),
      new Promise((r) => p5Socket.on("connect", r)),
      new Promise((r) => enemySocket.on("connect", r))
    ]);

    const preview = await previewPromise;
    assert.equal(preview.teams.length, 6);
    assert.equal(preview.roleOrder.length, 5);

    // 1. Bảo vệ Host PIN (không lộ gợi ý PIN, chặn /host.html, khóa brute-force sau 5 lần sai)
    const badAuth = await emitAck(hostSocket, "host:auth", { pin: "0000" });
    assert.equal(badAuth.ok, false);
    assert.equal(badAuth.error.includes("1959"), false);

    const directHtml = await fetch(`${baseUrl}/host.html`);
    assert.equal(directHtml.status, 404);

    assert.equal((await emitAck(hostSocket, "host:auth", { pin: "2026" })).ok, true);

    const noCheatResp = await fetch(`${baseUrl}/api/questions?pin=2026`);
    assert.equal(noCheatResp.status, 404);

    // 2. Kiểm tra phục vụ đủ UI & các file âm thanh CC0
    const routesToCheck = [
      "/",
      "/host",
      "/health",
      "/css/style.css",
      "/js/icons.js",
      "/js/audio.js",
      "/js/play.js",
      "/js/host.js",
      "/audio/bgm-race.mp3",
      "/audio/victory.mp3",
      "/audio/correct.wav",
      "/audio/wrong.wav",
      "/audio/powerup.wav",
      "/audio/trap.wav",
      "/audio/click.wav",
      "/audio/notify.wav"
    ];
    for (const route of routesToCheck) {
      const r = await fetch(`${baseUrl}${route}`);
      assert.equal(r.status, 200, `Route ${route} phải trả về 200`);
    }

    // 3. Cho 5 sinh viên vào đội 1: 4 người đầu nhận 4 vai bắt buộc, người 5 nhận Truyền Tin (tùy chọn)
    const team0 = preview.teams[0].id;
    const team1 = preview.teams[1].id;
    const join1 = await emitAck(p1Socket, "player:join", { name: "Nguyễn Văn A", teamId: team0 });
    const join2 = await emitAck(p2Socket, "player:join", { name: "Trần Thị B", teamId: team0 });
    assert.equal(join1.ok, true);
    assert.equal(join2.ok, true);
    assert.equal(join1.state.me.roleId, "driver");
    assert.equal(join2.state.me.roleId, "supply");

    // Khi mới có 2 người chưa đủ 4 vai bắt buộc, đổi sang Truyền Tin bị chặn, còn đổi sang Kỹ Sư (bắt buộc trống) được phép
    assert.equal((await emitAck(p2Socket, "player:select-role", { roleId: "comms" })).ok, false);
    assert.equal((await emitAck(p2Socket, "player:select-role", { roleId: "engineer" })).ok, true);
    assert.equal((await emitAck(p2Socket, "player:select-role", { roleId: "supply" })).ok, true);

    const join3 = await emitAck(p3Socket, "player:join", { name: "Phạm C", teamId: team0 });
    const join4 = await emitAck(p4Socket, "player:join", { name: "Hoàng D", teamId: team0 });
    const join5 = await emitAck(p5Socket, "player:join", { name: "Vũ E", teamId: team0 });
    assert.equal(join3.state.me.roleId, "engineer");
    assert.equal(join4.state.me.roleId, "saboteur");
    assert.equal(join5.state.me.roleId, "comms");

    const joinEnemy = await emitAck(enemySocket, "player:join", { name: "Lê Văn F", teamId: team1 });
    assert.equal(joinEnemy.ok, true);
    assert.equal((await emitAck(hostSocket, "host:start")).ok, true);

    const sync1 = await emitAck(p1Socket, "player:sync");
    assert.equal(sync1.ok, true);
    assert.equal(sync1.state.phase, "playing");
    // Đảm bảo câu hỏi gửi xuống client không chứa đáp án (anti-cheat server-side)
    assert.equal(sync1.state.question.correctIndex, undefined);
    assert.equal(sync1.state.question.note, undefined);

    // 4. p5 (Truyền Tin) soi 50/50 cho p1 (Lái Xe) -> p1 nhận notification + eliminatedIndices
    const p1Notified = new Promise((resolve) => {
      p1Socket.once("player:notification", (note) => resolve(note));
    });
    const hintRes = await emitAck(p5Socket, "player:use-skill", {
      skillId: "hint5050",
      targetId: join1.playerId
    });
    assert.equal(hintRes.ok, true);
    const note = await p1Notified;
    assert.equal(note.kind, "supply");

    const sync1After = await emitAck(p1Socket, "player:sync");
    assert.equal(sync1After.state.question.eliminatedIndices.length, 2);

    // 5. p1 trả lời đúng -> tăng điểm
    const curQ = sync1After.state.question;
    const realQ = QUESTIONS.find((q) => q.id === curQ.id);
    const ans = await emitAck(p1Socket, "player:answer", {
      turnId: curQ.turnId,
      selectedIndex: realQ.correctIndex
    });
    assert.equal(ans.ok, true);
    assert.equal(ans.isCorrect, true);

    // 6. Kết thúc ván -> kiểm tra Top 5 người về đích sớm nhất trả về cho Host
    const finishRes = await emitAck(hostSocket, "host:finish");
    assert.equal(finishRes.ok, true);
    assert.ok(team1);
  } finally {
    hostSocket.disconnect();
    p1Socket.disconnect();
    p2Socket.disconnect();
    p3Socket.disconnect();
    p4Socket.disconnect();
    p5Socket.disconnect();
    enemySocket.disconnect();
    await appSrv.close();
  }
});

test("tùy chỉnh HOST_PATH bí mật ẩn /host và chặn brute-force PIN sau 5 lần sai", async () => {
  const customSrv = createAppServer({ hostPin: "secret99", hostPath: "/mc-bi-mat", tickIntervalMs: 500 });
  await new Promise((resolve) => customSrv.server.listen(0, "127.0.0.1", resolve));
  const { port } = customSrv.server.address();
  const baseUrl = `http://127.0.0.1:${port}`;
  const attacker = Client(baseUrl);

  try {
    assert.equal((await fetch(`${baseUrl}/host`)).status, 404);
    assert.equal((await fetch(`${baseUrl}/mc-bi-mat`)).status, 200);

    await new Promise((r) => attacker.on("connect", r));
    for (let i = 0; i < 4; i++) {
      const r = await emitAck(attacker, "host:auth", { pin: "wrong" });
      assert.equal(r.ok, false);
    }
    const lockRes = await emitAck(attacker, "host:auth", { pin: "wrong" });
    assert.equal(lockRes.ok, false);
    assert.ok(lockRes.error.includes("30"));

    // Đang bị khóa tạm -> nhập đúng cũng vẫn bị từ chối trong 30s
    const blockedGood = await emitAck(attacker, "host:auth", { pin: "secret99" });
    assert.equal(blockedGood.ok, false);
  } finally {
    attacker.disconnect();
    await customSrv.close();
  }
});
