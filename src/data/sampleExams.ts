import type { Exam } from '../types/exam';

export const SAMPLE_MCQ_TEXT = `PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn

Câu 1: Thủ đô của nước Cộng hòa xã hội chủ nghĩa Việt Nam là gì?
A. Thành phố Hồ Chí Minh
*B. Hà Nội
C. Đà Nẵng
D. Huế
Lời giải: Hà Nội là thủ đô của nước Việt Nam từ năm 1945.

Câu 2: Trong hệ đơn vị SI, đơn vị đo lực là gì?
A. Jun (J)
B. Oát (W)
*C. Niutơn (N)
D. Paxcan (Pa)
Lời giải: Lực có đơn vị là Niutơn (ký hiệu N), 1 N = 1 kg·m/s².

Câu 3: Nghiệm của phương trình 2x - 6 = 0 là:
A. x = -3
B. x = 2
*C. x = 3
D. x = 6
Lời giải: 2x - 6 = 0 ⇔ 2x = 6 ⇔ x = 3.

Câu 4: Thành phần chiếm tỉ lệ lớn nhất trong không khí khô ở gần mặt đất là:
*A. Nitơ (N₂)
B. Oxi (O₂)
C. Cacbon đioxit (CO₂)
D. Argon (Ar)
Lời giải: Không khí khô chứa khoảng 78% Nitơ, 21% Oxi và ~1% các khí khác.

Câu 5: Choose the correct form: "She _____ to the library every Sunday."
A. go
*B. goes
C. going
D. went
Lời giải: Chủ ngữ ngôi thứ 3 số ít "She" ở thì hiện tại đơn đi với động từ thêm -es.`;

export const SAMPLE_GDPT2018_TEXT = `PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn

Câu 1: Một vật dao động điều hòa với phương trình x = 5cos(4πt) cm. Biên độ dao động của vật là:
A. 4 cm
B. 5 cm
C. 10 cm
D. 2,5 cm
Lời giải: Phương trình tổng quát x = A cos(ωt + φ) nên biên độ A = 5 cm.

Câu 2: Đạo hàm của hàm số f(x) = x³ - 3x là:
A. 3x² - 3
B. 3x² + 3
C. x² - 3
D. 3x - 3
Lời giải: Áp dụng (xⁿ)' = n·xⁿ⁻¹ ta được f'(x) = 3x² - 3.

PHẦN II. Câu trắc nghiệm đúng sai

Câu 3: Xét tính đúng sai của các mệnh đề sau về nước tinh khiết ở áp suất tiêu chuẩn (1 atm):
a) Nước sôi ở nhiệt độ 100°C.
b) Nước đóng băng ở nhiệt độ 0°C.
c) Nước có công thức hóa học là H₂O₂.
d) Nhiệt độ lớn nhất mà nước lỏng có thể tồn tại ở 1 atm là 100°C.
Lời giải: Công thức hóa học của nước là H₂O, không phải H₂O₂ (đó là hiđrô peoxit).

PHẦN III. Câu trắc nghiệm trả lời ngắn

Câu 4: Giá trị của biểu thức 12 × 5 + 15 bằng bao nhiêu?
Đáp án: 75
Lời giải: 12 × 5 = 60, sau đó 60 + 15 = 75.

ĐÁP ÁN
1. B
2. A
Câu 3: a-Đ, b-Đ, c-S, d-Đ
Câu 4: 75`;

