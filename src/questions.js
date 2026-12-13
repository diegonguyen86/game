/**
 * Bộ 20 câu hỏi ôn tập môn VNR (giai đoạn 1954-1960 & nền tảng kháng chiến).
 * Giữ nguyên nội dung câu hỏi và đáp án người dùng cung cấp, bổ sung giải thích ngắn để ôn tập cuối giờ.
 */
const QUESTIONS = [
  {
    id: 1,
    question: "Thắng lợi của cuộc kháng chiến chống Pháp đã giải phóng hoàn toàn khu vực nào?",
    options: ["Miền Nam", "Miền Bắc", "Cả nước", "Chỉ miền Trung"],
    correctIndex: 1,
    note: "Sau chiến thắng Điện Biên Phủ và Hiệp định Giơnevơ 1954, miền Bắc được hoàn toàn giải phóng."
  },
  {
    id: 2,
    question: "Phong trào nào là thành quả văn hóa tiêu biểu trong việc bảo vệ thành quả Cách mạng Tháng Tám?",
    options: ["Đồng khởi", "Hợp tác hóa", "Bình dân học vụ", "Kết nghĩa Bắc - Nam"],
    correctIndex: 2,
    note: "Phong trào Bình dân học vụ (từ 9/1945) giúp xóa nạn mù chữ, nâng cao dân trí bảo vệ chính quyền cách mạng."
  },
  {
    id: 3,
    question: "Lực lượng vũ trang ba thứ quân gồm những gì?",
    options: [
      "Bộ đội chủ lực, bộ đội địa phương, dân quân du kích",
      "Lục quân, hải quân, không quân",
      "Công an, bộ đội biên phòng, cảnh sát biển",
      "Bộ đội chủ lực, thanh niên xung phong, công an"
    ],
    correctIndex: 0,
    note: "Ba thứ quân là mô hình tổ chức lực lượng vũ trang nhân dân: bộ đội chủ lực, bộ đội địa phương và dân quân du kích."
  },
  {
    id: 4,
    question: "Sau Hiệp định Giơnevơ (7/1954), đất nước ta có đặc điểm nổi bật nào?",
    options: [
      "Thống nhất hoàn toàn",
      "Cả nước cùng đi lên chủ nghĩa xã hội",
      "Cả nước vẫn là thuộc địa của Pháp",
      "Tạm chia làm 2 miền với 2 chế độ khác nhau"
    ],
    correctIndex: 3,
    note: "Vĩ tuyến 17 trở thành giới tuyến quân sự tạm thời; miền Bắc đi lên CNXH, miền Nam tiếp tục cách mạng dân tộc dân chủ."
  },
  {
    id: 5,
    question: "Thủ đô Hà Nội được giải phóng vào ngày nào?",
    options: ["7/5/1954", "2/9/1945", "10/10/1954", "16/5/1955"],
    correctIndex: 2,
    note: "Ngày 10/10/1954, quân dân ta tiến vào tiếp quản và giải phóng hoàn toàn Thủ đô Hà Nội."
  },
  {
    id: 6,
    question: "Đảng công khai tự phê bình và sửa sai trong cải cách ruộng đất tại hội nghị nào?",
    options: [
      "Hội nghị Trung ương 6 (7/1954)",
      "Hội nghị Trung ương 10 (9/1956)",
      "Hội nghị Trung ương 15 (1/1959)",
      "Hội nghị Trung ương 16"
    ],
    correctIndex: 1,
    note: "Hội nghị Trung ương 10 (9/1956) đã nghiêm khắc kiểm điểm sai lầm trong cải cách ruộng đất và chỉnh đốn tổ chức."
  },
  {
    id: 7,
    question: "Nghị quyết Trung ương 15 (1/1959) xác định con đường của cách mạng miền Nam là gì?",
    options: [
      "Dùng bạo lực cách mạng, kết hợp chính trị và vũ trang",
      "Chỉ đấu tranh chính trị hòa bình",
      "Chỉ đấu tranh ngoại giao",
      "Tạm ngừng đấu tranh để chờ tổng tuyển cử"
    ],
    correctIndex: 0,
    note: "Nghị quyết TW 15 (1/1959) mở đường cho cách mạng miền Nam chuyển sang thế tiến công, kết hợp đấu tranh chính trị và vũ trang."
  },
  {
    id: 8,
    question: "Đường 559 (Đường Hồ Chí Minh) được mở vào ngày nào?",
    options: ["10/10/1954", "20/12/1960", "23/10/1961", "19/5/1959"],
    correctIndex: 3,
    note: "Ngày 19/5/1959, Đoàn công tác quân sự đặc biệt 559 được thành lập để mở tuyến chi viện chiến lược Trường Sơn."
  },
  {
    id: 9,
    question: "Đỉnh cao của phong trào Đồng khởi (17/1/1960) diễn ra ở tỉnh nào?",
    options: ["Tây Ninh", "Quảng Ngãi", "Bến Tre", "Đồng Tháp"],
    correctIndex: 2,
    note: "Phong trào Đồng khởi bùng nổ mạnh mẽ nhất ở Bến Tre (Mỏ Cày) từ ngày 17/1/1960 rồi lan rộng khắp miền Nam."
  },
  {
    id: 10,
    question: "Mặt trận Dân tộc giải phóng miền Nam Việt Nam được thành lập ngày nào?",
    options: ["17/1/1960", "20/12/1960", "19/5/1959", "22/7/1954"],
    correctIndex: 1,
    note: "Ngày 20/12/1960, Mặt trận Dân tộc giải phóng miền Nam Việt Nam ra đời tại xã Tân Lập (Tây Ninh)."
  },
  {
    id: 11,
    question: "Trong kế hoạch khôi phục kinh tế miền Bắc, lĩnh vực nào được lấy làm trọng tâm?",
    options: ["Công nghiệp nặng", "Thương nghiệp", "Nông nghiệp", "Du lịch"],
    correctIndex: 2,
    note: "Giai đoạn 1954-1957, miền Bắc lấy khôi phục và phát triển nông nghiệp làm trọng tâm để ổn định đời sống nhân dân."
  },
  {
    id: 12,
    question: "Miền Bắc thực hiện khôi phục kinh tế trong giai đoạn nào?",
    options: ["1954-1957", "1958-1960", "1961-1965", "1945-1954"],
    correctIndex: 0,
    note: "1954-1957 là giai đoạn khôi phục kinh tế, hàn gắn vết thương chiến tranh ở miền Bắc (trước kế hoạch 3 năm 1958-1960)."
  },
  {
    id: 13,
    question: "Sau Hiệp định Giơnevơ, kẻ thù trực tiếp của nhân dân ta là ai?",
    options: ["Pháp", "Mỹ", "Nhật", "Anh"],
    correctIndex: 1,
    note: "Đế quốc Mỹ hất cẳng Pháp, dựng lên chính quyền Ngô Đình Diệm và trở thành kẻ thù trực tiếp của nhân dân ta."
  },
  {
    id: 14,
    question: "Chính quyền Mỹ - Diệm tuyên bố “Biên giới Hoa Kỳ” kéo dài đến đâu?",
    options: ["Vĩ tuyến 13", "Vĩ tuyến 16", "Vĩ tuyến 20", "Vĩ tuyến 17"],
    correctIndex: 3,
    note: "Năm 1957, Ngô Đình Diệm tuyên bố 'Biên giới Hoa Kỳ kéo dài đến vĩ tuyến 17', âm mưu chia cắt lâu dài Việt Nam."
  },
  {
    id: 15,
    question: "Đạo luật nào cho phép chính quyền Diệm lê máy chém đi khắp miền Nam?",
    options: ["Luật 5/59", "Luật 10/59", "Luật 15/59", "Luật 9/54"],
    correctIndex: 1,
    note: "Đạo luật 10/59 (tháng 5/1959) đặt cộng sản ngoài vòng pháp luật, lập tòa án quân sự đặc biệt khủng bố dã man."
  },
  {
    id: 16,
    question: "Ai đề ra 3 nhiệm vụ và lập Xứ ủy Nam Bộ (do Lê Duẩn đứng đầu) năm 1954?",
    options: [
      "Bộ Chính trị",
      "Quốc hội",
      "Mặt trận Dân tộc giải phóng miền Nam",
      "Chính quyền Ngô Đình Diệm"
    ],
    correctIndex: 0,
    note: "Tháng 9/1954, Bộ Chính trị ra nghị quyết về tình hình mới, đề ra 3 nhiệm vụ và thành lập Xứ ủy Nam Bộ do đồng chí Lê Duẩn đứng đầu."
  },
  {
    id: 17,
    question: "Đường 759 là tuyến vận tải chiến lược trên đâu?",
    options: ["Trên bộ", "Trên không", "Trên biển", "Đường sắt"],
    correctIndex: 2,
    note: "Đoàn 759 (thành lập 23/10/1961) mở tuyến vận tải chiến lược trên biển - huyền thoại Đoàn tàu không số."
  },
  {
    id: 18,
    question: "Ai lãnh đạo phong trào Đồng khởi ở Mỏ Cày (Bến Tre)?",
    options: ["Võ Thị Sáu", "Nguyễn Thị Định", "Nguyễn Thị Minh Khai", "Nguyễn Thị Bình"],
    correctIndex: 1,
    note: "Đồng chí Nguyễn Thị Định là người trực tiếp lãnh đạo cuộc Đồng khởi ở Mỏ Cày (Bến Tre) tháng 1/1960."
  },
  {
    id: 19,
    question: "Chủ tịch Mặt trận Dân tộc giải phóng miền Nam Việt Nam là ai?",
    options: ["Lê Duẩn", "Phạm Văn Đồng", "Trường Chinh", "Luật sư Nguyễn Hữu Thọ"],
    correctIndex: 3,
    note: "Luật sư Nguyễn Hữu Thọ được bầu làm Chủ tịch Ủy ban Trung ương Mặt trận Dân tộc giải phóng miền Nam Việt Nam."
  },
  {
    id: 20,
    question: "Khẩu hiệu “Người cày có ruộng” thuộc lĩnh vực nào?",
    options: ["Kinh tế", "Văn hóa", "Quân sự", "Ngoại giao"],
    correctIndex: 0,
    note: "Khẩu hiệu 'Người cày có ruộng' gắn với cải cách ruộng đất và giải quyết vấn đề ruộng đất cho nông dân trong lĩnh vực kinh tế."
  }
];

module.exports = { QUESTIONS };
