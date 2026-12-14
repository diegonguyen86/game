/**
 * Định nghĩa 5 vai trò phối hợp đồng đội trong mỗi đội (4-5 người/đội)
 * và bộ kỹ năng tương trợ bắt buộc để cùng về đích.
 */

const ROLES = {
  driver: {
    id: "driver",
    name: "Lái Xe",
    badge: "Bắt buộc",
    required: true,
    color: "#f59e0b",
    iconKey: "truck",
    summary: "Đẩy quãng đường mạnh nhất (+28 NL/câu), nhưng tiêu hao xăng của đội mỗi câu đúng.",
    tip: "Kêu Hậu Cần bơm xăng nếu bình dưới 20%, kêu Kỹ Sư sửa ngay nếu xe bị kẹt!",
    skills: ["boost", "rally"]
  },
  supply: {
    id: "supply",
    name: "Hậu Cần",
    badge: "Bắt buộc",
    required: true,
    color: "#22c55e",
    iconKey: "supply",
    summary: "Trả lời đúng tự bơm +6% xăng đội; chuyên bơm đầy bình để xe tăng tốc x1.25.",
    tip: "Giữ bình xăng trên 75% để cả đội tăng tốc, và nạp Pin cho Kỹ Sư / Tấn Công!",
    skills: ["refuel", "charge", "aid"]
  },
  engineer: {
    id: "engineer",
    name: "Kỹ Sư",
    badge: "Bắt buộc",
    required: true,
    color: "#0ea5e9",
    iconKey: "shield",
    summary: "Người duy nhất sửa được Xe đang kẹt và gỡ hiệu ứng cản trở tức thì cho đồng đội.",
    tip: "Để ý khi xe đội báo Hỏng hoặc đồng đội bị dính Sương mù / Nhiễu sóng để cứu ngay!",
    skills: ["repair", "rescue", "shield_ally"]
  },
  saboteur: {
    id: "saboteur",
    name: "Tấn Công",
    badge: "Bắt buộc",
    required: true,
    color: "#ef4444",
    iconKey: "bolt",
    summary: "Tích Pin nhanh khi trả lời đúng; chuyên thả chướng ngại & hiệu ứng kìm chân đội dẫn đầu.",
    tip: "Nhắm rải đinh chặn xe đội đang dẫn đầu hoặc tung Sương mù / Nhiễu sóng vào đối thủ!",
    skills: ["sabotage_convoy", "fog", "scramble", "lockdown"]
  },
  comms: {
    id: "comms",
    name: "Truyền Tin",
    badge: "Tùy chọn (người 5)",
    required: false,
    color: "#a855f7",
    iconKey: "radio",
    summary: "Vai bổ sung cho nhóm 5 người: soi đáp án 50/50 cho đồng đội & bật hiệu lệnh x1.4 điểm.",
    tip: "Nhóm 4 người không cần vai này vẫn chơi bình thường; nhóm 5 người có thêm vai này càng mạnh!",
    skills: ["hint5050", "team_surge", "aid"]
  }
};

const ROLE_ORDER = ["driver", "supply", "engineer", "saboteur", "comms"];
const REQUIRED_ROLES = ROLE_ORDER.filter((id) => ROLES[id].required);
const OPTIONAL_ROLES = ROLE_ORDER.filter((id) => !ROLES[id].required);