export function createInitialSampleExams(): Exam[] {
  const now = Date.now();
  return [
    {
      id: 'sample_gdpt_12',
      title: 'Đề minh họa Tổng hợp (Cấu trúc 2025)',
      description: 'Đề mẫu đầy đủ 3 phần: Nhiều lựa chọn, Đúng/Sai và Trả lời ngắn để trải nghiệm tốc độ làm bài.',
      sourceName: 'De_minh_hoa_2025.docx',
      sourceType: 'sample',
      createdAt: now - 1000 * 60 * 60 * 24 * 2,
      updatedAt: now - 1000 * 60 * 60 * 24 * 2,
      settings: {
        durationMinutes: 15,
        shuffleQuestions: false,
        shuffleOptions: false,
        allowInstantCheck: true,
        totalPoints: 10,
      },
      questions: [
        {
          id: 'sq1',
          number: 1,
          section: 'PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn',
          type: 'mcq',
          prompt: 'Một vật dao động điều hòa với phương trình x = 6cos(2πt + π/3) (cm). Tần số dao động của vật là:',
          options: [
            { label: 'A', text: '1 Hz' },
            { label: 'B', text: '2 Hz' },
            { label: 'C', text: '0,5 Hz' },
            { label: 'D', text: '2π Hz' },
          ],
          correctOption: 'A',
          tfItems: [],
          shortAnswer: null,
          explanation: 'Ta có ω = 2π rad/s. Suy ra tần số f = ω / (2π) = 1 Hz.',
          detectedBy: 'underline',
        },
        {
          id: 'sq2',
          number: 2,
          section: 'PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn',
          type: 'mcq',
          prompt: 'Cho hàm số y = x³ - 3x² + 2. Điểm cực đại của đồ thị hàm số là:',
          options: [
            { label: 'A', text: '(2; -2)' },
            { label: 'B', text: '(0; 2)' },
            { label: 'C', text: '(1; 0)' },
            { label: 'D', text: '(-1; -2)' },
          ],
          correctOption: 'B',
          tfItems: [],
          shortAnswer: null,
          explanation: "y' = 3x² - 6x = 0 ⇔ x = 0 hoặc x = 2. Vì y''(0) = -6 < 0 nên x = 0 là điểm cực đại, y(0) = 2.",
          detectedBy: 'color',
        },
        {
          id: 'sq3',
          number: 3,
          section: 'PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn',
          type: 'mcq',
          prompt: 'Trong mặt phẳng tọa độ Oxy, vectơ pháp tuyến của đường thẳng d: 3x - 2y + 7 = 0 là:',
          options: [
            { label: 'A', text: 'n = (3; 2)' },
            { label: 'B', text: 'n = (2; 3)' },
            { label: 'C', text: 'n = (3; -2)' },
            { label: 'D', text: 'n = (-2; 3)' },
          ],
          correctOption: 'C',
          tfItems: [],
          shortAnswer: null,
          explanation: 'Đường thẳng Ax + By + C = 0 có một vectơ pháp tuyến là n = (A; B) = (3; -2).',
          detectedBy: 'asterisk',
        },
        {
          id: 'sq4',
          number: 4,
          section: 'PHẦN I. Câu trắc nghiệm nhiều phương án lựa chọn',
          type: 'mcq',
          prompt: 'Trong các chất sau đây, chất nào là chất điện li mạnh trong dung dịch nước?',
          options: [
            { label: 'A', text: 'CH₃COOH' },
            { label: 'B', text: 'H₂O' },
            { label: 'C', text: 'C₂H₅OH' },
            { label: 'D', text: 'NaCl' },
          ],
          correctOption: 'D',
          tfItems: [],
          shortAnswer: null,
          explanation: 'NaCl là muối tan nên phân li hoàn toàn thành Na⁺ và Cl⁻ trong nước.',
          detectedBy: 'answer_key',
        },
        {
          id: 'sq5',
          number: 5,
          section: 'PHẦN II. Câu trắc nghiệm đúng sai',
          type: 'true_false',
          prompt: 'Một chất điểm chuyển động thẳng đều với vận tốc v = 10 m/s từ gốc tọa độ lúc t = 0. Xét tính đúng hoặc sai của các nhận định sau:',
          options: [],
          correctOption: null,
          tfItems: [
            { label: 'a', text: 'Sau 5 giây, quãng đường vật đi được là 50 m.', correct: true },
            { label: 'b', text: 'Gia tốc của vật có độ lớn bằng 10 m/s².', correct: false },
            { label: 'c', text: 'Phương trình chuyển động của vật là x = 10t (m).', correct: true },
            { label: 'd', text: 'Vận tốc của vật giảm dần theo thời gian.', correct: false },
          ],
          shortAnswer: null,
          explanation: 'Trong chuyển động thẳng đều: gia tốc a = 0, vận tốc không đổi v = 10 m/s, x = x₀ + vt = 10t (m). Sau 5 s, s = 10 × 5 = 50 m.',
          detectedBy: 'answer_key',
        },
        {
          id: 'sq6',
          number: 6,
          section: 'PHẦN II. Câu trắc nghiệm đúng sai',
          type: 'true_false',
          prompt: 'Cho tập hợp A = {1; 2; 3; 4}. Các khẳng định sau đúng hay sai?',
          options: [],
          correctOption: null,
          tfItems: [
            { label: 'a', text: 'Số phần tử của tập hợp A là 4.', correct: true },
            { label: 'b', text: 'Tập hợp A có tất cả 16 tập hợp con.', correct: true },
            { label: 'c', text: '5 ∈ A.', correct: false },
            { label: 'd', text: '{1; 3} ⊂ A.', correct: true },
          ],
          shortAnswer: null,
          explanation: 'Tập gồm n phần tử có 2ⁿ tập con (2⁴ = 16). Phần tử 5 không thuộc A.',
          detectedBy: 'answer_key',
        },
        {
          id: 'sq7',
          number: 7,
          section: 'PHẦN III. Câu trắc nghiệm trả lời ngắn',
          type: 'short_answer',
          prompt: 'Một hình chữ nhật có chiều dài 12 cm và chiều rộng 7 cm. Tính diện tích hình chữ nhật đó (đơn vị: cm²).',
          options: [],
          correctOption: null,
          tfItems: [],
          shortAnswer: '84',
          explanation: 'Diện tích hình chữ nhật S = 12 × 7 = 84 cm².',
          detectedBy: 'answer_key',
        },
        {
          id: 'sq8',
          number: 8,
          section: 'PHẦN III. Câu trắc nghiệm trả lời ngắn',
          type: 'short_answer',
          prompt: 'Nghiệm dương của phương trình x² - 5x - 14 = 0 là bao nhiêu?',
          options: [],
          correctOption: null,
          tfItems: [],
          shortAnswer: '7',
          explanation: 'Δ = 25 + 56 = 81, √Δ = 9. Hai nghiệm x₁ = 7 và x₂ = -2. Nghiệm dương là 7.',
          detectedBy: 'answer_key',
        },
      ],
    },
    {
      id: 'sample_english_b1',
      title: 'Kiểm tra Tiếng Anh – Ngữ pháp & Từ vựng B1',
      description: '10 câu trắc nghiệm nhanh giúp kiểm tra thì động từ, giới từ và cấu trúc câu thông dụng.',
      sourceName: 'Tieng_Anh_B1_Review.txt',
      sourceType: 'sample',
      createdAt: now - 1000 * 60 * 60 * 12,
      updatedAt: now - 1000 * 60 * 60 * 12,
      settings: {
        durationMinutes: 10,
        shuffleQuestions: true,
        shuffleOptions: true,
        allowInstantCheck: true,
        totalPoints: 10,
      },
      questions: [
        {
          id: 'eq1',
          number: 1,
          type: 'mcq',
          prompt: 'By the time we arrived at the station, the train _____ already left.',
          options: [
            { label: 'A', text: 'has' },
            { label: 'B', text: 'had' },
            { label: 'C', text: 'have' },
            { label: 'D', text: 'was' },
          ],
          correctOption: 'B',
          tfItems: [],
          shortAnswer: null,
          explanation: 'Hành động xảy ra trước một hành động khác trong quá khứ dùng thì quá khứ hoàn thành (had + V3).',
          detectedBy: 'asterisk',
        },
        {
          id: 'eq2',
          number: 2,
          type: 'mcq',
          prompt: 'She is very interested _____ learning graphic design.',
          options: [
            { label: 'A', text: 'on' },
            { label: 'B', text: 'at' },
            { label: 'C', text: 'in' },
            { label: 'D', text: 'with' },
          ],
          correctOption: 'C',
          tfItems: [],
          shortAnswer: null,
          explanation: 'Cấu trúc cố định: to be interested in + V-ing / N (quan tâm, hứng thú đến việc gì).',
          detectedBy: 'asterisk',
        },
        {
          id: 'eq3',
          number: 3,
          type: 'mcq',
          prompt: 'If I _____ enough money, I would buy a new laptop.',
          options: [
            { label: 'A', text: 'had' },
            { label: 'B', text: 'have' },
            { label: 'C', text: 'will have' },
            { label: 'D', text: 'having' },
          ],
          correctOption: 'A',
          tfItems: [],
          shortAnswer: null,
          explanation: 'Câu điều kiện loại 2 diễn tả giả định không có thật ở hiện tại: If + S + V-ed, S + would + V.',
          detectedBy: 'asterisk',
        },
        {
          id: 'eq4',
          number: 4,
          type: 'mcq',
          prompt: 'This is the book _____ I borrowed from the school library yesterday.',
          options: [
            { label: 'A', text: 'who' },
            { label: 'B', text: 'where' },
            { label: 'C', text: 'whose' },
            { label: 'D', text: 'which' },
          ],
          correctOption: 'D',
          tfItems: [],
          shortAnswer: null,
          explanation: 'Đại từ quan hệ "which" dùng để thay thế cho danh từ chỉ vật ("the book").',
          detectedBy: 'asterisk',
        },
        {
          id: 'eq5',
          number: 5,
          type: 'mcq',
          prompt: 'He suggested _____ to the beach this weekend.',
          options: [
            { label: 'A', text: 'to go' },
            { label: 'B', text: 'going' },
            { label: 'C', text: 'go' },
            { label: 'D', text: 'went' },
          ],
          correctOption: 'B',
          tfItems: [],
          shortAnswer: null,
          explanation: 'Cấu trúc: suggest + V-ing (gợi ý làm gì).',
          detectedBy: 'asterisk',
        },
        {
          id: 'eq6',
          number: 6,
          type: 'mcq',
          prompt: 'The meeting was put _____ until next Monday due to the heavy rain.',
          options: [
            { label: 'A', text: 'off' },
            { label: 'B', text: 'on' },
            { label: 'C', text: 'up' },
            { label: 'D', text: 'away' },
          ],
          correctOption: 'A',
          tfItems: [],
          shortAnswer: null,
          explanation: 'Cụm động từ "put off" có nghĩa là trì hoãn.',
          detectedBy: 'asterisk',
        },
      ],
    },
  ];
}
