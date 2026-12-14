# ViExam – Ghi chú cho agent

Sản phẩm là hệ thống thi trực tuyến: `/` là cổng tra cứu ca thi cho học sinh; giáo viên quản lý lớp, học sinh, đề thi và kết quả; admin quản lý tài khoản giáo viên và dữ liệu toàn hệ thống.

## Stack
- Client: React 18 + Vite + TailwindCSS, React Router v7, Axios, RHF + Zod.
- Server: Express (CommonJS) + Prisma 6 + MongoDB, JWT cookie HttpOnly, ExcelJS, Mammoth.

## Commands
- `npm run install:all` — cài client + server.
- `npm run db:push` — đồng bộ Prisma schema.
- `npm run seed` — tạo/cập nhật Admin từ `server/.env`.
- `npm run dev` — chạy cả hai qua concurrently.
- `npm run build` — build frontend.

## Conventions
- API prefix `/api`; response danh sách `{ success, data, pagination }`, mutation `{ success, message, data }`.
- Backend theo module `routes -> controller -> service -> prisma`.
- Admin quản lý dữ liệu qua module `admin-data`; khôi phục lớp đã lưu trữ, mở khóa giáo viên và xoá vĩnh viễn. Xoá giáo viên kéo theo lớp, học sinh trong lớp, toàn bộ bài làm và các đề thi do giáo viên tạo. Xoá lớp kéo theo học sinh và bài làm; đề thi không bị xoá, chỉ bỏ lớp khỏi `classIds`/`classId`. Trước khi xoá, `delete-impact` trả số liệu và cảnh báo; dữ liệu con được xoá trong transaction.
- Mọi thao tác lớp/học sinh của teacher phải kiểm tra ownership qua `assertClassOwner` hoặc `assertStudentAccessible`.
- Lớp học xóa mềm bằng `isArchived`; học sinh chỉ gỡ `Enrollment`, không xóa hồ sơ.
- Giáo viên đổi thứ tự lớp bằng `PATCH /api/classes/:id/move` với `direction` `up`/`down`; thứ tự lưu ở `Class.sortOrder`, danh sách sắp theo `sortOrder` rồi `createdAt`, và tạm khóa sắp xếp khi đang tìm kiếm.
- Mã học sinh do backend cấp ngẫu nhiên 6 ký tự (chữ in hoa + số, bỏ ký tự dễ nhầm) khi thêm thủ công hoặc import; mã có sẵn trong file chỉ dùng để nhận diện hồ sơ đã tồn tại. Mã học sinh không cho phép chỉnh sửa. Username lowercase.
- Đề thi thuộc một giáo viên nhưng có thể chưa gán lớp hoặc giao cho nhiều lớp (`Exam.classIds`, giữ `classId` làm lớp chính để tương thích); mọi API giáo viên phải kiểm tra ownership. Đề chưa gán lớp vẫn lưu được nhưng học sinh không thuộc lớp nào của đề nên không vào được.
- Câu hỏi thuộc phần `I`, `II` hoặc `III`; tên phần lưu trong `Exam.sectionTitles`. Backend sắp theo phần, khi trộn câu chỉ đảo trong từng phần. Editor có bảng số câu cố định để nhảy tới câu và cho phép thu gọn từng phần.
- Phần I là trắc nghiệm một đáp án; Phần II lưu `Question.statements` gồm 4 ý Đúng/Sai; Phần III lưu `Question.correctText` tối đa 4 ký tự theo quy tắc 4 ô. Điểm Phần II lấy từ `Exam.trueFalseScores` (mặc định `[0.1, 0.25, 0.5, 1]`), không dùng điểm phần để chia đều.
- Điểm phần là công cụ chia đều vào điểm từng câu; không lưu điểm phần riêng. Học sinh chỉ thấy phần có câu hỏi, hiển thị `Phần X - Tên phần` nếu có tên.
- Đề không có trạng thái công bố; học sinh bắt đầu làm được trong khoảng `openAt`–`closeAt`, `closeAt` trống nghĩa là không giới hạn đóng. Xóa đề xoá kèm toàn bộ câu hỏi và lượt làm bài trong một transaction. Khi đang có lượt `IN_PROGRESS`, cấu hình đề (tên, môn, thời gian, thời lượng, số lượt, thang điểm Đúng/Sai, lớp, mô tả, tùy chọn) vẫn sửa được và không ảnh hưởng lượt đang làm vì lượt đã chốt `expiresAt` và `questionSnapshot`; chỉ câu hỏi bị khoá, `updateExam` trả 409 nếu nội dung câu hỏi thay đổi. Kết quả thi có thống kê điểm, xuất Excel bảng điểm và API chi tiết bài làm.
- Không trả `correctOption` hoặc đáp án đúng qua API công khai trước khi nộp. API chi tiết bài làm chỉ dành cho giáo viên sở hữu đề và trả đáp án đã chọn/đáp án đúng/điểm từng câu.
- Phiên làm bài dùng JWT riêng scope `EXAM_ATTEMPT`, không dùng cookie giáo viên; thời gian, số lượt và điểm phải do backend quyết định.
- Hết hạn làm bài (`expiresAt`) là chốt cứng: server tự chấm lượt `IN_PROGRESS` bằng phần đáp án đã lưu, chuyển `AUTO_SUBMITTED`; đáp án gửi sau hạn bị bỏ qua, không gia hạn. Lượt quá hạn được chốt khi giáo viên xem kết quả, xuất Excel, sửa đề hoặc bấm "Chấm lại"; không chạy bộ quét định kỳ, nhờ vậy lượt bỏ hoang không chặn việc sửa đề mà không tốn tài nguyên.
- Nút "Chấm lại" (`POST /exams/:id/regrade`) chấm lại **toàn bộ** bài đã nộp (`SUBMITTED`, `AUTO_SUBMITTED`) theo đáp án và thang điểm hiện tại của đề, không đụng lượt đang làm. Vì vậy khi lưu đề phải giữ nguyên id câu hỏi (client gửi `id`, `updateExam` cập nhật tại chỗ thay vì xoá và tạo lại) để bài cũ ghép đúng câu hỏi đã sửa đáp án.
- `Exam.maxAttempts = 0` là không giới hạn lượt; backend chỉ chặn khi `maxAttempts > 0` và số lượt đã dùng đạt giới hạn.
- Bộ lọc "Tất cả trạng thái" ở trang kết quả trả cả học sinh chưa thi (dòng `NOT_STARTED`, không có `attemptId`) trộn cùng các lượt làm bài; các trạng thái cụ thể chỉ trả lượt tương ứng.
- Giáo viên sở hữu đề xoá được từng bài làm qua `DELETE /api/exams/:id/attempts/:attemptId` (kể cả lượt `IN_PROGRESS`); lượt bị xoá vĩnh viễn và không còn tính vào `maxAttempts`, học sinh nhập lại mã ca thi + mã học sinh để bắt đầu lượt mới. Phiên đang mở của học sinh nhận 404 và dừng lưu bài.
- Phòng thi bật toàn màn hình khi bắt đầu; thoát toàn màn hình chỉ hiện yêu cầu bật lại, không tăng bộ đếm. Backend lưu `ExamAttempt.exitCount` và chỉ ghi nhận qua `/api/public/attempts/:id/exit` khi tab bị ẩn hoặc cửa sổ trình duyệt mất focus. Trình duyệt không cho phép chặn tuyệt đối thao tác thoát ở cấp hệ điều hành.
- Học sinh xác danh bằng mã học sinh + mã ca thi; chỉ học sinh thuộc lớp của đề mới được bắt đầu.
- Trang chủ chỉ nhập mã ca thi + mã học sinh; sau đó hiển thị trang xác nhận thông tin ca thi/học sinh và chỉ gọi API bắt đầu khi học sinh bấm “Bắt đầu thi”. API tra cứu không trả câu hỏi hoặc đáp án.
- Import câu hỏi hỗ trợ `.docx`/`.txt` qua `/api/exams/import-text`; backend chỉ trích xuất văn bản, parser ở client nhận diện `Phần I` (A–D + đáp án đúng), `Phần II` (4 ý a–d + `Đáp án: Đ, S, Đ, S`) và `Phần III` (`Đáp án:` ngắn), cùng `Nhóm:` (alias cũ `Chủ đề:`) cho ngân hàng câu hỏi; preview và chỉ thêm câu hợp lệ. Parser giữ nguyên xuống dòng, dòng trống và khối mã ` ```...``` `; nội dung câu hỏi/đáp án/ý hiển thị qua `MathText`, hỗ trợ Markdown nhẹ (`**đậm**`, `*nghiêng*`, `~~gạch~~`, `` `mã` ``, khối mã, bảng dạng `| ... |`) cùng công thức `$...$`, `\(...\)`, `\[...\]`.
- Cú pháp bảng trong nội dung câu hỏi (GFM): dòng tiêu đề, dòng phân cách với `:---` căn trái, `:---:` căn giữa, `---:` căn phải, rồi các dòng dữ liệu. Ô hỗ trợ `**đậm**`, `*nghiêng*`, `` `mã` `` và công thức `$...$`; gõ `\|` khi cần dấu `|` trong ô. Bảng được render bằng lưới CSS trong `MathText`; bảng nằm trong khối mã fenced không bị nhận diện.
  ```text
  | Khái niệm | Giá trị |
  | :--- | ---: |
  | Hàm số | $y=x^2$ |
  | Nghiệm | **0** |
  ```