const SKILLS = {
  // --- Driver ---
  boost: {
    id: "boost",
    name: "Đạp Ga Bứt Tốc",
    shortLabel: "Đạp Ga",
    cost: 3,
    type: "self_team",
    iconKey: "truck",
    description: "Tiêu 15% xăng để bứt tốc +70 NL cho đội & bật tăng tốc 1.35x trong 12s."
  },
  rally: {
    id: "rally",
    name: "Tiếp Pin Đồng Đội",
    shortLabel: "Tiếp Pin",
    cost: 2,
    type: "ally",
    iconKey: "bolt",
    description: "Gửi +1 Pin và +15 NL khích lệ cho 1 đồng đội."
  },
  // --- Supply ---
  refuel: {
    id: "refuel",
    name: "Bơm Xăng Đội",
    shortLabel: "Bơm Xăng",
    cost: 2,
    type: "self_team",
    iconKey: "supply",
    description: "Bơm ngay +38% vào Bình Xăng chung (trên 75% kích hoạt Tăng Tốc x1.25!)."
  },
  charge: {
    id: "charge",
    name: "Nạp +2 Pin",
    shortLabel: "Nạp Pin",
    cost: 2,
    type: "ally",
    iconKey: "bolt",
    description: "Chuyển ngay +2 Pin năng lượng và +15 NL cho đồng đội."
  },
  aid: {
    id: "aid",
    name: "Tiếp Tế Nhanh",
    shortLabel: "Tiếp Tế",
    cost: 3,
    type: "ally",
    iconKey: "supply",
    description: "Tặng +30 NL và bọc Khiên 15s cho 1 đồng đội."
  },
  // --- Engineer ---
  repair: {
    id: "repair",
    name: "Sửa Xe & Khiên",
    shortLabel: "Sửa Xe",
    cost: 2,
    type: "self_team",
    iconKey: "shield",
    description: "Sửa ngay xe đang kẹt, cộng +25 NL đội và bọc Khiên Xe 15s."
  },
  rescue: {
    id: "rescue",
    name: "Gỡ Bẫy Ngay",
    shortLabel: "Gỡ Bẫy",
    cost: 2,
    type: "ally",
    iconKey: "shield",
    description: "Xóa ngay mọi hiệu ứng cản trở trên màn hình đồng đội, tặng +20 NL & Khiên 20s."
  },
  shield_ally: {
    id: "shield_ally",
    name: "Khiên Bảo Vệ",
    shortLabel: "Bọc Khiên",
    cost: 2,
    type: "ally",
    iconKey: "shield",
    description: "Bọc Khiên chống bẫy 25s và tặng +15 NL cho đồng đội."
  },
  // --- Saboteur / Attacker ---
  sabotage_convoy: {
    id: "sabotage_convoy",
    name: "Rải Đinh Chặn Xe",
    shortLabel: "Chặn Xe",
    cost: 3,
    type: "enemy_team",
    iconKey: "bolt",
    durationMs: 12_000,
    description: "Làm kẹt xe đội đối thủ 12s (giảm 50% tốc độ trừ khi Kỹ Sư bên kia sửa)."
  },
  fog: {
    id: "fog",
    name: "Màn Sương Mù",
    shortLabel: "Sương Mù",
    cost: 3,
    type: "enemy",
    iconKey: "fog",
    durationMs: 7_000,
    description: "Phủ sương mù 7s lên màn hình đối thủ (phải quẹt tay lau mới đọc được)."
  },
  scramble: {
    id: "scramble",
    name: "Nhiễu Sóng Trả Lời",
    shortLabel: "Nhiễu Sóng",
    cost: 3,
    type: "enemy",
    iconKey: "scramble",
    durationMs: 8_000,
    description: "Đảo vị trí 4 nút A/B/C/D của đối thủ liên tục trong 8s."
  },
  lockdown: {
    id: "lockdown",
    name: "Khóa Nhịp 50%",
    shortLabel: "Khóa Nhịp",
    cost: 4,
    type: "enemy",
    iconKey: "lockdown",
    durationMs: 10_000,
    description: "Giảm 50% điểm và làm trễ thao tác đối thủ trong 10s."
  },
  // --- Comms ---
  hint5050: {
    id: "hint5050",
    name: "Soi 50/50 Đồng Đội",
    shortLabel: "Soi 50/50",
    cost: 2,
    type: "ally",
    iconKey: "scope",
    description: "Gạch bỏ 2 đáp án sai trên câu hỏi đang hiện ở máy của đồng đội."
  },
  team_surge: {
    id: "team_surge",
    name: "Hiệu Lệnh x1.4 Đội",
    shortLabel: "Hiệu Lệnh",
    cost: 4,
    type: "self_team",
    iconKey: "radio",
    durationMs: 12_000,
    description: "Kích hoạt cộng hưởng: cả đội nhận x1.4 điểm trong 12s!"
  }
};

module.exports = { ROLES, ROLE_ORDER, REQUIRED_ROLES, OPTIONAL_ROLES, SKILLS };