- Hướng dẫn soạn câu hỏi đầy đủ (ba phần, cú pháp Markdown, bảng, công thức và định dạng file nhập): `docs/HUONG-DAN-TAO-CAU-HOI.md`.
- Rút câu ngẫu nhiên hỗ trợ `drawPlan.groups` (nhóm câu hỏi) bên cạnh `drawPlan.rules` cũ; mỗi nhóm có `topics` và số câu theo Phần × Mức độ, các nhóm phải dùng nhóm câu hỏi không trùng nhau, `Question.topic` lưu nhóm của câu đã chốt.
- Ngân hàng câu hỏi xuất/nhập bằng Excel `.xlsx`: sheet `Ngân hàng` giữ tên/môn, sheet `Câu hỏi` có các cột Phần, Mức độ, Nhóm, Nội dung, Đáp án A–D, Ý a–d, Đáp án đúng/Đ/S/ngắn, Đang dùng, Ảnh. `GET /api/exams/banks/:id/export` xuất file; `POST /api/exams/banks/import/preview` đọc và trả câu hợp lệ/lỗi/trùng; `POST /api/exams/banks/import` tạo ngân hàng mới hoặc thêm vào `bankId`, bỏ qua câu trùng theo fingerprint. Nhập Word/Text hàng loạt dùng `POST /api/exams/banks/:id/items/import`, cũng bỏ qua câu trùng thay vì hỏng cả lô; thêm một câu thủ công vẫn báo 409 khi trùng.
- Giáo viên xoá ngân hàng bằng `DELETE /api/exams/banks/:id`; câu hỏi trong ngân hàng bị xoá cùng. Trả 409 nếu còn đề chưa bắt đầu dùng ngân hàng đó; đề đã chốt (`frozenAt`) vẫn giữ bản câu hỏi đã lưu nên không chặn xoá.
- Giữ validation backend bằng Zod và xử lý lỗi tập trung.
- Frontend dùng toast cho kết quả thao tác, loading/empty state cho danh sách, confirm dialog cho hành động nguy hiểm.
- Ảnh minh họa câu hỏi lưu ở `Question.imageUrl`, chỉ nhận đường dẫn `/api/uploads/questions/<32 ký tự hex>.(jpg|png|webp)` do `POST /api/exams/images` trả về (giáo viên, tối đa 8 MB, kiểm tra magic bytes). File nằm trong `server/uploads/questions`, phục vụ tĩnh qua `/api/uploads` và gắn volume `uploads_data` trong Docker; client nén ảnh trước khi tải lên. Ảnh không nằm trong bản sao lưu JSON.
